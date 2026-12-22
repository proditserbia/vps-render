import {setImageDecodeDiagnosticFrame} from '../imageDecodeDiagnostics';
import {hasCjk} from "../cjkText";
import {useCjkTypography,withCjk} from "../CjkTypography";
import {empVideoKey} from './empVideoSource';
import {useCopyLayout} from "../copyLayout";
import {readTheme,templateTheme,lightForeground} from '../templateTheme';
import {MediaImage,MediaVideo,readCrop,readSafeArea,type SafeArea,type Crop,type Cover} from "../MediaFrame";
import React from "react";
import {
  AbsoluteFill,
  Composition,
  Img,
  Sequence,
  staticFile,
  getRemotionEnvironment,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { EmpAudio } from "./EmpAudio";
import {empTiming, readEmpStart, validateEmpSource} from './empTiming';
import {empPalette} from './empPalette';
import { EmpBrand, empCopyMotion } from "./EmpMotion";
import outputs from "../empOutputs.json";
import geometry from "../data/emp-geometry.json";
import { matrix } from "./megaProjection";
import { empPlaneAt } from "./empProjection";
import { DoohFonts, doohStaticAsset } from "../doohAssets";
import { FittedDoohText } from "../FittedDoohText";

type Variant = keyof typeof outputs;
type Slot = string | { type?: string; value?: any; uri?: string; crop?: Crop };
export type EmpInput = {
  outputVariant?: string;
  [key: string]: Slot | undefined;
};
type Copy = {
  artistName: string;
  songTitle: string;
  pillCopy: string;
  verticalArtist: string;
  verticalTitle: string;
  featuredArtistImage: string;
  featuredVideo: string;
  songTitleColor: string;
  textColor: string;
  videoTextColor: string;
  bannerColor: string;
  bannerTextColor: string;
  backgroundColor: string;
  colorMode: string;
  fullAudio10: string;
  fullAudio15: string;
  artistLiner: string;
  sourceAudio: string;
};
const read = (p: EmpInput, key: string, fallback = "") => {
  const v = p[key];
  const value = typeof v === "string" ? v : (v?.value ?? v?.uri ?? fallback);
  if (typeof value !== 'string') throw new Error(`Invalid ${key}`);
  return value.trim();
};
export function resolveEmp(p: EmpInput): Copy {
  readEmpStart(p.emp10InMs); readEmpStart(p.emp15InMs);
  const result: Record<string, string> = {};
  for (const key of [
    "artistName",
    "songTitle",
    "pillCopy",
    "featuredArtistImage",
  ]) {
    result[key] = read(p, key);
    if (!result[key]) throw new Error(`EMP requires ${key}`);
  }
  for (const key of ["artistName", "songTitle", "pillCopy"])
    if (result[key].length > 160) throw new Error(`${key} is too long`);
  // Other role colors remain template-controlled; banner contrast can be supplied.
  Object.assign(result,empPalette(read(p,'songTitleColor','#ff8732'),
    p.bannerTextColor === undefined ? undefined : read(p,'bannerTextColor')));
  const theme=templateTheme(readTheme(p));
  Object.assign(result,{colorMode:theme.mode,textColor:theme.foreground,backgroundColor:theme.background});
  for (const key of [
    "featuredVideo",
    "verticalArtist",
    "verticalTitle",
    "fullAudio10",
    "fullAudio15",
    "artistLiner",
    "sourceAudio",
  ])
    result[key] = read(p, key);
  for (const key of ["verticalArtist", "verticalTitle"])
    if (result[key].length > 160) throw new Error(`${key} is too long`);
  if(p.featuredArtistImageSocial!==undefined){
    const social=read(p,'featuredArtistImageSocial');
    if(!social)throw new Error('Invalid featuredArtistImageSocial');
    if(String(p.outputVariant??'').startsWith('social-'))result.featuredArtistImage=social;
  }
  result.featuredVideo = read(p,empVideoKey(p));
  if (!result.featuredVideo && !result.sourceAudio && !read(p,'featuredVideoSocial10') && !read(p,'featuredVideoSocial15') && readEmpStart(p[String(p.outputVariant??'').endsWith('-10')?'emp10InMs':'emp15InMs'])!==0)
    throw new Error('EMP source start requires a video or source audio');
  return result as Copy;
}
export const empDefaults: EmpInput = {
  artistName: "Gracie Abrams",
  songTitle: "Look at My Life",
  pillCopy: "New Song",
  featuredArtistImage: "assets/emp/artist.jpg",
  // Missing PMV must never silently pick up the local demo video.
  featuredVideo: "",
  outputVariant: "landscape-15",
};
const src = (value: string) =>
  /^(https?:|data:|blob:)/.test(value) ? value : staticFile(value);
const pos: React.CSSProperties = {
  position: "absolute",
  left: 0,
  top: 0,
  transformOrigin: "0 0",
};
const Logo: React.FC<{
  x: number;
  y: number;
  width: number;
  color?: string;
}> = ({ x, y, width, color = "#000000" }) => {
  const asset = doohStaticAsset("assets/la-sunset/logo-black.png");
  const style: React.CSSProperties = {
    position: "absolute",
    left: x - (width * 195) / 1243,
    top: y - (width * 136) / 1243,
    width: (width * 1636) / 1243,
  };
  return (
    <>
      <Img src={asset} style={{...style,filter:"drop-shadow(0 3px 6px rgba(0,0,0,.40))"}} />
      <div
        style={{
          ...style,
          height: (width * 550) / 1243,
          background: color,
          maskImage: `url("${asset}")`,
          WebkitMaskImage: `url("${asset}")`,
          maskSize: "100% 100%",
          WebkitMaskSize: "100% 100%",
          clipPath: "inset(0 0 0 39%)",
        }}
      />
    </>
  );
};
const Fit: React.FC<{
  text: string;
  size: number;
  width: number;
  height: number;
  bold?: boolean;
  style?: React.CSSProperties;
}> = ({ text, size, width, height, bold, style }) => (
  <FittedDoohText
    text={text}
    prefix="Mega"
    family={bold ? "MegaExtra, var(--cjk-extra, sans-serif)" : "MegaBold, var(--cjk-bold, sans-serif)"}
    baseSize={size}
    maxWidth={width}
    maxHeight={height}
    style={style ?? {}}
  />
);

// Keep the approved line breaks and size budget. Only close the space
// between the two blocks, leaving the title leading and CTA clearance intact.
export function empArtistGap(locale:string, vertical:boolean, cjk:boolean, size:number) {
  if (!cjk) return vertical ? 0 : -12;
  if (locale === 'ko-KR') return -Math.round(size * 0.09);
  if (locale === 'ja-JP' && vertical) return -Math.round(size * 0.035);
  return 16;
}

// Keep the copy's readability layer separate from the wordmark's backing.
function empMediaScrim(vertical:boolean, whiteLogo:boolean, whiteCopy:boolean) {
  if (!whiteLogo && !whiteCopy) return 'none';
  if (vertical) {
    if (!whiteLogo) return 'linear-gradient(180deg,transparent 23.8%,rgba(0,0,0,.42) 27%,rgba(0,0,0,.42) 60%,transparent 80%)';
    if (!whiteCopy) return 'radial-gradient(ellipse 290px 145px at 366px 418px,rgba(0,0,0,.25) 35%,transparent 100%)';
    return 'linear-gradient(180deg, transparent 4%, rgba(0,0,0,.50) 18%, rgba(0,0,0,.50) 24%, rgba(0,0,0,.42) 30%, rgba(0,0,0,.42) 60%, transparent 80%)';
  }
  return [
    whiteLogo && 'radial-gradient(ellipse 740px 530px at 94% 2%, rgba(0,0,0,.58), rgba(0,0,0,.53) 54%, rgba(0,0,0,.20) 77%, rgba(0,0,0,.04) 92%, transparent 100%)',
    whiteCopy && 'linear-gradient(90deg,rgba(0,0,0,.42),rgba(0,0,0,.28) 48%,transparent 82%)',
  ].filter(Boolean).join(',');
}

function empCoverLogo(slot:unknown,covers:Cover[]|undefined,ms:number) {
  // Switch at the midpoint of the same crossfade used by MediaImage.
  const active=covers?.reduce((chosen,c,i,list)=>{
    const delay=i===0?0:Math.min(250,(c.startMs-list[i-1].startMs)/4,
      list[i+1]?(list[i+1].startMs-c.startMs)/4:250);
    return ms>=c.startMs+delay?c:chosen;
  },undefined as Cover|undefined);
  return ((active??slot) as {_empLogo?:string}|undefined)?._empLogo;
}

const CopyBlock: React.FC<{
  copy: Copy;
  vertical: boolean;
  video: boolean;
  profile: "landscape-10" | "landscape-15" | "social-10" | "social-15";
  motionTime: number;
  safeArea?:SafeArea;
}> = ({ copy, vertical, video, profile, motionTime, safeArea }) => {
  const artist =
    vertical && copy.verticalArtist ? copy.verticalArtist : copy.artistName;
  const title =
    vertical && copy.verticalTitle ? copy.verticalTitle : copy.songTitle;
  const cjk=hasCjk(artist+title);
  const available=safeArea ? safeArea.width*(vertical?1080:1920) : vertical?820:1150;
  const {locale}=useCjkTypography();
  // JP Display has narrower glyphs than the regional Noto faces.
  const copyWidth=cjk && !vertical ? Math.min(available,locale==='ja-JP'?590:660) : available;
  const copyHeight=safeArea ? safeArea.height*(vertical?1920:1080)-110 : vertical?430:330;
  if(copyWidth<120||copyHeight<24)throw new Error('The copy safe area is too small for artist, title and pill');
  const lineHeight=cjk?1.12:1;
  const chinese=cjk && (locale==='zh-HK'||locale==='zh-TW');
  const layout=useCopyLayout(artist,title,'Mega',copyWidth,copyHeight-(cjk?16:0),vertical?(chinese?104:118):128,'emp',lineHeight);
  const artistGap=empArtistGap(locale,vertical,cjk,layout.size);
  const color = video ? copy.videoTextColor : copy.textColor;
  return (
    <div
      style={{
        position: "absolute",
        left: safeArea ? safeArea.x*(vertical?1080:1920) : vertical ? 120 : 130,
        top: safeArea ? safeArea.y*(vertical?1920:1080) : vertical ? 520 : 180,
        width: copyWidth,
        color,
      }}
    >
      <div
        style={video ? undefined : empCopyMotion(profile, "artist", motionTime)}
      >
        <Fit
          text={layout.artist}
          bold
          size={layout.size}
          width={copyWidth}
          height={layout.artistHeight}
          style={{ marginBottom: artistGap, lineHeight }}
        />
      </div>
      <div
        style={video ? undefined : empCopyMotion(profile, "title", motionTime)}
      >
        <Fit
          text={layout.title}
          size={layout.size}
          width={copyWidth}
          height={layout.titleHeight}
          style={{
            color: video ? color : copy.songTitleColor,
            marginTop: 0,
            lineHeight,
          }}
        />
      </div>
      <div
        style={{
          ...(video ? {} : empCopyMotion(profile, "pill", motionTime)),
          display: "inline-block",
          marginTop: vertical ? 20 : 24,
          border: "3px solid currentColor",
          borderRadius: 8,
          padding: vertical ? "6px 12px" : "7px 12px",
        }}
      >
        <FittedDoohText
          text={copy.pillCopy.replace(/\s+/g,' ')}
          prefix="Mega"
          family="MegaRoboto, var(--cjk-roboto, sans-serif)"
          baseSize={vertical ? 26 : 28}
          maxWidth={Math.min(copyWidth-30,vertical ? 730 : 1000)}
          maxHeight={36}
          style={{}}
        />
      </div>
    </div>
  );
};

export const ArtistEMP: React.FC<EmpInput> = (input) => {
  const f = useCurrentFrame(),
    { fps } = useVideoConfig();
  if (getRemotionEnvironment().isRendering) setImageDecodeDiagnosticFrame(f, fps);
  const copy = resolveEmp(input),
    variant = (input.outputVariant ?? "landscape-15") as Variant;
  const socialImage=variant.startsWith('social-') && input.featuredArtistImageSocial!==undefined;
  const imageSlot=(socialImage?input.featuredArtistImageSocial:input.featuredArtistImage) as {crop?:Crop}|undefined;
  const videoSlot=input[empVideoKey(input)] as {crop?:Crop}|undefined;
  const profile=variant.startsWith('social')?'social':'landscape';
  const imageCrop=readCrop((imageSlot as any)?.crops?.[profile]??imageSlot?.crop), videoCrop=readCrop((videoSlot as any)?.crops?.[profile]??videoSlot?.crop);
  const safeArea=readSafeArea((input.safeAreas as any)?.value?.[profile]);
  const covers=socialImage?undefined:(input.coverArt as {value?:Cover[]}|undefined)?.value;
  if(covers && (!Array.isArray(covers)||covers.length<1||covers.length>6||covers.some((c,i)=>!c||typeof c.uri!=='string'||!c.uri||!Number.isSafeInteger(c.startMs)||c.startMs<0||c.startMs>=15000||(i===0&&c.startMs!==0)||(i>0&&c.startMs<=covers[i-1].startMs))))throw new Error('Invalid EMP cover sequence');
  covers?.forEach(c=>readCrop(c.crop));
  const spec = outputs[variant];
  if (!spec) throw new Error("Unknown EMP output");
  const banner = spec.format === "png";
  if (banner) {
    const scale = spec.width / 300;
    return (
      <AbsoluteFill style={{ background: copy.bannerColor }}>
        <DoohFonts prefix="Mega" />
        <div
          style={{
            ...pos,
            width: 300,
            height: 60,
            transform: `scale(${scale})`,
            color: copy.bannerTextColor,
          }}
        >
          <Fit
            text={copy.artistName.replace(/\s+/g,' ')}
            bold
            size={26}
            width={270}
            height={27}
            style={{ position: "absolute", left: 15, top: 5 }}
          />
          <Fit
            text={copy.songTitle.replace(/\s+/g,' ')}
            size={20}
            width={270}
            height={22}
            style={{ position: "absolute", left: 15, top: 31 }}
          />
        </div>
      </AbsoluteFill>
    );
  }
  const coverLogo=empCoverLogo(imageSlot,covers,f*1000/fps);
  const scene = geometry[variant as keyof typeof geometry];
  const vertical = variant.startsWith("social"),
    short = variant.endsWith("-10");
  const time = f / fps;
  const timing = empTiming(copy.featuredVideo||copy.sourceAudio ? readEmpStart(input[short ? 'emp10InMs' : 'emp15InMs']) : 0, short);
  const audio = short ? copy.fullAudio10 : copy.fullAudio15;
  return (
    <AbsoluteFill
      style={{ background: copy.backgroundColor, overflow: "hidden" }}
    >
      <DoohFonts prefix="Mega" />
      <EmpAudio
        music={input._empPreparedAudio === '1' ? read(input,'_empMusic') : copy.sourceAudio ? src(copy.sourceAudio) : copy.featuredVideo ? src(copy.featuredVideo) : ''}
        fullMix={audio ? src(audio) : ""}
        liner={input._empPreparedAudio === '1' ? read(input,'_empLiner') : copy.artistLiner ? src(copy.artistLiner) : ""}
        short={short}
        musicStartFrame={input._empPreparedAudio === '1' ? 0 : timing.startFrame}
      />
      {[...scene.planes].reverse().map((plane, index) => {
        const { h, opacity } = empPlaneAt(plane, f, scene);
        if (opacity < 0.001) return null;
        const det =
          h[0] * (h[4] * h[8] - h[5] * h[7]) -
          h[1] * (h[3] * h[8] - h[5] * h[6]) +
          h[2] * (h[3] * h[7] - h[4] * h[6]);
        if (!h.every(Number.isFinite) || det <= 0) return null;
        const video = plane.kind === "video",
          bookend = plane.kind === "bookend";
        // Never switch tone on individual PMV frames.
        const tone = video && copy.featuredVideo ? undefined : coverLogo;
        const whiteLogo = tone ? tone==='white' : copy.colorMode==='dark';
        return (
          <div
            key={index}
            style={{
              ...pos,
              width: plane.width,
              height: plane.height,
              transform: matrix(h),
              opacity,
              overflow: "hidden",
              background: bookend ? copy.backgroundColor : undefined,
            }}
          >
            {bookend ? (
              <EmpBrand time={short ? 2 : Math.min(time, 2)} dark={lightForeground(copy.backgroundColor)} />
            ) : (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: vertical ? 0 : 420,
                  width: plane.width,
                  height: vertical ? 1920 : 1080,
                  overflow: "hidden",
                  borderRadius: 70,
                  background: copy.backgroundColor,
                }}
              >
                {video && copy.featuredVideo ? (
                  <Sequence from={timing.revealFrame} layout="none">
                    <MediaVideo showBottomScrim={readTheme(input).showBottomScrim} crop={videoCrop}
                      src={src(copy.featuredVideo)}
                      trimBefore={timing.videoTrimBefore}
                      muted
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                  </Sequence>
                ) : (
                  <MediaImage showBottomScrim={readTheme(input).showBottomScrim} crop={imageCrop} covers={covers}
                    src={src(copy.featuredArtistImage)}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    }}
                  />
                )}
                <AbsoluteFill
                  style={{
                    // Localized scrim travels with the media plane and remains beneath copy.
                    background: empMediaScrim(vertical, whiteLogo, video || copy.colorMode==='dark'),
                    pointerEvents:'none',
                  }}
                />
                <Logo
                  x={vertical ? 120 : 1290}
                  y={vertical ? 376 : 182}
                  width={vertical ? 380 : 430}
                  color={whiteLogo ? '#FFFFFF' : '#212121'}
                />
                <CopyBlock
                  copy={copy}
                  safeArea={safeArea}
                  vertical={vertical}
                  video={video}
                  profile={
                    variant as
                      | "landscape-10"
                      | "landscape-15"
                      | "social-10"
                      | "social-15"
                  }
                  motionTime={
                    time -
                    scene.planes.find((p) => p.kind === "photo")!.start -
                    10 / 3
                  }
                />
              </div>
            )}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
export const EmpCompositions = () => (
  <Composition
    id="emp-v1"
    component={withCjk(ArtistEMP)}
    defaultProps={empDefaults}
    width={1920}
    height={1080}
    fps={30000 / 1001}
    durationInFrames={450}
    calculateMetadata={async ({ props }) => {
      const copy = resolveEmp(props as EmpInput);
      const spec = outputs[(props.outputVariant ?? "landscape-15") as Variant];
      if (!spec) throw new Error("Unknown EMP output");
      if (spec.format !== 'png' && (copy.featuredVideo || copy.sourceAudio)) {
        const short = String(props.outputVariant).endsWith('-10');
        const timing = empTiming(readEmpStart(props[short ? 'emp10InMs' : 'emp15InMs']), short);
        if(copy.featuredVideo)await validateEmpSource(src(copy.featuredVideo), timing.requiredSeconds);
        if(copy.sourceAudio && !(short ? copy.fullAudio10 : copy.fullAudio15))await validateEmpSource(src(copy.sourceAudio), timing.requiredSeconds);
      }
      return {
        width: spec.width,
        height: spec.height,
        fps: spec.fps,
        durationInFrames: spec.durationInFrames,
      };
    }}
  />
);
