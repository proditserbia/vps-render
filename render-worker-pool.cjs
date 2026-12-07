'use strict';
const {keyOf}=require('./durable-render-queue.cjs');
function concurrency(value='4'){const n=Number(value);if(!Number.isInteger(n)||n<1||n>16)throw new Error('RENDER_MAX_CONCURRENT must be an integer from 1 to 16');return n;}
function createWorkerPool({queue,limit,ready,processRecord,onError}){
 const active=new Set();let stopped=false;
 function pump(){
  if(stopped||!ready())return;
  while(active.size<limit){
   const record=queue.next(Date.now(),active);if(!record)break;
   const key=keyOf(record.job);active.add(key);
   Promise.resolve().then(()=>processRecord(record)).catch(error=>{stopped=true;onError(error);}).finally(()=>{active.delete(key);pump();});
  }
 }
 return {pump,stop(){stopped=true;},snapshot(){return {maxConcurrent:limit,activeWorkers:active.size};}};
}
module.exports={createWorkerPool,concurrency};
