import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {bundle} from '@remotion/bundler';
import {openBrowser, selectComposition, renderMedia} from '@remotion/renderer';

// Local transport test: no Firebase reads or writes, and no bundled public assets.
const require=createRequire(import.meta.url);
const webpack=require('webpack');
const root=process.cwd();
const out=path.join(root,'out/emp-trims-check');
await fs.mkdir(path.join(out,'empty-public'),{recursive:true});
// Synthetic footage is test-only. Production never loops or extends short inputs.
await fs.access(path.join(out,'source.mp4')).catch(()=>{
 execFileSync(process.env.FFMPEG_PATH??'C:/Portable/ffmpeg/bin/ffmpeg.exe',[
  '-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=960x540:rate=30000/1001:duration=25',
  '-f','lavfi','-i','aevalsrc=0.15*sin(2*PI*(300*t+20*t*t)):s=48000:d=25',
  '-c:v','libx264','-preset','ultrafast','-crf','22','-pix_fmt','yuv420p','-c:a','aac','-shortest',path.join(out,'source.mp4')]);
});
const config=JSON.parse(await fs.readFile('src/dooh-storage.json','utf8'));
const files=JSON.parse(await fs.readFile('src/dooh-static-files.json','utf8'));
const allowed=new Set(files);
const requests=new Set();
const failures=[];
const mime={'.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.mp4':'video/mp4','.m4a':'audio/mp4'};
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    requests.add(url.pathname);
    let relative;
    if(url.pathname==='/uploads/artist.jpg') relative='assets/emp/artist.jpg';
    else if(url.pathname==='/uploads/liner.wav') relative='assets/emp/liner.wav';
    else if(url.pathname==='/uploads/video.mp4') relative='assets/emp/video.mp4';
    else {
      const prefix=`/v0/b/${config.bucket}/o/`;
      assert.ok(url.pathname.startsWith(prefix),'Unexpected asset URL');
      const object=decodeURIComponent(url.pathname.slice(prefix.length));
      assert.ok(object.startsWith(`${config.prefix}/`));
      relative=object.slice(config.prefix.length+1);
      assert.ok(allowed.has(relative),`Unlisted asset: ${relative}`);
    }
    const file=url.pathname==='/uploads/video.mp4' ? path.join(out,'source.mp4') : path.join(root,'public',relative);
    const {size}=await fs.stat(file);
    let start=0,end=size-1,status=200;
    if(req.headers.range){
      const match=/bytes=(\d+)-(\d*)/.exec(req.headers.range);
      assert.ok(match);
      start=Number(match[1]); end=match[2]?Math.min(Number(match[2]),size-1):size-1; status=206;
      res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
    }
    res.writeHead(status,{'Access-Control-Allow-Origin':'*','Accept-Ranges':'bytes','Content-Type':mime[path.extname(file)]??'application/octet-stream','Content-Length':end-start+1});
    if(req.method==='HEAD')res.end(); else createReadStream(file,{start,end}).pipe(res);
  }catch(error){failures.push(String(error));res.writeHead(404);res.end(String(error));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const localConfig=path.join(out,'test-storage.json');
await fs.writeFile(localConfig,JSON.stringify({...config,origin}));


let browser;
const input={artistName:'EMP timing test',songTitle:'Source at 2s / 3s',pillCopy:'New Single',featuredArtistImage:origin+'/uploads/artist.jpg',featuredVideo:origin+'/uploads/video.mp4',emp10InMs:{type:'number',value:2000},emp15InMs:{type:'number',value:3000}};
try {
 const serveUrl=await bundle({entryPoint:path.join(root,'src/index.ts'),outDir:path.join(out,'bundle'),publicDir:path.join(out,'empty-public'),webpackOverride:c=>({...c,plugins:[...(c.plugins??[]),new webpack.NormalModuleReplacementPlugin(/dooh-storage\.json$/,r=>{r.request=localConfig;})]})});
 browser=await openBrowser('chrome',{browserExecutable:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const variant of ['landscape-10','landscape-15','social-10','social-15']) {
  const inputProps={...input,outputVariant:variant};
  const composition=await selectComposition({serveUrl,id:'emp-v1',inputProps,puppeteerInstance:browser});
  assert.equal(composition.fps,30000/1001);
  assert.equal(composition.durationInFrames,variant.endsWith('10')?300:450);
  const outputLocation=path.join(out,variant+'.mp4');
  let last=-1;
  await renderMedia({serveUrl,composition,inputProps,outputLocation,puppeteerInstance:browser,codec:'h264',scale:0.25,crf:25,audioBitrate:'192k',concurrency:2,offthreadVideoThreads:2,imageFormat:'jpeg',jpegQuality:85,x264Preset:'ultrafast',onProgress:({progress})=>{const p=Math.floor(progress*4);if(p!==last){last=p;console.log(variant+' '+p*25+'%');}}});
  console.log('PASS '+variant);
 }
 // Metadata validation also protects callers bypassing the upload UI.
 await assert.rejects(selectComposition({serveUrl,id:'emp-v1',inputProps:{...input,outputVariant:'landscape-15',emp15InMs:{type:'number',value:20000}},puppeteerInstance:browser}),/source needs at least/);
 console.log('PASS insufficient footage rejected');
 assert.deepEqual(failures,[]);
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify({variants:4,sourceDuration:25,starts:{emp10InMs:2000,emp15InMs:3000},invalidSegmentRejected:true,failures},null,2));
} finally {if(browser)await browser.close({silent:true});server.closeAllConnections();server.close();}
