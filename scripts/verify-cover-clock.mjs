import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:4175',config=await(await fetch(origin+'/api/config')).json();
const out=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../../review/client_R1/local-p0-next');
const initial=JSON.parse(await fs.readFile(path.join(out,'local-review-tests.json'))),requests=[],results=[];
const clone=x=>structuredClone(x);
for(const family of ['la','ny','mega']){
 const r=clone(initial.find(r=>r.name===family+'-cover-only').request);
 requests.push({...clone(r),name:family+'-boundary-final',seconds:5,mode:'still'});
 if(family==='mega'){
  requests.push({...clone(r),name:'mega-cover-only-fixed'});
  r.inputProps.coverArt.value[1].startMs=5010;
  for(const seconds of [5,151/30])requests.push({...clone(r),name:'mega-between-'+seconds,seconds,mode:'still'});
 }
}
const emp=clone(initial.find(r=>r.name==='emp-cover-only').request);
emp.variant='landscape-10';emp.inputProps.coverArt.value=emp.inputProps.coverArt.value.slice(0,2);emp.inputProps.coverArt.value[1].startMs=3500;
requests.push({...emp,name:'emp-cover-only-10'});
for(const request of requests){const r=await fetch(origin+'/api/render',{method:'POST',headers:{'Content-Type':'application/json','x-local-review-token':config.token},body:JSON.stringify(request)});assert.equal(r.status,202);results.push({name:request.name,request,job:await r.json()});}
let last='';
while(results.some(r=>['queued','rendering'].includes(r.job.status))){
 for(const r of results)if(['queued','rendering'].includes(r.job.status))r.job=await(await fetch(origin+'/api/jobs/'+r.job.id)).json();
 await fs.writeFile(path.join(out,'final-tests.json'),JSON.stringify(results,null,2));
 const summary=results.filter(r=>r.job.status!=='queued').map(r=>`${r.name} ${r.job.status} ${Math.floor(r.job.progress/10)*10}%`).join(' | ');if(summary!==last){console.log(summary);last=summary;}
 await new Promise(r=>setTimeout(r,3000));
}
assert.ok(results.every(r=>r.job.status==='completed'),JSON.stringify(results.filter(r=>r.job.status!=='completed')));
console.log('PASS final frame boundary verification');
