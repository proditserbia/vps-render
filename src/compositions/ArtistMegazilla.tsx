import {withCjk} from "../CjkTypography";
import {setImageDecodeDiagnosticFrame} from '../imageDecodeDiagnostics';
import {attachedProjection} from './copyMotion';
import {megazillaProgress} from "./megazillaProgress";
import {useCopyLayout} from "../copyLayout";
import {nyCopySpacing} from './nyCopySpacing';
import {templateTheme} from '../templateTheme';
import {MediaImage} from "../MediaFrame";
import {framedMediaProjection, inverse3} from '../mediaProjection';
import {DoohVideo} from "../DoohVideo";
import megazillaLogoEntry from "./megazilla-logo-entry.json";
import { FittedDoohSvgText } from "../FittedDoohText";
import { doohStaticAsset, DoohFonts } from "../doohAssets";
import React from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Img,
  OffthreadVideo,
  getRemotionEnvironment,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { artistLADefaults, type ArtistLAProps } from "./ArtistSunsetLA";
import { GodzillaSidePanel } from "./ArtistGodzilla";
import { GodzillaGlass } from "./GodzillaGlass";
import geometry from "../data/megazilla-geometry.json";
import streetTrack from "../data/social-tracking.json";
import { homography, matrix, rowAt, visiblePolygon } from "./megaProjection";
import { photoProjection } from "./megazillaPhotoProjection";
import { resolveDoohProps } from "./UsDoohTesting";

type Element = {
  id: string;
  kind: string;
  rect: number[];
  asset?: string;
  text?: string;
  font?: string;
  fontSize?: number;
  color?: number[];
  rows: number[][];
};
const elements = geometry.items as Element[];
const plane: React.CSSProperties = {
  position: "absolute",
  left: 0,
  top: 0,
  transformOrigin: "0 0",
};
const asset = (uri: string) =>
  /^(https?:|data:|blob:)/.test(uri) ? uri : staticFile(uri);
export const megazillaDefaults: ArtistLAProps = {
  ...artistLADefaults,
  background: doohStaticAsset("assets/godzilla/insitu-background.png"),
};
export const megaPanels = [
  { id: "farleft-panel01", width: 2352, height: 1666, x: 0, y: 0 },
  { id: "centerleft-panel02", width: 4124, height: 1666, x: 2352, y: 0 },
  { id: "centerright-panel03", width: 4124, height: 1666, x: 6476, y: 0 },
  { id: "farright-panel04", width: 1952, height: 1666, x: 10600, y: 0 },
  { id: "bottomcenter-panel05", width: 4840, height: 1198, x: 4056, y: 1666 },
];
const Fonts = () => <DoohFonts prefix="Mega" />;
// The outgoing AE plane passes close to the camera. Keep its silhouette,
// but limit magnification across the photo by bounding the depth gradient.
// Coordinates are in the shared 8248 x 2864 scene, before splitting panels.
function outgoingPhotoTexture(tracked: number[], frame: number, width: number, height: number, coverage: number[][]) {
  const left = Math.min(...coverage.map(p => p[0]));
  const depth = 0.00004;
  const t = Math.min(1, (frame - 230) / 42);
  const scale = Math.max(8248 / (1 + depth * 8248) / width, 2864 / height) * (1 + 0.26 * t * t);
  // Inverse projection around the middle of the moving image. The far edge
  // can grow by at most 33% relative to the near edge, even at the flip.
  const w = 1 - left * depth;
  const stable = [
    1 / scale, 0, -left / scale,
    height / 2 * depth, 1 / scale, height / 2 * w - 1432 / scale,
    depth, 0, w,
  ];
  if (frame >= 246) return inverse3(stable);
  // Blend in screen space, matching depth at the same point on both planes.
  const original = inverse3(tracked);
  const centerDepth = (m: number[]) => m[6] * 4124 + m[7] * 1432 + m[8];
  const ratio = centerDepth(stable) / centerDepth(original);
  const u = (frame - 230) / 16;
  const blend = u * u * (3 - 2 * u);
  return inverse3(stable.map((v, i) => blend * v + (1 - blend) * ratio * original[i]));
}
function pose(e: Element, f: number) {
  const r = rowAt(e.id === "videoLogo" ? megazillaLogoEntry : e.rows, f),
    corners = [r.slice(0, 2), r.slice(2, 4), r.slice(4, 6), r.slice(6, 8)];
  let h = homography(Math.max(e.rect[2], 1), Math.max(e.rect[3], 1), corners);
  const photoButton=e.id === 'photoLike' || e.id === 'photoSubscribe';
  if(photoButton){
    const mask=elements.find(x=>x.id==='photoMask')!;
    const m=rowAt(mask.rows,120),r0=rowAt(e.rows,120);
    const restCorners=[r0.slice(0,2),r0.slice(2,4),r0.slice(4,6),r0.slice(6,8)].map(p=>[p[0]+(m[2]-m[0])*240/8779,p[1]+(m[3]-m[1])*240/8779]);
    const restGraphic=homography(e.rect[2],e.rect[3],restCorners);
    h=attachedProjection(photoProjection(mask.rect,mask.rows,f),photoProjection(mask.rect,mask.rows,120),restGraphic);
  }
  // Keep clear artist/title/button gaps in each element's local plane, so
  // the spacing follows the perspective throughout entry and exit.
  const copyOffset: Record<string, number> = {openingTitle: -57, openingPill: -150, closingTitle: -60, closingPill: -150};
  const offset = copyOffset[e.id] ?? 0;
  h[2] += h[1] * offset; h[5] += h[4] * offset; h[8] += h[7] * offset;
  const centerW = h[6] * e.rect[2] / 2 + h[7] * e.rect[3] / 2 + h[8];
  const outgoingPhoto = e.id === "photo" || e.id === "photoMask";
  // The leading (right) edge reaches the screen before the centre crosses
  // the camera. Orient both planes by that edge and clip at w=0.
  const enteringVideo = (e.id === 'video' || e.id === 'videoMask') && f >= 246 && f < 260;
  if (enteringVideo) {
    if (h[6] * e.rect[2] + h[8] < 0) h = h.map(value => -value);
  } else if (outgoingPhoto) h = photoProjection(e.rect, e.rows, f);
  else if (!photoButton && centerW < 0) h = h.map(value => -value);
  const determinant = h[0]*(h[4]*h[8]-h[5]*h[7])-h[1]*(h[3]*h[8]-h[5]*h[6])+h[2]*(h[3]*h[7]-h[4]*h[6]);
  const w = h[6]*e.rect[2]/2+h[7]*e.rect[3]/2+h[8];
  const frontFacing = Number.isFinite(determinant) && (outgoingPhoto || photoButton || enteringVideo || (Math.abs(w)>0.0001 && determinant / (w*w*w)>0));
  return { corners, opacity: enteringVideo ? 1 : r[8], h, frontFacing };
}
function maskAt(id: string, f: number) {
  const e = elements.find((x) => x.id === id)!;
  const { corners, h, frontFacing } = pose(e, f);
  if (!frontFacing) return "polygon(0 0,0 0,0 0)";
  const ws = [h[8], h[6]*e.rect[2]+h[8], h[7]*e.rect[3]+h[8], h[6]*e.rect[2]+h[7]*e.rect[3]+h[8]];
  // The reference has a 52 px radius in the 1920 x 1080 video plane.
  // Round before projection so clipped screen edges stay straight.
  if (id === "videoMask" || ws.some(w => w <= 0.0001)) {
    const polygon = visiblePolygon(h,e.rect[2],e.rect[3],id === "videoMask" ? 52 : 0);
    return polygon.length >= 3 ? 'polygon('+polygon.map(p=>p[0]+'px '+p[1]+'px').join(',')+')' : 'polygon(0 0,0 0,0 0)';
  }
  const pts = [corners[0], corners[1], corners[3], corners[2]];
  const near = (a: number[], b: number[]) => {
    const k = Math.min(0.12, 240 / Math.hypot(b[0] - a[0], b[1] - a[1]));
    return a.map((v, i) => v + (b[i] - v) * k);
  };
  let d = "";
  pts.forEach((p, i) => {
    const a = near(p, pts[(i + 3) % 4]),
      b = near(p, pts[(i + 1) % 4]);
    d += `${i ? "L" : "M"}${a.join(" ")} Q${p.join(" ")} ${b.join(" ")} `;
  });
  return `path('${d}Z')`;
}
const Tracked: React.FC<{
  element: Element;
  frame: number;
  props: ArtistLAProps;
  copy: ReturnType<typeof useCopyLayout> & {lineHeight:number;hangulBoundary:boolean};
}> = ({ element: e, frame, props, copy }) => {
  const { fps } = useVideoConfig();
  const { opacity, h, frontFacing } = pose(e, frame);
  const theme=templateTheme(props);
  // Keep each AE entry track, but flow title/pill after the measured copy.
  // Text and pill planes use different local scales in the reference.
  let copyOffset = e.kind === 'artist' || e.kind === 'title' ? -40 : 0;
  const opening = e.id.startsWith('opening');
  const tighten = copy.lineHeight===1
    ? copy.size*((opening ? .16 : .09) + (copy.hangulBoundary ? .10 : 0))
    : 0;
  if (e.kind === 'title') copyOffset += copy.artistHeight - 105 + copy.size*(copy.lineHeight===1?.38:.12) - tighten;
  if (e.kind === 'pill') copyOffset = (copy.artistHeight + copy.titleHeight - 245 + copy.size*(copy.lineHeight===1?.5:.24) - tighten) * (2.853 / 1.742);
  if(copy.leftShift && e.kind==='pill') copyOffset=0;
  h[2] += h[1] * copyOffset; h[5] += h[4] * copyOffset; h[8] += h[7] * copyOffset;
  if(copy.leftShift && e.id.startsWith('opening') && (e.kind==='artist'||e.kind==='title')) {
    // Post-translate the entire tracked plane, including perspective terms.
    h[0]-=600*h[6]; h[1]-=600*h[7]; h[2]-=600*h[8];
  }
  if(copy.leftShift && e.kind==='pill') {
    // Dock beside the logo at rest, retaining the pill's AE entry/exit track.
    const opening=e.id.startsWith('opening');
    const rest=pose(e,opening?120:480).h;
    const dx=(opening?4780:1800)-rest[2]/rest[8];
    const dy=(opening?2500:80)-rest[5]/rest[8];
    const det=rest[0]*rest[4]-rest[1]*rest[3];
    const lx=(dx*rest[4]-dy*rest[1])/det;
    const ly=(dy*rest[0]-dx*rest[3])/det;
    h[2]+=h[0]*lx+h[1]*ly; h[5]+=h[3]*lx+h[4]*ly; h[8]+=h[6]*lx+h[7]*ly;
    if(opening){h[0]*=.6;h[3]*=.6;h[6]*=.6;h[1]*=.6;h[4]*=.6;h[7]*=.6;}
  }
  if(copy.leftShift && ['photoLike','photoSubscribe'].includes(e.id)){
    h[0]+=600*h[6];h[1]+=600*h[7];h[2]+=600*h[8];
  }
  const [, , width, height] = e.rect;
  if (
    !frontFacing ||
    opacity < 0.001 ||
    !h.every(Number.isFinite) ||
    width < 0.01 ||
    height < 0.01
  )
    return null;
  const media = e.kind === 'image' || e.kind === 'video';
  const restFrame = e.kind === 'image' ? 120 : 480;
  const mask = media ? elements.find(item=>item.id===(e.kind==='image'?'photoMask':'videoMask')) : undefined;
  const restCorners = mask ? pose(mask,restFrame).corners : [];
  const visibleWidth = media ? Math.min(8248,Math.max(...restCorners.map(p=>p[0]))) : width;
  const visibleHeight = media ? Math.min(2864,Math.max(...restCorners.map(p=>p[1]))) : height;
  const imageCrop=props.coverArt?.filter(c=>c.startMs<=frame*1000/60).pop()?.crop ?? props.imageCrop;
  const mediaCrop=e.kind==='video' && props.featuredVideo ? props.videoCrop : imageCrop;
  const coverage=mask ? visiblePolygon(pose(mask,frame).h,mask.rect[2],mask.rect[3]) : undefined;
  const trackedMotion = media ? framedMediaProjection(h,pose(e,restFrame).h,width,height,visibleWidth,visibleHeight,mediaCrop,coverage) : h;
  const mediaMotion = e.id === 'photo' && frame > 230 && frame < 274 && coverage?.length
    ? outgoingPhotoTexture(trackedMotion, frame, width, height, coverage)
    : trackedMotion;
  const style: React.CSSProperties = {
    ...plane,
    width,
    height,
    opacity,
    // Crop within the visible LED area, not the oversized reference image plane.
    // Keep the original masks, player UI and projective motion independent.
    transform: matrix(mediaMotion),
  };
  let child: React.ReactNode;
  if (e.kind === "image")
    child = (
      <MediaImage showBottomScrim={props.showBottomScrim}
        crop={props.imageCrop} covers={props.coverArt} src={props.featuredArtistImage}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    );
  else if (e.kind === "video") {
    // Hold the first frame on the newly exposed sliver, keeping the original
    // video and cover clocks from frame 247 onward at both 30 and 60 fps.
    const start = Math.round((Math.min(frame, 247) / 60) * fps);
    child = (
      <Sequence from={start} layout="none">
        <DoohVideo showBottomScrim={props.showBottomScrim} crop={props.featuredVideo ? props.videoCrop : props.imageCrop} fallbackImage={props.featuredArtistImage} covers={props.coverArt} clockOffsetFrames={start}
          videoStartMs={props.videoStartMs}
          src={props.featuredVideo ? asset(props.featuredVideo) : ""}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </Sequence>
    );
  }
  else if (e.kind === "asset")
    child = (
      <Img
        src={doohStaticAsset(e.asset!)}
        style={{ width: "100%", height: "100%" }}
      />
    );
  else if (e.kind.startsWith("logo-"))
    child = (
      <Img
        src={doohStaticAsset(`assets/la-sunset/${e.kind==='logo-black' && theme.dark ? 'logo-white' : e.kind}.png`)}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
      />
    );
  else if (["bar", "circle", "tint"].includes(e.kind))
    child = (
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: e.kind === "circle" ? "50%" : 0,
          background: e.kind === "tint" ? "#ffffff40" : "#ff0060",
        }}
      />
    );
  else if (e.kind === "pill")
    child = (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <rect
          x={5}
          y={5}
          width={width * .68 - 10}
          height={height * .48 - 10}
          rx={height * 0.09}
          fill={e.id.startsWith("closing") ? "none" : theme.background}
          stroke={e.id.startsWith("closing") ? "white" : theme.foreground}
          strokeWidth={7}
        />
        <FittedDoohSvgText
          text={props.pillCopy.replace(/\s+/g,' ')}
          prefix="Mega"
          family="MegaRoboto, var(--cjk-roboto, sans-serif)"
          baseSize={height * 0.28}
          maxWidth={width * 0.56}
          maxHeight={height * 0.28}
          x={width * .68 / 2}
          y={height * 0.34}
          textAnchor="middle"
          fill={e.id.startsWith("closing") ? "white" : theme.foreground}
        />
      </svg>
    );
  else {
    const text = e.kind === "title" ? copy.title : copy.artist;
    const fill = e.id.startsWith("closing")
      ? "white"
      : e.kind === "title"
        ? (props.songTitleColor ?? "#142467")
        : theme.foreground;
    child = (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        overflow="visible"
      >
        <text fontFamily={e.kind === "title" ? "MegaBold, var(--cjk-bold, sans-serif)" : "MegaExtra, var(--cjk-extra, sans-serif)"}
          fontSize={copy.size} fill={fill} xmlSpace="preserve">
          {text.split('\n').map((line, i) => <tspan key={i} x={0} y={copy.size+i*copy.size*copy.lineHeight}>{line}</tspan>)}
        </text>
      </svg>
    );
  }
  return <div style={style}>{child}</div>;
};
const Progress: React.FC<{ id: string; frame: number }> = ({ id, frame }) => {
  const e = elements.find((x) => x.id === id)!;
  const { h, frontFacing } = pose(e, frame);
  const gradientId = 'mega-progress-' + React.useId().replace(/:/g, '');
  if (!frontFacing) return null;
  const w = e.rect[2],
    ht = e.rect[3];
  const photo = id === "photoMask";
  const y = ht * (photo ? 0.952 : 0.752);
  const start = photo ? 0 : 0.05;
  const progress = megazillaProgress(photo, frame);
  return (
    <div style={{ ...plane, width: w, height: ht, transform: matrix(h) }}>
      <svg width={w} height={ht}>
        <defs>
          {/* Anchor the ramp on the full card, before clipping to Panel 05. */}
          <linearGradient id={gradientId} gradientUnits="userSpaceOnUse"
            x1={0} y1={y} x2={w * progress} y2={y}>
            <stop offset="0%" stopColor="#ff0033" />
            <stop offset="35%" stopColor="#ff0f57" />
            <stop offset="60%" stopColor="#ff1c79" />
            <stop offset="80%" stopColor="#ff248a" />
            <stop offset="94%" stopColor="#ff2791" />
          </linearGradient>
        </defs>
        <path
          // Extend the track to the media edge; the outer rounded mask clips it.
          d={`M${w * start} ${y} H${w}`}
          stroke="#ffffff40"
          strokeWidth={14}
        />
        <path
          d={`M${w * start} ${y} H${w * progress}`}
          stroke={`url(#${gradientId})`}
          strokeWidth={14}
        />
        <circle cx={w * progress} cy={y} r={20} fill="#ff0033" />
      </svg>
    </div>
  );
};
export const MegazillaCenter: React.FC<
  ArtistLAProps & { masked?: boolean }
> = ({ masked = true, ...props }) => {
  const f = (useCurrentFrame() * 60) / useVideoConfig().fps;
  const theme=templateTheme(props);
  const copy = nyCopySpacing(useCopyLayout(props.artistName, props.songTitle, "Mega", 840, 350, 105));
  const openingCopy = nyCopySpacing(useCopyLayout(props.artistName, props.songTitle, "Mega", 840, 380, 115));
  const draw = (ids: string[]) =>
    elements
      .filter((e) => ids.includes(e.id))
      .map((e) => <Tracked key={e.id} element={e} frame={f} props={props} copy={e.id.startsWith('opening') || e.id.startsWith('photo') ? openingCopy : copy} />);
  return (
    <div
      style={{
        ...plane,
        width: 8248,
        height: 2864,
        overflow: "hidden",
        background: theme.background,
        clipPath: masked
          ? "polygon(0 0,8248px 0,8248px 1666px,6544px 1666px,6544px 2864px,1704px 2864px,1704px 1666px,0 1666px)"
          : undefined,
      }}
    >
      <Fonts />
      {f >= 246 && (
        <div
          style={{
            ...plane,
            width: 8248,
            height: 2864,
            clipPath: maskAt("videoMask", f),
          }}
        >
          {draw(["video", "videoLike", "videoSubscribe"])}
          <Progress id="videoMask" frame={f} />
        </div>
      )}
      {/* The logo follows its own tracked plane, outside the video matte.
          The departing photo below still occludes it naturally. */}
      {f >= megazillaLogoEntry[0][0] && draw(["videoLogo"])}
      {f < 310 &&
        draw([
          "openingArtist",
          "openingArtist2",
          "openingTitle",
          "openingPill",
          "openingLogo",
          "logoFrame1",
          "logoFrame2",
        ])}
      {f < 306 && (
        <div
          style={{
            ...plane,
            width: 8248,
            height: 2864,
            clipPath: maskAt("photoMask", f),
            transform:openingCopy.leftShift?'translateX(-600px)':undefined,
          }}
        >
          {draw(["photo", "photoLike", "photoSubscribe"])}
          <Progress id="photoMask" frame={f} />
        </div>
      )}
      {f >= 304 &&
        draw([
          "closingArtist",
          "closingArtist2",
          "closingTitle",
          "closingPill",
        ])}
    </div>
  );
};
export const MegazillaMaster: React.FC<ArtistLAProps> = (props) => (
  <AbsoluteFill style={{ background: "#444", overflow: "hidden" }}>
    <div style={{ ...plane, width: 2352, height: 1666 }}>
      <GodzillaSidePanel {...props} side="left" />
    </div>
    <div style={{ ...plane, left: 2352, width: 8248, height: 2864 }}>
      <MegazillaCenter {...props} />
    </div>
    <div style={{ ...plane, left: 10600, width: 1952, height: 1666 }}>
      <GodzillaSidePanel {...props} side="right" />
    </div>
  </AbsoluteFill>
);
export const MegazillaFlat: React.FC<ArtistLAProps> = (props) => (
  <div style={{ ...plane, width: 12552, height: 2864, transform: "scale(.5)" }}>
    <MegazillaMaster {...props} />
  </div>
);
const Panel: React.FC<ArtistLAProps & { panelIndex: number }> = ({
  panelIndex,
  ...props
}) => {
  const p = megaPanels[panelIndex];
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div
        style={{ ...plane, left: -p.x, top: -p.y, width: 12552, height: 2864 }}
      >
        <MegazillaMaster {...props} />
      </div>
    </AbsoluteFill>
  );
};
const Surface: React.FC<{
  width: number;
  height: number;
  h: number[];
  children: React.ReactNode;
}> = ({ width, height, h, children }) => (
  <div style={{ ...plane, width, height, transform: matrix(h) }}>
    {children}
  </div>
);
export const MegazillaInSitu: React.FC<ArtistLAProps> = (props) => {
  const h = homography(8248, 1666, [
    [407.02, 423.83],
    [1512.52, 62.37],
    [390.75, 637.77],
    [1546.92, 413.26],
  ]);
  return (
    <AbsoluteFill style={{ background: "black", overflow: "hidden" }}>
      <GodzillaGlass />
      <Img
        src={doohStaticAsset("assets/godzilla/insitu-background.png")}
        style={{ width: 1920, height: 1080 }}
      />
      <Surface width={8248} height={2864} h={h}>
        <MegazillaCenter {...props} />
      </Surface>
      <Surface
        width={1952}
        height={1666}
        h={homography(1952, 1666, [
          [1504.74, 74.01],
          [1708.28, 205.51],
          [1538.62, 413.19],
          [1753.2, 496.71],
        ])}
      >
        <GodzillaSidePanel {...props} side="right" />
      </Surface>
      <svg width={0} height={0}>
        <defs>
          <clipPath id="mega-canopy">
            <path d="M732 319 C748 262 820 232 1009 231 Z" />
          </clipPath>
        </defs>
      </svg>
      <Img
        src={doohStaticAsset("assets/godzilla/insitu-foreground.png")}
        style={{
          ...plane,
          width: 1920,
          height: 1080,
          clipPath: "url(#mega-canopy)",
          filter: "url(#godzilla-glass-transmission-v4)",
        }}
      />
    </AbsoluteFill>
  );
};
export const MegazillaSocial: React.FC<ArtistLAProps> = (props) => {
  const index = Math.min(
    449,
    Math.round((useCurrentFrame() * 30) / useVideoConfig().fps),
  );
  const track = streetTrack[index];
  const [anchor, pos, scale] = track[1] as number[][];
  const corners = track[2] as number[][];
  const side = track[3] as number[][];
  const [sa, sp, ss] = track[4] as number[][];
  const sidePoints = side.map(([x, y]) => [
    sp[0] + ((x - sa[0]) * ss[0]) / 100,
    sp[1] + ((y - sa[1]) * ss[1]) / 100,
  ]);
  return (
    <AbsoluteFill style={{ background: "black", overflow: "hidden" }}>
      <Audio volume={6.3} src={doohStaticAsset("assets/audio/ny-street-ambient.m4a")} />
      <div
        style={{
          ...plane,
          width: 4096,
          height: 2304,
          transform: `translate(${pos[0]}px,${pos[1]}px) scale(${scale[0] / 100}) translate(${-anchor[0]}px,${-anchor[1]}px)`,
        }}
      >
        <OffthreadVideo
          muted
          src={doohStaticAsset("assets/social/ny-street.mp4")}
          style={{ width: 4096, height: 2304 }}
        />
        <Surface width={8248} height={2864} h={homography(8248, 2864, corners)}>
          <MegazillaCenter {...props} />
        </Surface>
        <Surface
          width={1952}
          height={1666}
          h={homography(1952, 1666, sidePoints)}
        >
          <GodzillaSidePanel {...props} side="right" />
        </Surface>
      </div>
      {(index <= 45 || index >= 360) && (
        <Img
          src={doohStaticAsset(
            `assets/social/branding/${String(index).padStart(3, "0")}.png`,
          )}
          style={{ ...plane, width: 1080, height: 1920 }}
        />
      )}
    </AbsoluteFill>
  );
};
type Input = Record<string, unknown>;
export const megazillaOutputs: Record<
  string,
  { width: number; height: number; fps: number; durationInFrames: number }
> = {
  flat: { width: 6276, height: 1432, fps: 30, durationInFrames: 450 },
  insitu: { width: 1920, height: 1080, fps: 30, durationInFrames: 450 },
  social: { width: 1080, height: 1920, fps: 30, durationInFrames: 450 },
  ...Object.fromEntries(
    megaPanels.map((p, i) => [
      `panel0${i + 1}`,
      { width: p.width, height: p.height, fps: 60, durationInFrames: 900 },
    ]),
  ),
};
const AppScene: React.FC<Input> = (input) => {
  const diagnosticFrame=useCurrentFrame(), diagnosticFps=useVideoConfig().fps;
  if(getRemotionEnvironment().isRendering)setImageDecodeDiagnosticFrame(diagnosticFrame,diagnosticFps);
  const props = resolveDoohProps("ny", input),
    variant = String(input.outputVariant);
  if (!Object.hasOwn(megazillaOutputs, variant))
    throw Error(`Unsupported Megazilla output: ${variant}`);
  if (variant === "flat") return <MegazillaFlat {...props} />;
  if (variant === "insitu") return <MegazillaInSitu {...props} />;
  if (variant === "social") return <MegazillaSocial {...props} />;
  return <Panel {...props} panelIndex={Number(variant.slice(-1)) - 1} />;
};
const appDefaults: Input = {
  outputVariant: "flat",
  artistName: { type: "text", value: "Artist Name" },
  songTitle: { type: "text", value: "SONG TITLE" },
  pillCopy: { type: "text", value: "New Single" },
  featuredArtistImage: {
    type: "image",
    uri: megazillaDefaults.featuredArtistImage,
  },
};
export const MegazillaCompositions = () => (
  <>
    <Composition
      id="us-dooh-mega-test-v1"
      component={withCjk(AppScene)}
      {...megazillaOutputs.flat}
      defaultProps={appDefaults}
      calculateMetadata={({ props }) => {
        resolveDoohProps("ny", props);
        const variant = String(props.outputVariant);
        if (!Object.hasOwn(megazillaOutputs, variant))
          throw Error(`Unsupported Megazilla output: ${variant}`);
        return megazillaOutputs[variant];
      }}
    />
    <Composition
      id="artist-megazilla-master-v1"
      component={withCjk(MegazillaMaster)}
      width={12552}
      height={2864}
      fps={60}
      durationInFrames={900}
      defaultProps={megazillaDefaults}
    />
    <Composition
      id="artist-megazilla-flat-v1"
      component={withCjk(MegazillaFlat)}
      width={6276}
      height={1432}
      fps={30}
      durationInFrames={450}
      defaultProps={megazillaDefaults}
    />
    <Composition
      id="artist-megazilla-insitu-v1"
      component={withCjk(MegazillaInSitu)}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={450}
      defaultProps={megazillaDefaults}
    />
    <Composition
      id="artist-megazilla-social-v1"
      component={withCjk(MegazillaSocial)}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={450}
      defaultProps={megazillaDefaults}
    />
    {megaPanels.map((p, i) => (
      <Composition
        key={p.id}
        id={`artist-megazilla-${p.id}-v1`}
        component={withCjk(Panel)}
        width={p.width}
        height={p.height}
        fps={60}
        durationInFrames={900}
        defaultProps={{ ...megazillaDefaults, panelIndex: i }}
      />
    ))}
  </>
);

