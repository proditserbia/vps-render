const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const http=require('node:http');
const {normalizeTrack}=require('../emp-audio-preparation.cjs');const {RenderInternals}=require('@remotion/renderer');
const bin=type=>RenderInternals.getExecutablePath({type,indent:false,logLevel:'error',binariesDirectory:null});
function wave(mode){const frames=48000*3,b=Buffer.alloc(44+frames*4);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(192000,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(frames*4,40);for(let i=0;i<frames;i++){b.writeInt16LE(mode==='right'||mode==='silent'?0:Math.round(3000*Math.sin(i*2*Math.PI*440/48000)),44+i*4);b.writeInt16LE(mode==='left'||mode==='silent'?0:Math.round(2000*Math.sin(i*2*Math.PI*660/48000)),46+i*4);}return b;}
test('repairs empty L/R, preserves stereo, leaves silence silent',async()=>{
 const folder=await fs.mkdtemp(path.resolve('out/emp-normalize-test-'));
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type','audio/wav');res.end(wave(req.url.slice(1)));});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const mode of ['left','right','stereo','silent']){
  const result=await normalizeTrack({ffmpeg:bin('ffmpeg'),ffprobe:bin('ffprobe'),source:`http://127.0.0.1:${server.address().port}/${mode}`,temp:folder,name:mode,duration:3,target:-18});
  assert.equal(result.report.repairedChannel,mode==='left'?'left-to-both':mode==='right'?'right-to-both':null);
  assert.ok(result.uri.startsWith('data:audio/wav;base64,'));
  const wav=Buffer.from(result.uri.split(',')[1],'base64');let raw;
  for(let i=12;i+8<wav.length;){const size=wav.readUInt32LE(i+4);if(wav.toString('ascii',i,i+4)==='data'){raw=wav.subarray(i+8,i+8+size);break;}i+=8+size+size%2;}
  assert.ok(raw.length>=48000*3*4-4);
  let difference=0,peak=0;for(let i=0;i+3<raw.length;i+=4){const l=raw.readInt16LE(i),r=raw.readInt16LE(i+2);difference=Math.max(difference,Math.abs(l-r));peak=Math.max(peak,Math.abs(l),Math.abs(r));}
  if(mode==='left'||mode==='right')assert.equal(difference,0);
  if(mode==='stereo')assert.ok(difference>100);
  if(mode==='silent')assert.equal(peak,0);else assert.ok(peak>0&&peak<25000);

  if(mode==='silent')assert.equal(result.report.targetLufs,null);
  else assert.equal(result.report.targetLufs,-18);
 }}finally{server.closeAllConnections();await new Promise(r=>server.close(r));assert.equal(path.dirname(folder),path.resolve('out'));await fs.rm(folder,{recursive:true,force:true});}
});
