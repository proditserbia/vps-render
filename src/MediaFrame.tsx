import {safeAsset} from './imageDecodeDiagnostics';
import React from "react";
import {mediaClockMs} from './mediaClock';
import {
  Img,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  delayRender,
  continueRender,
  cancelRender,
  getRemotionEnvironment,
} from "remotion";
export const BottomScrim=()=> <div data-bottom-scrim style={{position:'absolute',inset:0,pointerEvents:'none',background:'linear-gradient(to top,rgba(0,0,0,.65),transparent 55%)'}}/>;
export type Crop = { x?: number; y?: number; zoom?: number };
export type Cover = { uri: string; startMs: number; crop?: Crop };
export type SafeArea = { x: number; y: number; width: number; height: number };
export function readSafeArea(value: unknown): SafeArea | undefined {
  if (value === undefined) return undefined;
  const r = value as SafeArea;
  if (
    !r ||
    typeof r !== "object" ||
    Array.isArray(r) ||
    Object.values({ x: r.x, y: r.y, width: r.width, height: r.height }).some(
      (n) => typeof n !== "number" || !Number.isFinite(n),
    ) ||
    r.x < 0 ||
    r.y < 0 ||
    r.width <= 0 ||
    r.height <= 0 ||
    r.x + r.width > 1 ||
    r.y + r.height > 1
  )
    throw new Error("Invalid normalized safe area");
  return r;
}
export const mediaUri = (s: string) =>
  /^(https?:|data:|blob:)/.test(s) ? s : staticFile(s);

// Several physical panels can mount the same large cover in one frame. Decode
// that resource once before mounting their Img elements, instead of competing
// decode requests. Retain only in-flight promises, not decoded bitmap objects.
const pendingCoverDecodes = new Map<string, Promise<void>>();
let decodeQueue = Promise.resolve();
function decodeCover(src: string, frame: number, fps: number): Promise<void> {
  const pending = pendingCoverDecodes.get(src);
  if (pending) return pending;
  const request = decodeQueue.then(async () => {
    const asset = safeAsset(src);
    for (let attempt = 1; attempt <= 3; attempt++) {
      const image = new Image();
      try {
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new DOMException("Image load failed", "ImageLoadError"));
          image.src = src;
        });
        await image.decode();
        if (attempt > 1) console.info('[image-decode] ' + JSON.stringify({event:'recovered',asset,frame,fps,attempt}));
        return;
      } catch (error) {
        const reason = error instanceof Error ? error.name : 'DecodeError';
        console.warn('[image-decode] ' + JSON.stringify({event:'cover-error',asset,frame,fps,attempt,reason}));
        if (attempt === 3) throw new Error(reason + ': cannot decode ' + asset + ' at frame ' + frame + ' after 3 attempts');
        await new Promise(resolve => setTimeout(resolve, 250 * attempt));
      }
    }
  });
  decodeQueue = request.catch(() => undefined);
  pendingCoverDecodes.set(src, request);
  void request.then(
    () => pendingCoverDecodes.delete(src),
    () => pendingCoverDecodes.delete(src),
  );
  return request;
}
function RenderingCoverImage(props: {src: string; style: React.CSSProperties}) {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const start = React.useRef({frame, fps});
  const [ready, setReady] = React.useState(false);
  const [handle] = React.useState(() => delayRender('Decoding shared cover image'));
  const released = React.useRef(false);
  const release = React.useCallback(() => {
    if (!released.current) { released.current = true; continueRender(handle); }
  }, [handle]);
  React.useEffect(() => {
    let active = true;
    decodeCover(props.src, start.current.frame, start.current.fps).then(
      () => { if (active) setReady(true); },
      (error) => { if (active) cancelRender(error); },
    );
    return () => { active = false; release(); };
  }, [props.src, release]);
  // Child Img layout effects acquire their own render handles first.
  React.useLayoutEffect(() => { if (ready) release(); }, [ready, release]);
  return ready ? <Img {...props} /> : null;
}
function CoverImage(props: {src: string; style: React.CSSProperties}) {
  return getRemotionEnvironment().isRendering
    ? <RenderingCoverImage key={props.src} {...props} />
    : <Img {...props} />;
}
export function readCrop(value: unknown): Crop {
  if (value === undefined) return { x: 0.5, y: 1 / 3, zoom: 1 };
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid crop");
  const c = value as Crop;
  for (const k of ["x", "y", "zoom"] as const)
    if (
      c[k] !== undefined &&
      (typeof c[k] !== "number" ||
        !Number.isFinite(c[k]) ||
        c[k]! < (k === "zoom" ? 1 : 0) ||
        c[k]! > (k === "zoom" ? 4 : 1))
    )
      throw new Error(`Invalid crop ${k}`);
  return { x: c.x ?? 0.5, y: c.y ?? 1 / 3, zoom: c.zoom ?? 1 };
}
// Only the private cover server supplies a source rect. Preserve the full
// source's object-fit geometry even when only a window of it was decoded.
function coverElement(uri: string, crop?: Crop) {
  const match = /^http:\/\/127\.0\.0\.1:\d+\/[^#]+#region=(\d+,\d+,\d+,\d+,\d+,\d+)$/.exec(uri);
  const x = crop?.x ?? .5, y = crop?.y ?? 1/3;
  if (!match) return <CoverImage src={mediaUri(uri)} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:(x*100)+'% '+(y*100)+'%'}}/>;
  const [w,h,left,top,width,height] = match[1].split(',').map(Number);
  return <PhotoWindow uri={uri} x={x} y={y} source={[w,h,left,top,width,height]}/>;
}

function PhotoWindow({uri,x,y,source}: {uri:string;x:number;y:number;source:number[]}) {
  const box = React.useRef<HTMLDivElement>(null);
  const [size,setSize] = React.useState<[number,number]>();
  React.useLayoutEffect(() => {
    const node = box.current!;
    setSize([node.offsetWidth,node.offsetHeight]);
  }, []);
  const [w,h,left,top,width,height] = source;
  const [vw,vh] = size ?? [1,1];
  const scale = Math.max(vw/w,vh/h);
  // Chromium snaps the two object-fit edges before applying the scene's
  // zoom and perspective. Reproduce that once, never round the extracted ROI.
  const ox=(vw-w*scale)*x, oy=(vh-h*scale)*y;
  const sx=(Math.round(ox+w*scale)-Math.round(ox))/w;
  const sy=(Math.round(oy+h*scale)-Math.round(oy))/h;
  const dx = Math.round(ox) + left*sx;
  const dy = Math.round(oy) + top*sy;
  return <div ref={box} style={{position:'relative',width:'100%',height:'100%'}}>
    {size && <CoverImage src={uri} style={{position:'absolute',left:0,top:0,width:'100%',height:'100%',
      transformOrigin:'0 0', transform:'matrix('+[width*sx/vw,0,0,height*sy/vh,dx,dy].join(',')+')',
    }}/>}
  </div>;
}
export function MediaImage({
  src,
  style,
  crop,
  covers,
  clockOffsetFrames = 0,
  showBottomScrim = false,
}: {
  src: string;
  style?: React.CSSProperties;
  crop?: Crop;
  covers?: Cover[];
  clockOffsetFrames?: number;
  showBottomScrim?: boolean;
}) {
  const time = mediaClockMs(useCurrentFrame(), useVideoConfig().fps, clockOffsetFrames);
  const index=covers?.reduce((last,c,i)=>c.startMs<=time?i:last,-1) ?? -1;
  const current=index>=0?covers![index]:undefined;
  const previous=index>0?covers![index-1]:undefined;
  const next=index>=0?covers?.[index+1]:undefined;
  const duration=current&&previous?Math.min(500,(current.startMs-previous.startMs)/2,next?(next.startMs-current.startMs)/2:500):0;
  const progress=duration?Math.max(0,Math.min(1,(time-current!.startMs)/duration)):1;
  const blend=progress*progress*(3-2*progress);
  // A cover change must not reuse an Img whose previous decode is still pending.
  const layer=(uri:string,c:Crop|undefined,opacity:number,coverIndex:number)=><MediaFrame key={`${coverIndex}:${uri}`} style={{position:'absolute',inset:0,width:'100%',height:'100%',opacity}} crop={c}>
    {coverElement(uri,c)}
  </MediaFrame>;
  return <div style={{...style,position:style?.position??'relative',overflow:'hidden'}}>
    {previous && blend<1 && layer(previous.uri,previous.crop??crop,1,index-1)}
    {layer(current?.uri??src,current?.crop??crop,blend,index)}
    {showBottomScrim && <BottomScrim/>}
  </div>;

}
export function MediaFrame({
  style,
  crop,
  children,
  showBottomScrim = false,
}: {
  style?: React.CSSProperties;
  crop?: Crop;
  children: React.ReactNode;
  showBottomScrim?: boolean;
}) {
  const c = readCrop(crop);
  return (
    <div style={{ ...style, position:style?.position??'relative', overflow: "hidden" }}>
      <div
        style={{
          width: "100%",
          height: "100%",
          transform: `scale(${c.zoom})`,
          transformOrigin: `${c.x! * 100}% ${c.y! * 100}%`,
        }}
      >
        {children}
      </div>
      {showBottomScrim && <BottomScrim/>}
    </div>
  );
}
export function MediaVideo({
  crop,
  style,
  showBottomScrim = false,
  ...props
}: React.ComponentProps<typeof OffthreadVideo> & { crop?: Crop; showBottomScrim?: boolean }) {
  const c = readCrop(crop);
  return (
    <MediaFrame style={style} crop={c} showBottomScrim={showBottomScrim}>
      <OffthreadVideo
        {...props}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: `${c.x! * 100}% ${c.y! * 100}%`,
        }}
      />
    </MediaFrame>
  );
}
