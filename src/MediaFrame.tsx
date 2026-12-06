import React from "react";
import {mediaClockMs} from './mediaClock';
import {
  Img,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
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
export function MediaImage({
  src,
  style,
  crop,
  covers,
  clockOffsetFrames = 0,
}: {
  src: string;
  style?: React.CSSProperties;
  crop?: Crop;
  covers?: Cover[];
  clockOffsetFrames?: number;
}) {
  const time = mediaClockMs(useCurrentFrame(), useVideoConfig().fps, clockOffsetFrames);
  const index=covers?.reduce((last,c,i)=>c.startMs<=time?i:last,-1) ?? -1;
  const current=index>=0?covers![index]:undefined;
  const previous=index>0?covers![index-1]:undefined;
  const next=index>=0?covers?.[index+1]:undefined;
  const duration=current&&previous?Math.min(500,(current.startMs-previous.startMs)/2,next?(next.startMs-current.startMs)/2:500):0;
  const progress=duration?Math.max(0,Math.min(1,(time-current!.startMs)/duration)):1;
  const blend=progress*progress*(3-2*progress);
  const layer=(uri:string,c:Crop|undefined,opacity:number)=><MediaFrame style={{position:'absolute',inset:0,width:'100%',height:'100%',opacity}} crop={c}>
    <Img src={mediaUri(uri)} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:`${(c?.x??.5)*100}% ${(c?.y??1/3)*100}%`}}/>
  </MediaFrame>;
  return <div style={{...style,position:style?.position??'relative',overflow:'hidden'}}>
    {previous && blend<1 && layer(previous.uri,previous.crop??crop,1)}
    {layer(current?.uri??src,current?.crop??crop,blend)}
  </div>;

}
export function MediaFrame({
  style,
  crop,
  children,
}: {
  style?: React.CSSProperties;
  crop?: Crop;
  children: React.ReactNode;
}) {
  const c = readCrop(crop);
  return (
    <div style={{ ...style, overflow: "hidden" }}>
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
    </div>
  );
}
export function MediaVideo({
  crop,
  style,
  ...props
}: React.ComponentProps<typeof OffthreadVideo> & { crop?: Crop }) {
  const c = readCrop(crop);
  return (
    <MediaFrame style={style} crop={c}>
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
