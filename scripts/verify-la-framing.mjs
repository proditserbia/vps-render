import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import assert from 'node:assert/strict';
const origin='http://127.0.0.1:4175',config=await(await fetch(origin+'/api/config')).json();
const out=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../../review/client_R1/local-p0-next');
const initial=JSON.parse(await fs.readFile(path.join(out,'local-review-tests.json'))),requests=[],results=[];const clone=x=>structuredClone(x);
for(const [name,crop] of [['default',undefined],['crop',{x:.8,y:.2,zoom:1.5}],['top',{x:.5,y:0,zoom:1}],['bottom',{x:.5,y:1,zoom:1}]]){
 const inputProps=clone(config.presets.lyodra);if(crop)inputProps.featuredVideo.crop=crop;
 requests.push({name:'la-video-'+name,family:'la',variant:'flat',seconds:8,mode:'still',inputProps});
}
const cover=clone(initial.find(r=>r.name==='la-cover-only').request);requests.push({...clone(cover),name:'la-flip-check',seconds:4.7,mode:'still'});requests.push({...cover,name:'la-cover-only-fixed'});
const video=clone(requests[0]);video.mode='video';video.seconds=0;video.name='la-video-framing';requests.push(video);
for(const request of requests){const r=await fetch(origin+'/api/render',{method:'POST',headers:{'Content-Type':'application/json','x-local-review-token':config.token},body:JSON.stringify(request)});assert.equal(r.status,202);results.push({name:request.name,request,job:await r.json()});}
let last='';while(results.some(r=>['queued','rendering'].includes(r.job.status))){
 for(const r of results)if(['queued','rendering'].includes(r.job.status))r.job=await(await fetch(origin+'/api/jobs/'+r.job.id)).json();
 await fs.writeFile(path.join(out,'la-framing-tests.json'),JSON.stringify(results,null,2));
 const summary=results.filter(r=>r.job.status!=='queued').map(r=>`${r.name} ${r.job.status} ${Math.floor(r.job.progress/10)*10}%`).join(' | ');if(summary!==last){console.log(summary);last=summary;}await new Promise(r=>setTimeout(r,3000));
}assert.ok(results.every(r=>r.job.status==='completed'),JSON.stringify(results.filter(r=>r.job.status!=='completed')));console.log('PASS LA framing');
