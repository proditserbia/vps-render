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
const {renderEmpMedia}=require('../render-emp-media.cjs');
const root=process.cwd();
const out=path.resolve(root,'../../../review/client_R1/p0-closure');
await fs.mkdir(path.join(out,'empty-public'),{recursive:true});
const config=JSON.parse(await fs.readFile('src/dooh-storage.json','utf8'));
const files=JSON.parse(await fs.readFile('src/dooh-static-files.json','utf8'));
const allowed=new Set(files);
const uploads=JSON.parse(await fs.readFile(path.resolve(root,'../../../review/client_R1/local-r2/inputs.json'),'utf8'));
const uploadFiles=Object.values(uploads).flatMap(x=>Object.values(x));
const requests=new Set(); const metadata=[];
const failures=[];
const mime={'.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.mp4':'video/mp4','.m4a':'audio/mp4'};
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    requests.add(url.pathname);
    let relative;
    if(url.pathname.startsWith('/input/')) relative=uploadFiles[Number(url.pathname.slice(7))];
    else if(url.pathname==='/uploads/artist.jpg') relative='assets/la-sunset/artist.jpg';
    else if(url.pathname==='/uploads/video.mp4') relative='assets/la-sunset/video.mp4';
    else {
      const prefix=`/v0/b/${config.bucket}/o/`;
      assert.ok(url.pathname.startsWith(prefix),'Unexpected asset URL');
      const object=decodeURIComponent(url.pathname.slice(prefix.length));
      assert.ok(object.startsWith(`${config.prefix}/`));
      relative=object.slice(config.prefix.length+1);
      assert.ok(allowed.has(relative),`Unlisted asset: ${relative}`);
    }
    const file=path.isAbsolute(relative)?relative:path.join(root,'public',relative);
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
const localConfig=path.join(out,`test-storage-${process.pid}.json`);
await fs.writeFile(localConfig,JSON.stringify({...config,origin}));


let browser;
try {
 const serveUrl=await bundle({entryPoint:path.join(root,'src/index.ts'),outDir:path.join(out,'bundle-'+process.pid),publicDir:path.join(out,'empty-public'),webpackOverride:c=>({...c,plugins:[...(c.plugins??[]),new webpack.NormalModuleReplacementPlugin(/dooh-storage\.json$/,r=>{r.request=localConfig;})]})});
 browser=await openBrowser('chrome',{browserExecutable:process.env.REMOTION_BROWSER??path.join(root,'node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe')});
 const sets={jai:['A.R. Rahman, Shreya Ghoshal, Arijit Singh','Jai Jai Ram'],lyodra:['Lyodra','Bersamamu'],velvet:['Velvet Trip','Tell Me Why'],whitney:['Whitney Houston','I Will Always Love You']};
 for(const name of (process.env.R2_CASES??'jai,lyodra,velvet,whitney').split(',')){
  const u=uploads[name]; const inputProps={artistName:{type:'text',value:sets[name][0]},songTitle:{type:'text',value:sets[name][1]},pillCopy:{type:'text',value:name==='lyodra'?'New Song':'New Single'},songTitleColor:{type:'text',value:name==='jai'?'#5E7351':name==='lyodra'?'#A12535':'#FF8732'}};
  for(const key of ['featuredArtistImage','featuredVideo','artistLiner'])if(u[key])inputProps[key]={type:key==='featuredArtistImage'?'image':key==='featuredVideo'?'video':'audio',uri:origin+'/input/'+uploadFiles.indexOf(u[key])};
  const mode=process.env.R2_MODE;
  if(mode==='crop')for(const key of ['featuredArtistImage','featuredVideo'])if(inputProps[key])inputProps[key].crop={x:.7,y:.1,zoom:1.3};
  if(mode==='framing'){
    inputProps.featuredArtistImage.crop={x:.75,y:1/3,zoom:1};
    if(inputProps.featuredVideo)inputProps.featuredVideo.crop={x:.5,y:.55,zoom:1};
  }
  if(mode==='safearea')inputProps.safeAreas={type:'safeAreas',value:{social:{x:.1,y:.35,width:.7,height:.35}}};
  if(mode==='offset'){
    inputProps.videoStartMs={type:'number',value:1000};
    inputProps.emp10InMs={type:'number',value:1000};
  }
  if(mode==='fallback'){
    if(name!=='jai'&&name!=='whitney')inputProps.sourceAudio={type:'audio',uri:inputProps.featuredVideo.uri};
    delete inputProps.featuredVideo;
    const names=name==='jai'?['jai','lyodra','velvet']:['lyodra','velvet','jai','whitney','lyodra','velvet'];
    inputProps.coverArt={type:'images',value:names.map((n,i)=>({uri:origin+'/input/'+uploadFiles.indexOf(uploads[n].featuredArtistImage),startMs:i*(names.length===3?5000:1500)}))};
  }
  const families=name==='jai'?['la','ny','mega']:name==='whitney'?['mega']:['emp'];
  for(const family of families){
   if(process.env.R2_FAMILIES&&!process.env.R2_FAMILIES.split(',').includes(family))continue;
   let variants=family==='emp'?['landscape-10','social-10','landscape-15','social-15','banner','banner-2x']:family==='la'?['static','static-insitu','flat','social']:family==='ny'?['flat','social','panel04']:['flat','social','panel05'];
   if(process.env.R2_CATALOG)variants=Object.keys(JSON.parse(await fs.readFile(family==='emp'?'../functions/src/dooh/emp-outputs.json':'../functions/src/dooh/outputs.json','utf8'))[family]??JSON.parse(await fs.readFile('../functions/src/dooh/emp-outputs.json','utf8')));
   if(name==='velvet')variants=variants.filter(v=>!v.endsWith('-15'));
   if(process.env.R2_VARIANTS)variants=variants.filter(v=>process.env.R2_VARIANTS.split(',').includes(v));
   for(const variant of variants){
    const props={...inputProps,outputVariant:variant};
    const composition=await selectComposition({serveUrl,id:family==='emp'?'emp-v1':`us-dooh-${family}-test-v1`,inputProps:props,puppeteerInstance:browser});
    if(process.env.R2_CATALOG){const spec=(family==='emp'?JSON.parse(await fs.readFile('../functions/src/dooh/emp-outputs.json')):JSON.parse(await fs.readFile('../functions/src/dooh/outputs.json'))[family])[variant]; for(const k of ['width','height','fps','durationInFrames'])assert.equal(composition[k],spec[k],family+'/'+variant+'/'+k); metadata.push({family,variant,...spec});if(!['static','static-insitu','banner','banner-2x','panel04','panel05','social'].includes(variant))continue;}
    const frames=process.env.R2_FRAMES?process.env.R2_FRAMES.split(',').map(Number):variant.startsWith('banner')||variant.startsWith('static')?[0]:[60,180];
    if(!process.env.R2_VIDEOS)for(const frame of frames.filter(f=>f<composition.durationInFrames)){
     const jpeg=variant.startsWith('static');
     const output=path.join(out,`${name}-${family}-${variant}${mode?'-'+mode:''}-${frame}.${jpeg?'jpg':'png'}`);
     await renderStill({serveUrl,composition,inputProps:props,frame,output,imageFormat:jpeg?'jpeg':'png',jpegQuality:jpeg?100:undefined,scale:process.env.R2_SCALE?Number(process.env.R2_SCALE):variant.startsWith('banner')||jpeg?1:family==='ny'||family==='mega'?0.25:0.5,puppeteerInstance:browser});console.log('STILL '+path.basename(output));
    }
    if(process.env.R2_VIDEOS && !variant.startsWith('banner') && !variant.startsWith('static')){
     const outputLocation=path.join(out,`${name}-${family}-${variant}${mode?'-'+mode:''}.mp4`);
     if(process.env.R2_RESUME && (await fs.stat(outputLocation).catch(()=>null))?.size>10000){console.log('EXISTING '+path.basename(outputLocation));continue;}
     console.log('VIDEO START '+path.basename(outputLocation));let lastProgress=-1;
     await (family==='emp'?renderEmpMedia:renderMedia)({serveUrl,composition,inputProps:props,outputLocation,puppeteerInstance:browser,codec:'h264',pixelFormat:'yuv420p',scale:Number(process.env.R2_SCALE||.5),concurrency:2,offthreadVideoThreads:1,offthreadVideoCacheSizeInBytes:128*1024*1024,imageFormat:'jpeg',jpegQuality:85,x264Preset:'fast',...(Number(process.env.R2_SCALE)===1?{videoBitrate:'15M',maxRate:'15M',bufferSize:'30M'}:{crf:20}),muted:family!=='emp' && variant!=='social',onProgress:({progress})=>{const percent=Math.floor(progress*10)*10;if(percent!==lastProgress){lastProgress=percent;console.log(path.basename(outputLocation)+' '+percent+'%')}}});
     console.log('VIDEO DONE '+path.basename(outputLocation));
    }
   }
  }
 }
 if(process.env.R2_CATALOG)await fs.writeFile(path.join(out,'catalog-validation.json'),JSON.stringify(metadata,null,2));
 assert.deepEqual(failures,[]);
}finally{if(browser)await browser.close({silent:true}).catch(()=>{});server.closeAllConnections();server.close();}



