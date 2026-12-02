import fs from 'node:fs/promises';import path from 'node:path';import {selectComposition,renderStill,openBrowser} from '@remotion/renderer';
const root=path.resolve('../../../review/client_R1/ny-mega-p0');const config=await(await fetch('http://127.0.0.1:4176/api/config')).json();
const {bundle}=await import('@remotion/bundler');const {createRequire}=await import('node:module');const require=createRequire(import.meta.url),webpack=require('webpack');await bundle({entryPoint:path.resolve('src/index.ts'),outDir:path.join(root,'final-bundle'),publicDir:path.join(root,'empty-public'),webpackOverride:c=>({...c,plugins:[...(c.plugins||[]),new webpack.NormalModuleReplacementPlugin(/dooh-storage\.json$/,r=>{r.request=path.join(root,'local-storage.json');})]})});
const browser=await openBrowser('chrome',{browserExecutable:path.resolve('node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe')});
try{for(const [name,seconds,long] of [['mega-photo',2,false],['mega-video',6,false],['mega-long',6,true],['ny-crop',8,false]]){
 const p=structuredClone(config.presets.jai);p.songTitleColor.value='#58744b';p.pillCopy.value='New Release';p.outputVariant='flat';if(long){p.artistName.value='Whitney Houston';p.songTitle.value='I Will Always Love You';}
 if(name==='ny-crop')p.featuredVideo.crop={x:.5,y:.55,zoom:1};
 const serveUrl=path.join(root,'final-bundle');const composition=await selectComposition({serveUrl,id:name==='ny-crop'?'us-dooh-ny-test-v1':'us-dooh-mega-test-v1',inputProps:p,puppeteerInstance:browser});
 await renderStill({serveUrl,composition,inputProps:p,puppeteerInstance:browser,frame:seconds*30,scale:.25,imageFormat:'png',output:path.join(root,'check-'+name+'.png')});console.log(name+' completed');
}}finally{await browser.close({silent:true});}

