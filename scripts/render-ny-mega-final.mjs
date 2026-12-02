import fs from 'node:fs/promises';
import path from 'node:path';
import {selectComposition,renderMedia,renderStill,openBrowser} from '@remotion/renderer';
const root=path.resolve('../../../review/client_R1/ny-mega-p0');
const config=await(await fetch('http://127.0.0.1:4176/api/config')).json();
const out=path.join(root,'final');await fs.mkdir(out,{recursive:true});
const browser=await openBrowser('chrome',{browserExecutable:path.resolve('node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe')});
const done=JSON.parse(await fs.readFile(path.join(out,'results.json'),'utf8').catch(()=> '[]'));
try {for(const family of ['ny','mega']) {
 const p=structuredClone(config.presets.jai);p.songTitleColor.value='#58744b';p.pillCopy.value='New Release';
 p.featuredArtistImage.crop={x:.5,y:.4,zoom:1.8};p.featuredVideo.crop={x:.5,y:.55,zoom:1};
 await fs.writeFile(path.join(out,family+'-props.json'),JSON.stringify(p,null,2));
 const cases=[['flat',0,true,p],['cover',0,true,{...p,featuredVideo:undefined}]];
 for(let i=1;i<=(family==='ny'?4:5);i++)cases.push(['panel0'+i,6,false,p]);
 for(const t of [2,6])cases.push(['social',t,false,p]);
 for(const t of [3.8,4.4,4.8,6,12])cases.push(['cover-check',t,false,{...p,featuredVideo:undefined}]);
 cases.push(['offset',6,false,{...p,videoStartMs:{type:'number',value:2000}}]);
 for(const [name,sec,video,props] of cases){
  const variant=['cover','cover-check','offset'].includes(name)?'flat':name,inputProps={...props,outputVariant:variant},serveUrl=path.join(root,'final-bundle');
  const composition=await selectComposition({serveUrl,id:`us-dooh-${family}-test-v1`,inputProps,puppeteerInstance:browser});
  if(video){composition.width=Math.floor(composition.width/8)*8;composition.height=Math.floor(composition.height/8)*8;}
  const file=family+'-'+name+(video?'':('-'+sec))+(video?'.mp4':'.png'),common={serveUrl,composition,inputProps,puppeteerInstance:browser,scale:name==='social'?.5:.25};
  if(done.some(r=>r.file===file))continue;
  if(video)await renderMedia({...common,codec:'h264',parallelEncoding:false,pixelFormat:'yuv420p',concurrency:2,offthreadVideoThreads:1,offthreadVideoCacheSizeInBytes:128*1024*1024,imageFormat:'jpeg',jpegQuality:85,x264Preset:'fast',crf:20,muted:true,outputLocation:path.join(out,file)});
  else await renderStill({...common,frame:Math.round(sec*composition.fps),imageFormat:'png',output:path.join(out,file)});
  done.push({family,name,sec,file,frames:video?composition.durationInFrames:1,fps:composition.fps});await fs.writeFile(path.join(out,'results.json'),JSON.stringify(done,null,2));console.log(file+' completed');
 }
}}finally{await browser.close({silent:true});}



