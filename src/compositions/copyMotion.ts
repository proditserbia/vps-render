import {rowAt} from './megaProjection';

const identity=[1,0,0,0,1,0,0,0,1];
const smooth=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
/** Suppress tracking noise without changing the staggered AE timing. Hold copy
 * exactly still between entrance and exit, including the pill. */
export function settledCopyMotion(track:number[][],frame:number,video:boolean){
  const weights=[1,4,6,4,1];
  const h=identity.map((_,i)=>weights.reduce((sum,w,k)=>sum+w*rowAt(track,frame+(k-2)*2)[i],0)/16);
  const hold=video?smooth((frame-370)/12):smooth((frame-72)/18)*(1-smooth((frame-194)/16));
  return h.map((v,i)=>v*(1-hold)+identity[i]*hold);
}

export function multiplyProjection(a:number[],b:number[]){
  return Array.from({length:9},(_,n)=>[0,1,2].reduce((s,k)=>s+a[Math.floor(n/3)*3+k]*b[k*3+n%3],0));
}
export function inverseProjection(h:number[]){
  const [a,b,c,d,e,f,g,k,j]=h;
  const det=a*(e*j-f*k)-b*(d*j-f*g)+c*(d*k-e*g);
  if(Math.abs(det)<1e-12)throw new Error('Degenerate rest projection');
  return [e*j-f*k,c*k-b*j,b*f-c*e,f*g-d*j,a*j-c*g,c*d-a*f,d*k-e*g,b*g-a*k,a*e-b*d].map(v=>v/det);
}
/** Keep player graphics on the photo surface instead of independent corner
 * tracks, whose projective normalization flips at the camera horizon. */
export function attachedProjection(current:number[],rest:number[],graphic:number[]){
  return multiplyProjection(current,multiplyProjection(inverseProjection(rest),graphic));
}
