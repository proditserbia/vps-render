import fs from 'node:fs/promises';import path from 'node:path';import {selectComposition,renderMedia,openBrowser} from '@remotion/renderer';
const root=path.resolve('../../../review/client_R1/ny-mega-p0');const config=await(await fetch('http://127.0.0.1:4176/api/config')).json();
const browser=await openBrowser('chrome',{browserExecutable:path.resolve('node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe')});
try{const p=structuredClone(config.presets.jai);p.songTitleColor.value='#58744b';p.pillCopy.value='New Release';p.outputVariant='flat';p.featuredVideo.crop={x:.5,y:.55,zoom:1};
 const serveUrl=path.join(root,'local-bundle');const composition=await selectComposition({serveUrl,id:'us-dooh-ny-test-v1',inputProps:p,puppeteerInstance:browser});
 let last=-1;await renderMedia({serveUrl,composition,inputProps:p,puppeteerInstance:browser,scale:.25,codec:'h264',pixelFormat:'yuv420p',concurrency:1,offthreadVideoThreads:1,imageFormat:'jpeg',jpegQuality:85,x264Preset:'fast',crf:20,muted:true,outputLocation:path.join(root,'NY_campaign-crop.mp4'),onProgress:({progress})=>{let v=Math.floor(progress*10)*10;if(v!==last){console.log(v+'%');last=v;}}});
 await fs.writeFile(path.join(root,'NY_campaign-crop.json'),JSON.stringify(p,null,2));
}finally{await browser.close({silent:true});}
