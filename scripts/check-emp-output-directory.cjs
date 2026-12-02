const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const vm=require('node:vm');
const fssync=require('node:fs');
test('creates missing nested output directory before renderer and cleans temp on failure',async()=>{
 const base=await fs.mkdtemp(path.resolve('out/emp-dir-regression-'));
 const output=path.join(base,'missing','nested','result.mp4');
 const sentinel=new Error('intentional render failure');
 let called=false;
 const mod={exports:{}};
 const fakeRequire=name=>name==='./emp-audio-preparation.cjs'?{prepareEmpAudio:async({options})=>({props:options.inputProps??{},reports:[]})}:name==='@remotion/renderer'?{renderMedia:async options=>{
  called=true;
  assert.equal((await fs.stat(path.dirname(options.outputLocation))).isDirectory(),true);
  throw sentinel;
 },RenderInternals:{getExecutablePath:()=>''}}:require(name);
 vm.runInNewContext(fssync.readFileSync('render-emp-media.cjs','utf8'),{require:fakeRequire,module:mod});
 try{
  await assert.rejects(mod.exports.renderEmpMedia({outputLocation:output,composition:{props:{}}}),error=>error===sentinel);
  assert.equal(called,true);
  assert.deepEqual(await fs.readdir(path.dirname(output)),[]);
 }finally{
  // Only remove the exact directory returned by mkdtemp under the local out folder.
  assert.equal(path.dirname(base),path.resolve('out'));
  await fs.rm(base,{recursive:true,force:true});
 }
});
