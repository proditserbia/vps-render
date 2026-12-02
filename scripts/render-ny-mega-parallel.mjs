import fs from 'node:fs/promises';import path from 'node:path';import {randomUUID} from 'node:crypto';import {selectComposition,renderMedia,renderStill,openBrowser} from '@remotion/renderer';
const root=path.resolve('../../../review/client_R1/ny-mega-p0');const rows=JSON.parse(await fs.readFile(path.join(root,'after.json'))).filter(r=>!['ny-flat','ny-social','mega-social'].includes(r.name));const results=JSON.parse(await fs.readFile(path.join(root,'parallel.json'),'utf8').catch(()=> '[]'));
const browser=await openBrowser('chrome',{browserExecutable:path.resolve('node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe')});
try{for(const r of rows){
 if(results.some(x=>x.name===r.name&&x.job.status==='completed'))continue;
 const current=JSON.parse(await fs.readFile(path.join(root,'after.json'))).find(x=>x.name===r.name);if(current?.job.status==='completed'){results.push(current);continue;}
 const p={...r.request.inputProps,outputVariant:r.request.variant},serveUrl=path.join(root,'local-bundle');
 const composition=await selectComposition({serveUrl,id:`us-dooh-${r.request.family}-test-v1`,inputProps:p,puppeteerInstance:browser});const id=randomUUID(),video=r.request.mode==='video',file=id+(video?'.mp4':'.png');
 const common={serveUrl,composition,inputProps:p,puppeteerInstance:browser,scale:.25};
 if(video)await renderMedia({...common,codec:'h264',pixelFormat:'yuv420p',concurrency:2,offthreadVideoThreads:1,offthreadVideoCacheSizeInBytes:128*1024*1024,imageFormat:'jpeg',jpegQuality:85,x264Preset:'fast',crf:20,muted:true,outputLocation:path.join(root,'renders',file)});
 else await renderStill({...common,frame:Math.round(r.request.seconds*composition.fps),imageFormat:'png',output:path.join(root,'renders',file)});
 results.push({...r,job:{id,status:'completed',progress:100,url:'/result/'+file,frame:Math.round(r.request.seconds*composition.fps),fps:composition.fps,scale:.25}});
 await fs.writeFile(path.join(root,'parallel.json'),JSON.stringify(results,null,2));console.log(r.name+' completed');
}}finally{await browser.close({silent:true});}
