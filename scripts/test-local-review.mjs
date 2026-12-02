import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const origin='http://127.0.0.1:4175';
const config=await (await fetch(origin+'/api/config')).json();
async function post(request,expected=202){const response=await fetch(origin+'/api/render',{method:'POST',headers:{'Content-Type':'application/json','x-local-review-token':config.token},body:JSON.stringify(request)});assert.equal(response.status,expected);return response.json();}
const clone=x=>structuredClone(x),cases=[];
for(const family of ['la','ny','mega','emp']){
 const p=clone(config.presets.lyodra);delete p.featuredVideo;delete p.artistLiner;
 const variant=family==='emp'?'social-10':'flat',seconds=family==='emp'?2:2;
 cases.push({name:family+'-default',family,variant,seconds,mode:'still',inputProps:clone(p)});
 p.featuredArtistImage.crop={x:.85,y:.1,zoom:1.6};
 cases.push({name:family+'-crop',family,variant,seconds,mode:'still',inputProps:clone(p)});
}
for(const family of ['la','ny','mega','emp']){
 const p=clone(config.presets.lyodra);delete p.featuredVideo;
 p.coverArt={type:'images',value:['lyodra','jai','velvet'].map((n,i)=>({uri:config.presets[n].featuredArtistImage.uri,startMs:i*5000}))};
 if(family==='emp')p.sourceAudio={type:'audio',uri:config.presets.lyodra.featuredVideo.uri};
 cases.push({name:family+'-cover-only',family,variant:family==='emp'?'landscape-15':'flat',seconds:0,mode:'video',inputProps:p});
}
const bad=clone(cases[0]);bad.inputProps.featuredArtistImage.crop={x:1.1};assert.match((await post(bad,400)).error,/Crop/);
bad.inputProps.featuredArtistImage.uri='https://example.com/image.jpg';assert.match((await post(bad,400)).error,/local/);
const denied=await fetch(origin+'/api/render',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cases[0])});assert.equal(denied.status,400);
const results=[];
for(const request of cases){console.log('QUEUE '+request.name);results.push({name:request.name,request,job:await post(request)});}
const out=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../../review/client_R1/local-p0-next');
await fs.writeFile(path.join(out,'local-review-tests.json'),JSON.stringify(results,null,2));
let last='';
while(results.some(r=>['queued','rendering'].includes(r.job.status))){
 for(const r of results)if(['queued','rendering'].includes(r.job.status))r.job=await(await fetch(origin+'/api/jobs/'+r.job.id)).json();
 const summary=results.map(r=>`${r.name}: ${r.job.status} ${r.job.progress}%`).join('\n');if(summary!==last){console.log(summary);last=summary;}
 await fs.writeFile(path.join(out,'local-review-tests.json'),JSON.stringify(results,null,2));
 await new Promise(r=>setTimeout(r,3000));
}
assert.ok(results.every(r=>r.job.status==='completed'),JSON.stringify(results.filter(r=>r.job.status!=='completed')));
console.log('PASS input validation and '+results.length+' real renders');
