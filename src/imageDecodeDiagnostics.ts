/** Read-only diagnostics: never swallow decode failures or change rendered media. */
type Context = {frame:number; fps:number};
type Source = {asset:string; sourceTimeSeconds?:number; requestFrame?:number};
let context:Context={frame:0,fps:30};
let installed=false;
export function safeAsset(value:string):string {
  try {const u=new URL(value);if(!['http:','https:'].includes(u.protocol))return u.protocol+'[redacted]';return u.origin+u.pathname;}catch{return '[unavailable]';}
}
export function describeSource(value:string,frame:number):Source {
  try {const u=new URL(value);if(['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&u.pathname==='/proxy'&&u.searchParams.has('src')){
    const time=Number(u.searchParams.get('time'));
    return {asset:safeAsset(u.searchParams.get('src')!),...(Number.isFinite(time)?{sourceTimeSeconds:time}:{}),requestFrame:frame};
  }}catch{/* Non-URL input is redacted below. */}
  return {asset:safeAsset(value)};
}
export function setImageDecodeDiagnosticFrame(frame:number,fps:number){
  context={frame,fps};
  if(installed||typeof window==='undefined')return;
  installed=true;
  const blobs=new WeakMap<Blob,Source>(),urls=new Map<string,Source>();
  const originalFetch=window.fetch.bind(window);
  window.fetch=((input:RequestInfo|URL,init?:RequestInit)=>{
    const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
    const source=describeSource(url,context.frame);
    return originalFetch(input,init).then(response=>{
      // Only Remotion's extracted video frames need blob-to-source mapping.
      if(source.sourceTimeSeconds!==undefined){
        const originalBlob=response.blob.bind(response);
        response.blob=()=>originalBlob().then(blob=>{blobs.set(blob,source);return blob;});
      }
      return response;
    });
  }) as typeof window.fetch;
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=(blob:Blob|MediaSource)=>{const url=create(blob);if(blob instanceof Blob){const source=blobs.get(blob);if(source)urls.set(url,source);}return url;};
  URL.revokeObjectURL=(url:string)=>{urls.delete(url);revoke(url);};
  const decode=HTMLImageElement.prototype.decode;
  let failures=0;
  HTMLImageElement.prototype.decode=function(){
    const src=this.src,at={...context},source=urls.get(src)??describeSource(src,at.frame);
    return decode.call(this).catch(error=>{
      failures++;
      // Keep output bounded; the first failures carry full context.
      if(failures<=20)console.warn('[image-decode] '+JSON.stringify({
        event:'failure',frame:at.frame,seconds:at.frame/at.fps,fps:at.fps,...source,
        sourceChanged:src!==this.src,connected:this.isConnected,complete:this.complete,
        naturalWidth:this.naturalWidth,naturalHeight:this.naturalHeight,
        errorName:error instanceof Error?error.name:'UnknownError',failureNumber:failures,
      }));
      else if(failures===21||failures%100===0)console.warn('[image-decode] '+JSON.stringify({event:'suppressed',failures,frame:at.frame}));
      throw error;
    });
  };
  console.info('[image-decode] '+JSON.stringify({event:'enabled',frame,fps,version:1}));
}
