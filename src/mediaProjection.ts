export function multiply3(a: number[], b: number[]): number[] {
  return Array.from({length:9},(_,i)=>[0,1,2].reduce((sum,k)=>sum+a[Math.floor(i/3)*3+k]*b[k*3+i%3],0));
}
export function inverse3(h: number[]): number[] {
  const [a,b,c,d,e,f,g,k,j]=h;
  const det=a*(e*j-f*k)-b*(d*j-f*g)+c*(d*k-e*g);
  if(!Number.isFinite(det)||Math.abs(det)<1e-12)throw new Error('Singular media calibration');
  return [e*j-f*k,c*k-b*j,b*f-c*e,f*g-d*j,a*j-c*g,c*d-a*f,d*k-e*g,b*g-a*k,a*e-b*d].map(v=>v/det);
}
/** Retain AE motion, remove the particular reference asset's settled scale/crop. */
export function relativeMediaProjection(current:number[], settled:number[]):number[]{
  return multiply3(current,inverse3(settled));
}
/** Fit the settled viewport and expand only as needed to cover the moving matte.
 * The outer animated mask still owns clipping. The source texture is never
 * clipped to a smaller rectangle before that moving mask is applied.
 */
export function framedMediaProjection(current:number[],settled:number[],sourceWidth:number,sourceHeight:number,targetWidth:number,targetHeight:number,crop?:{x?:number;y?:number},coverage?:number[][]):number[]{
  const motion=relativeMediaProjection(current,settled);
  let scale=Math.max(targetWidth/sourceWidth,targetHeight/sourceHeight);
  let inv:number[]|undefined;
  if(coverage?.length){try{inv=inverse3(motion);}catch{/* An edge-on plane has zero visible area. */}}
  const points=inv ? coverage!.map(([x,y])=>{const w=inv[6]*x+inv[7]*y+inv[8];return [(inv[0]*x+inv[1]*y+inv[2])/w,(inv[3]*x+inv[4]*y+inv[5])/w];}).filter(p=>p.every(Number.isFinite)) : [];
  const minX=Math.min(...points.map(p=>p[0])),maxX=Math.max(...points.map(p=>p[0]));
  const minY=Math.min(...points.map(p=>p[1])),maxY=Math.max(...points.map(p=>p[1]));
  if(points.length)scale=Math.max(scale,(maxX-minX)/sourceWidth,(maxY-minY)/sourceHeight);
  let x=(targetWidth-sourceWidth*scale)*(crop?.x??.5), y=(targetHeight-sourceHeight*scale)*(crop?.y??1/3);
  if(points.length){
    // The moving matte can briefly extend outside its settled bounds. Clamp only
    // enough to keep it covered, rather than exposing a black edge at extreme crops.
    x=Math.min(minX,Math.max(maxX-sourceWidth*scale,x));
    y=Math.min(minY,Math.max(maxY-sourceHeight*scale,y));
  }
  return multiply3(motion,[scale,0,x,0,scale,y,0,0,1]);
}
