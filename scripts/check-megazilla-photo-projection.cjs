const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
function load(file,deps={}) {
 const exports={};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:id=>deps[id]});
 return exports;
}
const p=load('src/compositions/megaProjection.ts');
const {photoProjection}=load('src/compositions/megazillaPhotoProjection.ts',{'./megaProjection':p});
const data=require('../src/data/megazilla-geometry.json');
const area=points=>Math.abs(points.reduce((sum,b,i)=>{const a=points[(i+points.length-1)%points.length];return sum+a[0]*b[1]-b[0]*a[1];},0))/2;
for(const id of ['photo','photoMask']) {
 const e=data.items.find(item=>item.id===id), w=e.rect[2], h=e.rect[3];
 for(let f=0;f<=900;f+=.5) {
  const m=photoProjection(e.rect,e.rows,f);
  assert.ok(m.every(Number.isFinite),`${id}: finite transform at ${f}`);
  assert.ok(p.visiblePolygon(m,w,h).flat().every(Number.isFinite));
 }
 // The centre is behind the camera, but the outgoing photo still covers the screen.
 const row=p.rowAt(e.rows,260);
 const old=p.homography(w,h,[row.slice(0,2),row.slice(2,4),row.slice(4,6),row.slice(6,8)]);
 assert.ok(old[6]*w/2+old[7]*h/2+old[8]<0);
 assert.ok(area(p.visiblePolygon(photoProjection(e.rect,e.rows,260),w,h))>100000);
 // Recorded corner positions are preserved at exact keyframes.
 for(const f of [120,240,250,260,270,280,290,300]) {
  const r=p.rowAt(e.rows,f),m=photoProjection(e.rect,e.rows,f);
  [[0,0],[w,0],[0,h],[w,h]].forEach((xy,i)=>{
   const actual=p.mapped(m,xy);
   assert.ok(Math.hypot(actual[0]-r[i*2],actual[1]-r[i*2+1])<.1,`${id}: corner at ${f}`);
  });
 }
 console.log(`PASS ${id}: camera crossing, keyframe geometry, finite full timeline`);
}
