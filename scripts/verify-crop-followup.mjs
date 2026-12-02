import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const origin='http://127.0.0.1:4175', config=await(await fetch(origin+'/api/config')).json();
const out=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../../review/client_R1/local-p0-next');
const clone=x=>structuredClone(x), rows=[],requests=[];
const initial=JSON.parse(await fs.readFile(path.join(out,'local-review-tests.json')));
for(const family of ['la','mega']){
 const original=initial.find(x=>x.name===family+'-cover-only');
 requests.push({...clone(original.request),name:family+'-cover-only-fixed'});
 requests.push({...clone(original.request),name:family+'-boundary-fixed',mode:'still',seconds:5});
}
for(const family of ['la','ny','mega','emp']){
 const p=clone(config.presets.lyodra);
 for(const crop of [false,true]){
  if(crop)p.featuredVideo.crop={x:.8,y:.2,zoom:1.5};
  requests.push({name:family+'-video-'+(crop?'crop':'default'),family,variant:family==='emp'?'social-15':'flat',mode:'still',seconds:8,inputProps:clone(p)});
 }
}
const profile=clone(config.presets.lyodra);delete profile.featuredVideo;
profile.featuredArtistImage.crops={social:{x:.85,y:.1,zoom:1.6}};
requests.push({name:'emp-profile-crop',family:'emp',variant:'social-10',mode:'still',seconds:2,inputProps:profile});
const image=await(await fetch(config.presets.lyodra.featuredArtistImage.uri)).arrayBuffer();
const upload=await fetch(origin+'/api/upload?name=test-photo.jpg',{method:'POST',headers:{'x-local-review-token':config.token},body:image});assert.equal(upload.status,200);const {uri}=await upload.json();
const p=clone(config.presets.lyodra);p.featuredArtistImage.uri=uri;delete p.featuredVideo;
requests.push({name:'local-upload',family:'la',variant:'static',seconds:0,mode:'still',inputProps:p});
for(const request of requests){const response=await fetch(origin+'/api/render',{method:'POST',headers:{'Content-Type':'application/json','x-local-review-token':config.token},body:JSON.stringify(request)});assert.equal(response.status,202);rows.push({name:request.name,request,job:await response.json()});}
let last='';
while(rows.some(r=>['queued','rendering'].includes(r.job.status))){
 for(const r of rows)if(['queued','rendering'].includes(r.job.status))r.job=await(await fetch(origin+'/api/jobs/'+r.job.id)).json();
 await fs.writeFile(path.join(out,'followup-tests.json'),JSON.stringify(rows,null,2));
 const s=rows.filter(r=>r.job.status!=='queued').map(r=>`${r.name} ${r.job.status} ${Math.floor(r.job.progress/10)*10}%`).join(' | ');if(s!==last){console.log(s);last=s;}
 await new Promise(r=>setTimeout(r,3000));
}
assert.ok(rows.every(r=>r.job.status==='completed'),JSON.stringify(rows.filter(r=>r.job.status!=='completed')));
console.log('PASS '+rows.length+' follow-up renders, including local upload');
