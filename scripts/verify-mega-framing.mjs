import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';import assert from 'node:assert/strict';
const origin='http://127.0.0.1:4175',config=await(await fetch(origin+'/api/config')).json();
const out=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../../review/client_R1/local-p0-next');
const initial=JSON.parse(await fs.readFile(path.join(out,'local-review-tests.json'))),requests=[],results=[];const clone=x=>structuredClone(x);
for(const [slot,seconds,prefix,crop] of [['featuredArtistImage',2,'mega-',{x:.85,y:.1,zoom:1.6}],['featuredVideo',8,'mega-video-',{x:.8,y:.2,zoom:1.5}]]){
 for(const changed of [false,true]){const inputProps=clone(config.presets.lyodra);if(changed)inputProps[slot].crop=crop;requests.push({name:prefix+(changed?'crop':'default'),family:'mega',variant:'flat',seconds,mode:'still',inputProps});}
}
for(const y of [0,1]){const inputProps=clone(config.presets.lyodra);inputProps.featuredVideo.crop={x:.5,y,zoom:1};requests.push({name:'mega-video-y'+y,family:'mega',variant:'flat',seconds:8,mode:'still',inputProps});}
const cover=clone(initial.find(r=>r.name==='mega-cover-only').request);
for(const seconds of [4.1,4.4,4.7])requests.push({...clone(cover),name:'mega-flip-'+seconds,seconds,mode:'still'});
requests.push({...cover,name:'mega-cover-only-fixed'});
for(const request of requests){const r=await fetch(origin+'/api/render',{method:'POST',headers:{'Content-Type':'application/json','x-local-review-token':config.token},body:JSON.stringify(request)});assert.equal(r.status,202);results.push({name:request.name,request,job:await r.json()});}
let last='';while(results.some(r=>['queued','rendering'].includes(r.job.status))){
 for(const r of results)if(['queued','rendering'].includes(r.job.status))r.job=await(await fetch(origin+'/api/jobs/'+r.job.id)).json();
 await fs.writeFile(path.join(out,'mega-framing-tests.json'),JSON.stringify(results,null,2));
 const summary=results.filter(r=>r.job.status!=='queued').map(r=>`${r.name} ${r.job.status} ${Math.floor(r.job.progress/10)*10}%`).join(' | ');if(summary!==last){console.log(summary);last=summary;}await new Promise(r=>setTimeout(r,3000));
}assert.ok(results.every(r=>r.job.status==='completed'),JSON.stringify(results.filter(r=>r.job.status!=='completed')));console.log('PASS Megazilla framing');
