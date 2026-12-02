import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {bundle} from '@remotion/bundler';
import {openBrowser, selectComposition, renderStill, renderMedia} from '@remotion/renderer';

// Local transport test: no Firebase reads or writes, and no bundled public assets.
const require=createRequire(import.meta.url);
const webpack=require('webpack');
const root=process.cwd();
const out=path.join(root,'out/r3-megazilla-logo-video');
await fs.mkdir(path.join(out,'empty-public'),{recursive:true});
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
    if(url.pathname==='/uploads/artist.jpg') relative='assets/la-sunset/artist.jpg';
    else if(url.pathname==='/uploads/video.mp4') relative='assets/la-sunset/video.mp4';
    else {
      const prefix=`/v0/b/${config.bucket}/o/`;
      assert.ok(url.pathname.startsWith(prefix),'Unexpected asset URL');
      const object=decodeURIComponent(url.pathname.slice(prefix.length));
      assert.ok(object.startsWith(`${config.prefix}/`));
      relative=object.slice(config.prefix.length+1);
      assert.ok(allowed.has(relative),`Unlisted asset: ${relative}`);
    }
    const file=path.join(root,'public',relative);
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
const catalog=JSON.parse(await fs.readFile('src/usDoohOutputs.json','utf8'));
const labels={la:'LA_Sunset',ny:'NY_Godzilla',mega:'NY_Megazilla'};
const ffmpeg='C:/Portable/ffmpeg/bin/ffmpeg.exe';
const probe='C:/Portable/ffmpeg/bin/ffprobe.exe';
const report=[];
const inputs={artistName:{type:'text',value:'Marinko Žečević'},songTitle:{type:'text',value:'VRHUNSKA STVAR'},pillCopy:{type:'text',value:'New EP'},featuredArtistImage:{type:'image',uri:origin+'/uploads/artist.jpg'},featuredVideo:{type:'video',uri:origin+'/uploads/video.mp4'}};
try {
 const serveUrl=await bundle({entryPoint:path.join(root,'src/index.ts'),outDir:path.join(out,'bundle'),publicDir:path.join(out,'empty-public'),webpackOverride:configuration=>({...configuration,plugins:[...(configuration.plugins??[]),new webpack.NormalModuleReplacementPlugin(/dooh-storage\.json$/,resource=>{resource.request=localConfig;})]})});
 browser=await openBrowser('chrome',{browserExecutable:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 for(const family of (process.env.R2_FAMILIES ?? 'la,ny,mega').split(',')){
  const dir=path.join(out,labels[family]);await fs.mkdir(dir,{recursive:true});
  for(const [variant,spec] of Object.entries(catalog[family]).filter(([variant])=>variant==='flat' || (family==='la' && variant==='static-insitu'))){
   const inputProps={...inputs,outputVariant:variant};
   const composition=await selectComposition({serveUrl,id:'us-dooh-'+family+'-test-v1',inputProps,puppeteerInstance:browser});
   for(const key of ['width','height','fps','durationInFrames'])assert.equal(composition[key],spec[key]);
   const filename=labels[family]+'_'+variant+'.'+spec.format;
   const outputLocation=path.join(dir,filename);
   const marker=outputLocation+'.verified.json';
   if(!process.env.DELIVERY_RESUME || !(await fs.stat(marker).catch(()=>null))){
    console.log('START '+filename);
    if(spec.format==='jpg') await renderStill({serveUrl,composition,inputProps,frame:25,imageFormat:'jpeg',jpegQuality:100,output:outputLocation,puppeteerInstance:browser});
    else {
     let last=-1;
     await renderMedia({serveUrl,composition,inputProps,outputLocation,puppeteerInstance:browser,codec:'h264',pixelFormat:'yuv420p',colorSpace:'bt709',videoBitrate:spec.fps===60?'40M':'15M',audioBitrate:'320k',muted:spec.audio!=='ambient',concurrency:4,offthreadVideoThreads:2,offthreadVideoCacheSizeInBytes:512*1024*1024,imageFormat:'jpeg',jpegQuality:95,x264Preset:'fast',onProgress:({progress})=>{const p=Math.floor(progress*10)*10;if(p!==last){last=p;console.log(filename+' '+p+'%');}}});
    }
    const meta=JSON.parse(execFileSync(probe,['-v','error','-show_streams','-show_format','-of','json',outputLocation],{encoding:'utf8'}));
    const video=meta.streams.find(s=>s.codec_type==='video');
    assert.equal(video.width,spec.width);assert.equal(video.height,spec.height);
    const audio=meta.streams.filter(s=>s.codec_type==='audio');
    assert.equal(audio.length,spec.audio==='ambient'?1:0);
    if(spec.format!=='jpg'){
     assert.equal(video.r_frame_rate,spec.fps+'/1');assert.equal(Number(video.nb_frames),spec.durationInFrames);
     assert.ok(Math.abs(Number(meta.format.duration)-15)<0.15);
     execFileSync(ffmpeg,['-v','error','-xerror','-i',outputLocation,'-f','null','-'],{stdio:['ignore','ignore','pipe']});
    }
    assert.deepEqual(failures,[]);
    const record={filename,variant,width:spec.width,height:spec.height,fps:spec.format==='jpg'?null:spec.fps,audio:spec.audio,bytes:(await fs.stat(outputLocation)).size,sha256:createHash('sha256').update(await fs.readFile(outputLocation)).digest('hex')};
    await fs.writeFile(marker,JSON.stringify(record,null,2));
    console.log('VERIFIED '+filename);
   }
   report.push(JSON.parse(await fs.readFile(marker,'utf8')));
  }
  await fs.writeFile(path.join(dir,'README.txt'),labels[family]+' — R2 review\nArtist: Marinko Žečević\nSong: VRHUNSKA STVAR\nPill: New EP\n\n15-second videos. Previews: 30 fps, silent. Panels / motion master: 60 fps, silent. Social: 30 fps with ambient street audio.\nThis review contains flat previews and the LA static in-situ image only. Reference photograph and featured video are used for template review.\n');
  console.log('FAMILY COMPLETE '+family);
 }
 await fs.writeFile(path.join(out,'validation.json'),JSON.stringify(report,null,2));
 console.log('R2 REVIEW OUTPUTS VERIFIED');
}finally{if(browser)await browser.close({silent:true});server.closeAllConnections();server.close();}



