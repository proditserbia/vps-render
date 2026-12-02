// Local server integration test. Real HTTP/journal/worker; only Remotion rendering is simulated.
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const http=require('node:http');const {spawn}=require('node:child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let n=0;n<200;n++){const result=await fn();if(result)return result;await sleep(50);}throw new Error('Timed out waiting for local server');}
test('HTTP worker survives render kill and callback kill without duplicate rendering',async()=>{
 const root=process.cwd(),temp=await fs.mkdtemp(path.join(root,'out','server-recovery-test-'));let child;let accept=false;const callbacks=[];let callbackServer;
 const count=async()=>{try{return (await fs.readFile(path.join(temp,'renders'),'utf8')).trim().split('\n').length;}catch{return 0;}};
 try{
  const preload=path.join(temp,'mock.cjs');await fs.writeFile(preload,`const Module=require('module'),fs=require('fs'),path=require('path');const original=Module._load;Module._load=function(id,...rest){if(id==='@remotion/bundler')return {bundle:async()=>'/local-test-bundle'};if(id==='@remotion/renderer')return {ensureBrowser:async()=>{},selectComposition:async({id})=>({id,width:10,height:10,fps:30,durationInFrames:1}),renderMedia:async opts=>{fs.appendFileSync(process.env.TEST_RENDER_COUNT,'render\\n');await new Promise(r=>setTimeout(r,Number(process.env.TEST_RENDER_DELAY)));fs.writeFileSync(opts.outputLocation,'local-test-output');}};return original.call(this,id,...rest);};`);
  callbackServer=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;callbacks.push(JSON.parse(raw));res.writeHead(accept?200:503);res.end('{}');});await new Promise(r=>callbackServer.listen(0,'127.0.0.1',r));
  const probe=http.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));const base=`http://127.0.0.1:${port}`;
  const health=async()=>{try{return await (await fetch(base+'/health')).json();}catch{return null;}};
  async function start(delay){child=spawn(process.execPath,['-r',preload,'server.js'],{cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,PORT:String(port),OUTPUT_DIR:path.join(temp,'outputs'),RENDER_QUEUE_DIR:path.join(temp,'queue'),SERVER_BASE_URL:base,RENDER_CALLBACK_URL:`http://127.0.0.1:${callbackServer.address().port}`,RENDER_CALLBACK_SECRET:'local-test-only',TEMP_FILE_TTL_MS:'1',TEST_RENDER_COUNT:path.join(temp,'renders'),TEST_RENDER_DELAY:String(delay)}});let stderr='';child.stderr.on('data',d=>stderr+=d);await until(async()=>{if(child.exitCode!==null)throw new Error(stderr);return (await health())?.bundleReady;});}
  async function kill(){const c=child;child=null;if(!c||c.exitCode!==null)return;const exited=new Promise(r=>c.once('exit',r));c.kill('SIGKILL');await exited;}
  const job={jobId:'integration-mega-panel01',attempt:1,composition:'us-dooh-mega-test-v1',inputProps:{outputVariant:'panel01'},outputFormat:'mp4',codec:'h264'};
  const submit=()=>fetch(base+'/render',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(job)});
  await start(30000);assert.equal((await submit()).status,202);await until(async()=>await count()===1);await kill();
  await start(10);await until(()=>callbacks.length>=1);assert.equal(await count(),2);assert.equal((await health()).queue.callbacksPending,1);await kill();
  accept=true;await start(10);await until(async()=>{const h=await health();return h&&h.queue.jobs.length===0;});assert.equal(await count(),2);assert.equal(callbacks.at(-1).attempt,1);assert.equal(callbacks.at(-1).success,true);
  const receipt=await (await submit()).json();assert.equal(receipt.duplicate,true);assert.equal(receipt.status,'done');await sleep(150);assert.equal(await count(),2);
  await kill();
 }finally{
  if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGKILL');await exited;}
  if(callbackServer){callbackServer.closeAllConnections();await new Promise(r=>callbackServer.close(r));}
  assert.equal(path.dirname(temp),path.join(root,'out'));await fs.rm(temp,{recursive:true,force:true});
 }
});

