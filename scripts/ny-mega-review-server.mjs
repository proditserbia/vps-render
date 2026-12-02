// Local-only crop/cover review. Never imports Firebase or the production server.
import http from 'node:http';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {bundle} from '@remotion/bundler';
import {openBrowser, selectComposition, renderStill, renderMedia} from '@remotion/renderer';
const require=createRequire(import.meta.url), webpack=require('webpack');
const {renderEmpMedia}=require('../render-emp-media.cjs');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.resolve(root,'../../../review/client_R1/ny-mega-p0');
const token=randomUUID(), port=Number(process.env.LOCAL_REVIEW_PORT||4176);
const origin=`http://127.0.0.1:${port}`;
const concurrency=Math.max(1,Math.min(4,Number(process.env.LOCAL_REVIEW_CONCURRENCY)||2));
await fs.mkdir(path.join(output,'renders'),{recursive:true});
await fs.mkdir(path.join(output,'uploads'),{recursive:true});
await fs.mkdir(path.join(output,'empty-public'),{recursive:true});
const storage=JSON.parse(await fs.readFile(path.join(root,'src/dooh-storage.json')));
const allowed=new Set(JSON.parse(await fs.readFile(path.join(root,'src/dooh-static-files.json'))));
const inputs=JSON.parse(await fs.readFile(path.resolve(output,'../local-r2/inputs.json')));
const assets=new Map(), presets={};
for(const name of await fs.readdir(path.join(output,'uploads'))){
  if(/^[a-f0-9-]+\.(png|jpg|jpeg|mp4|mov|m4a|mp3|wav)$/.test(name))assets.set(name,path.join(output,'uploads',name));
}
const text=(value)=>({type:'text',value});
const names={jai:['A.R. Rahman, Shreya Ghoshal, Arijit Singh','Jai Jai Ram'],lyodra:['Lyodra','Bersamamu'],velvet:['Velvet Trip','Tell Me Why'],whitney:['Whitney Houston','I Will Always Love You']};
for(const [name,files] of Object.entries(inputs)){
  const props={artistName:text(names[name][0]),songTitle:text(names[name][1]),pillCopy:text('New Single'),songTitleColor:text('#A12535')};
  for(const [slot,file] of Object.entries(files)){
    const id=`${name}-${slot}${path.extname(file)}`; assets.set(id,slot==='featuredArtistImage'?path.join(output,'proxy-images',name+'.jpg'):file);
    props[slot]={type:slot==='featuredArtistImage'?'image':slot==='featuredVideo'?'video':'audio',uri:`${origin}/media/${id}`};
  }
  presets[name]=props;
}
const variants={la:['motion','flat','insitu','static','static-insitu','social'],ny:['flat','insitu','social','panel01','panel02','panel03','panel04'],mega:['flat','insitu','social','panel01','panel02','panel03','panel04','panel05'],emp:['landscape-10','landscape-15','social-10','social-15','banner','banner-2x']};
const jobs=new Map(); let queue=Promise.resolve(), runtime;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ttf':'font/ttf','.mp4':'video/mp4','.mov':'video/quicktime','.m4a':'audio/mp4','.mp3':'audio/mpeg','.wav':'audio/wav'};
function checkProps(p){
  // The local runner accepts only files registered by this process. It cannot fetch arbitrary URLs.
  if(!p||typeof p!=='object'||Array.isArray(p))throw Error('inputProps must be an object');
  const slots=new Set(['artistName','songTitle','pillCopy','songTitleColor','verticalArtist','verticalTitle','featuredArtistImage','featuredVideo','coverArt','sourceAudio','artistLiner','fullAudio10','fullAudio15','videoStartMs','emp10InMs','emp15InMs','safeAreas']);
  for(const key of Object.keys(p))if(!slots.has(key))throw Error(`Unsupported local input: ${key}`);
  const uri=(u)=>{if(typeof u!=='string'||!u.startsWith(origin+'/media/')||!assets.has(u.slice((origin+'/media/').length)))throw Error('Use a local preset or upload a file first');};
  const crop=(c)=>{if(c===undefined)return;if(!c||typeof c!=='object'||Array.isArray(c))throw Error('Invalid crop');for(const [k,v] of Object.entries(c))if(!['x','y','zoom'].includes(k)||typeof v!=='number'||!Number.isFinite(v)||v<(k==='zoom'?1:0)||v>(k==='zoom'?4:1))throw Error('Crop: X/Y must be 0–1 and zoom 1–4');};
  for(const key of ['featuredArtistImage','featuredVideo','sourceAudio','artistLiner','fullAudio10','fullAudio15'])if(p[key]){uri(p[key].uri);crop(p[key].crop);if(p[key].crops)for(const c of Object.values(p[key].crops))crop(c);}
  if(p.coverArt){if(!Array.isArray(p.coverArt.value))throw Error('Invalid coverArt');for(const c of p.coverArt.value){uri(c.uri);crop(c.crop);}}
  for(const key of ['artistName','songTitle','pillCopy'])if(typeof p[key]?.value!=='string'||!p[key].value.trim()||p[key].value.length>160)throw Error(`Invalid ${key}`);
  if(!p.featuredArtistImage)throw Error('An image is required');
}
async function runtimeReady(){
  if(!runtime)runtime=(async()=>{
    const cfg=path.join(output,'local-storage.json');await fs.writeFile(cfg,JSON.stringify({...storage,origin}));
    const serveUrl=await bundle({entryPoint:path.join(root,'src/index.ts'),outDir:path.join(output,'local-bundle'),publicDir:path.join(output,'empty-public'),webpackOverride:c=>({...c,plugins:[...(c.plugins||[]),new webpack.NormalModuleReplacementPlugin(/dooh-storage\.json$/,r=>{r.request=cfg;})]})});
    const browser=await openBrowser('chrome',{browserExecutable:process.env.REMOTION_BROWSER||path.join(root,'node_modules/.remotion/chrome-headless-shell/win64/chrome-headless-shell-win64/chrome-headless-shell.exe')});
    return {serveUrl,browser};
  })().catch(e=>{runtime=undefined;throw e;});return runtime;
}
async function render(job,request){
  job.status='rendering';
  try{
    const {serveUrl,browser}=await runtimeReady();
    const inputProps={...request.inputProps,outputVariant:request.variant};
    const composition=await selectComposition({serveUrl,id:request.family==='emp'?'emp-v1':`us-dooh-${request.family}-test-v1`,inputProps,puppeteerInstance:browser});
    const isVideo=request.mode==='video';
    if(isVideo&&/^(static|banner)/.test(request.variant))throw Error('Choose PNG for a static output');
    const filename=`${job.id}.${isVideo?'mp4':'png'}`, outputLocation=path.join(output,'renders',filename);
    const frame=Math.round(request.seconds*composition.fps);
    if(frame>=composition.durationInFrames)throw Error('Frame is past the end of this output');
    // Review proxies only; production size and quality are deliberately untouched.
    const scale=/^(static|banner|motion)/.test(request.variant)?1:request.variant==='social'?(isVideo?.25:.5):.25;
    const common={serveUrl,composition,inputProps,puppeteerInstance:browser,scale};
    if(isVideo)await (request.family==='emp'?renderEmpMedia:renderMedia)({...common,outputLocation,codec:'h264',pixelFormat:'yuv420p',concurrency,offthreadVideoThreads:2,offthreadVideoCacheSizeInBytes:256*1024*1024,imageFormat:'jpeg',jpegQuality:85,x264Preset:'fast',crf:20,muted:request.family!=='emp'&&request.variant!=='social',onProgress:({progress})=>job.progress=Math.round(progress*100)});
    else await renderStill({...common,frame,output:outputLocation,imageFormat:'png'});
    job.status='completed';job.progress=100;job.url=`/result/${filename}`;job.frame=frame;job.fps=composition.fps;job.scale=scale;
    await fs.writeFile(path.join(output,'renders',job.id+'.json'),JSON.stringify({request,result:job},null,2));
  }catch(e){job.status='failed';job.error=e.message;console.error(job.id,e.message);}
}
async function body(req,limit){let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>limit)throw Error('File/request too large');chunks.push(c);}return Buffer.concat(chunks);}
function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
async function fileResponse(req,res,file){
  const {size}=await fs.stat(file);let start=0,end=size-1,status=200;
  if(req.headers.range){const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(!m||Number(m[1])>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return;}start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end;if(end<start)throw Error('Invalid range');status=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);}
  res.writeHead(status,{'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream','Content-Length':end-start+1,'Accept-Ranges':'bytes','Access-Control-Allow-Origin':'*','Cache-Control':'no-store'});
  if(req.method==='HEAD')res.end();else createReadStream(file,{start,end}).pipe(res);
}
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,origin);
    if(req.headers.host!==`127.0.0.1:${port}`&&req.headers.host!==`localhost:${port}`)throw Error('Localhost only');
    if(req.method==='POST'){
      if(req.headers['x-local-review-token']!==token)throw Error('Reload the local review page');
      if(req.headers.origin&&req.headers.origin!==origin)throw Error('Open the 127.0.0.1 address');
      if(url.pathname==='/api/upload'){
        const ext=path.extname(url.searchParams.get('name')||'').toLowerCase();
        if(!['.png','.jpg','.jpeg','.mp4','.mov','.m4a','.mp3','.wav'].includes(ext))throw Error('Unsupported media file');
        const data=await body(req,100*1024*1024);if(!data.length)throw Error('Empty file');
        const id=randomUUID()+ext,file=path.join(output,'uploads',id);await fs.writeFile(file,data);assets.set(id,file);return json(res,{uri:`${origin}/media/${id}`});
      }
      if(url.pathname==='/api/render'){
        const request=JSON.parse((await body(req,128*1024)).toString());
        if(!variants[request.family]?.includes(request.variant)||!['still','video'].includes(request.mode)||typeof request.seconds!=='number'||!Number.isFinite(request.seconds)||request.seconds<0||request.seconds>=15)throw Error('Invalid render selection');
        checkProps(request.inputProps);
        const job={id:randomUUID(),status:'queued',progress:0};jobs.set(job.id,job);queue=queue.then(()=>render(job,request));return json(res,job,202);
      }
    }
    if(!['GET','HEAD'].includes(req.method))throw Error('Unsupported method');
    if(url.pathname==='/api/config')return json(res,{presets,variants,token});
    if(url.pathname.startsWith('/api/jobs/')){const job=jobs.get(url.pathname.slice(10));if(!job)throw Error('Unknown render');return json(res,job);}
    if(url.pathname==='/')return fileResponse(req,res,path.join(root,'local-review/index.html'));
    if(/^\/la-review\/(?:comparison\.html|[\w.-]+\.jpg|(?:renders|references)\/[\w-]+\.(?:mp4|png|jpg|json))$/.test(url.pathname))return fileResponse(req,res,path.join(output,'../la-manual-match',url.pathname.slice(11)));
    if(/^\/review\/(?:comparison\.html|[\w-]+\.jpg|references\/[\w-]+\.mp4|renders\/[a-f0-9-]+\.(?:mp4|png|json))$/.test(url.pathname))return fileResponse(req,res,path.join(output,url.pathname.slice(8)));
    if(['/app.js','/style.css'].includes(url.pathname))return fileResponse(req,res,path.join(root,'local-review',url.pathname.slice(1)));
    if(url.pathname.startsWith('/media/')){const file=assets.get(url.pathname.slice(7));if(!file)throw Error('Unknown media');return fileResponse(req,res,file);}
    if(/^\/result\/[a-f0-9-]+\.(png|mp4|json)$/.test(url.pathname))return fileResponse(req,res,path.join(output,'renders',path.basename(url.pathname)));
    const prefix=`/v0/b/${storage.bucket}/o/`;
    if(url.pathname.startsWith(prefix)){const obj=decodeURIComponent(url.pathname.slice(prefix.length)),relative=obj.slice(storage.prefix.length+1);if(!obj.startsWith(storage.prefix+'/')||!allowed.has(relative))throw Error('Unlisted asset');return fileResponse(req,res,relative==='assets/social/ny-street.mp4'?path.join(output,'proxy-images/ny-street.mp4'):path.join(root,'public',relative));}
    res.writeHead(404);res.end('Not found');
  }catch(e){if(!res.headersSent)json(res,{error:e.message},400);else res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log(`Local review: ${origin} — no Firebase/VPS. Stop with Ctrl+C.`));
async function stop(){server.closeAllConnections();server.close();if(runtime){const r=await runtime.catch(()=>null);if(r)await r.browser.close({silent:true});}process.exit(0);}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
