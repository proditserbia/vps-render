import {settledCopyMotion} from './copyMotion';
import {MediaImage} from "../MediaFrame";
import {framedMediaProjection, relativeMediaProjection} from '../mediaProjection';
import {useCjkTypography} from '../CjkTypography';
import {laCopySpacing} from './laCopySpacing';
import {useCopyLayout} from "../copyLayout";
import {templateTheme} from '../templateTheme';
import {DoohVideo} from "../DoohVideo";
import { FittedDoohText } from "../FittedDoohText";
import { doohStaticAsset, DoohFonts } from "../doohAssets";
import React from "react";
import {
  AbsoluteFill,
  Img,
  Sequence,
  Freeze,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
} from "remotion";
import type { ArtistLAProps } from "./ArtistSunsetLA";
import measured from "./la-motion-measured.json";
import logoRefined from "./la-logo-refined.json";
import videoPlaneMeasured from "./la-video-plane-measured.json";
import videoMasks from "./la-video-mask-measured.json";
import playbarMeasured from "./la-playbar-measured.json";
import whiteNameFitted from "./la-white-name-fitted.json";
import photoRefined from "./la-photo-refined.json";
import buttonsRefined from "./la-buttons-refined.json";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const asset = (path: string) =>
  /^(https?:|data:|blob:)/.test(path) ? path : staticFile(path);
type Track = number[][];
const sample = (track: Track, frame: number) =>
  track[0].slice(1).map((_, i) =>
    interpolate(
      frame,
      track.map((row) => row[0]),
      track.map((row) => row[i + 1]),
      clamp,
    ),
  );
// A homography retains the perspective of an AE plane, including its moving vanishing point.
// Preserve its sign: entrance tracks keep visible glyphs at positive homogeneous w.
// Normalizing a negative h[8] to +1 would reveal the back of the text plane.
const matrix = (h: number[]) =>
  `matrix3d(${[h[0], h[3], 0, h[6], h[1], h[4], 0, h[7], 0, 0, 1, 0, h[2], h[5], 0, h[8]].join(",")})`;
const quadHomography = (p: number[], width: number, height: number) => {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = p;
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2,
    dy2 = y3 - y2,
    dy3 = y0 - y1 + y2 - y3;
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = (dx1 * dy3 - dx3 * dy1) / determinant;
  return [
    (x1 - x0 + g * x1) / width,
    (x3 - x0 + h * x3) / height,
    x0,
    (y1 - y0 + g * y1) / width,
    (y3 - y0 + h * y3) / height,
    y0,
    g / width,
    h / height,
    1,
  ];
};
const plane: React.CSSProperties = {
  position: "absolute",
  left: 0,
  top: 0,
  width: 2304,
  height: 936,
  transformOrigin: "0 0",
};
const normalizeName = (row: number[]) => {
  const h = row.slice(1);
  const front = h[6] * 530 + h[7] * 125 + h[8];
  return [row[0], ...h.map((value) => value / front)];
};
const firstName = whiteNameFitted[0].slice(1);
const firstVisibleName = [
  317,
  1.3 * firstName[0] - 198 * firstName[6],
  1.3 * firstName[1] - 198 * firstName[7],
  1.3 * firstName[2] - 198 * firstName[8],
  1.15 * firstName[3] - 53 * firstName[6],
  1.15 * firstName[4] - 53 * firstName[7],
  1.15 * firstName[5] - 53 * firstName[8],
  firstName[6],
  firstName[7],
  firstName[8],
];
const videoArtistEntry: Track = [firstVisibleName, ...whiteNameFitted].map(
  normalizeName,
);
// Interpolate projective coefficients, not projected corners crossing a vanishing point.
const photoMotion: Track = photoRefined.map((row) => [
  row[0],
  ...quadHomography(row.slice(1), 1615, 975),
]);

// The tracked plane includes hidden overscan on its left and top edges.
const settledPhoto = sample(photoMotion, 120);
const UI: React.FC<{ frame: number; photo?: boolean; leftShift?:boolean }> = ({ frame, photo, leftShift }) => {
  const progress = photo
    ? 56 + (frame / 60) * 1.1
    : 47.6 + (frame / 60 - 5.8) * 1.6;
  return (
    <div
      style={{
        position: "absolute",
        left: photo ? 310+(leftShift?280:0) : 55,
        right: photo ? 100 : 95,
        bottom: photo ? 85 : 115,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: photo ? "flex-start" : "flex-end",
          gap: 20,
          marginBottom: 22,
        }}
      >
        <Img
          src={doohStaticAsset("assets/la-sunset/like.png")}
          style={{ height: photo ? 66 : 98 }}
        />
        <Img
          src={doohStaticAsset("assets/la-sunset/subscribe.png")}
          style={{ height: photo ? 66 : 98 }}
        />
      </div>
      <div
        style={{
          height: 14,
          background: "#ffffff33",
          position: "relative",
          opacity: photo ? 1 : 0,
        }}
      >
        <div
          style={{
            height: 14,
            width: `${progress}%`,
            background: "linear-gradient(90deg, #ff0033 0%, #ff2a9b 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: `${progress}%`,
            top: -10,
            width: 34,
            height: 34,
            marginLeft: -17,
            borderRadius: "50%",
            background: "#ff0033",
          }}
        />
      </div>
    </div>
  );
};

const TextPlane: React.FC<{
  track: Track;
  frame: number;
  start: number;
  settle?: boolean;
  translation?: [number, number];
  children: React.ReactNode;
}> = ({ track, frame, start, settle = false, translation, children }) => {
  if (frame < start || (!translation && track.length === 0)) return null;
  const transform = translation
    ? `translate(${translation[0]}px, ${translation[1]}px)`
    : matrix(settledCopyMotion(track,frame,settle));
  return <div style={{ ...plane, transform }}>{children}</div>;
};

const Copy: React.FC<{
  props: ArtistLAProps;
  frame: number;
  video?: boolean;
  fitted: ReturnType<typeof useCopyLayout>;
}> = ({ props, frame, fitted, video = false }) => {
  // Share one measured line plan across the photo and video stages.
  const theme=templateTheme(props);
  const layout = laCopySpacing(fitted,useCjkTypography().locale,.9);
  const left = video ? 85 : 1407-(fitted.leftShift?230:0);
  const top = video ? 40 : 23;
  const scale = video ? (fitted.leftShift ? 0.78 : 0.9) : 1;
  const artistTrack = video ? videoArtistEntry : measured.artist;
  const titleTrack = video ? measured.videoTitle : frame>=194 ? measured.artist : measured.title;
  // Exit the photo copy as one surface: independent tracks cross multiline text.
  const pillTrack = frame>=194 ? measured.artist : measured.pill;
  // Manual LA master, relative to the fitted pill's resting position.
  // Keep the two-frame lift unfiltered so the 30 fps preview samples it too.
  const pillFrames = [346,347,348,350,354,358,362,366,370];
  const pillX = interpolate(frame,pillFrames,[11,10,9,7,4,3,1,0,0],clamp);
  const pillY = interpolate(frame,pillFrames,[49,12,-4,-3,-2,-1,0,0,0],clamp);
  const style: React.CSSProperties = {
    position: "absolute",
    left,
    whiteSpace: "pre-line",
    lineHeight: 1,
    transformOrigin: "top left",
    transform: `scale(${scale})`,
    color: video ? "white" : theme.foreground,
  };
  return (
    <>
      <TextPlane
        track={artistTrack}
        frame={frame}
        start={video ? 317 : 24}
        settle={video}
      >
        <FittedDoohText
          text={layout.artist}
          prefix="LA"
          family="LAExtra, var(--cjk-extra, sans-serif)"
          baseSize={layout.size}
          maxWidth={850}
          maxHeight={fitted.artistHeight}
          style={{ ...style, top, lineHeight:layout.artistLeading }}
        />
      </TextPlane>
      <TextPlane
        track={titleTrack}
        frame={frame}
        start={video ? 339 : 41}
        settle={video}
      >
        <FittedDoohText
          text={layout.title}
          prefix="LA"
          family="LABold, var(--cjk-bold, sans-serif)"
          baseSize={layout.size}
          maxWidth={850}
          maxHeight={fitted.titleHeight}
          style={{
            ...style,
            lineHeight:layout.titleLeading,
            top: top + (layout.artistHeight + layout.gap) * scale,
            fontFamily: "LABold, var(--cjk-bold, sans-serif)",
            fontSize: 160,
            color: video ? "white" : (props.songTitleColor ?? "#142467"),
            opacity: interpolate(
              frame,
              video ? [338, 342] : [40, 44],
              [0, 1],
              clamp,
            ),
          }}
        />
      </TextPlane>
      <TextPlane track={pillTrack} frame={frame} start={video ? 346 : 48} translation={video ? [pillX,pillY] : undefined}>
        <FittedDoohText
          text={props.pillCopy.replace(/\s+/g,' ')}
          prefix="LA"
          family="LARoboto, var(--cjk-roboto, sans-serif)"
          baseSize={40}
          maxWidth={fitted.leftShift?450:780}
          maxHeight={40}
          style={{
            ...style,
            left,
            top: fitted.leftShift && !video ? 800 : top + (layout.artistHeight + layout.titleHeight + layout.gap + 42) * scale,
            display: "inline-block",
            fontFamily: "LARoboto, var(--cjk-roboto, sans-serif)",
            fontSize: 46,
            border: "5px solid currentColor",
            padding: "14px 24px",
            opacity: video ? 1 : interpolate(frame,[48,50],[0,1],clamp),
            borderRadius: 18,
          }}
        />
      </TextPlane>
    </>
  );
};

// AE animates the footage, frame matte and player graphics separately.
// Keep these as independent vector tracks rather than stretching the whole player.
export const ArtistSunsetLAScene: React.FC<ArtistLAProps> = (props) => {
  const fitted=useCopyLayout(props.artistName,props.songTitle,'LA',850,780,170);
  const theme=templateTheme(props);
  const { fps } = useVideoConfig();
  // The delivered AE sequence has distinct 60 FPS poses, including odd frames.
  // In-situ at 30 FPS samples the same timeline at every second master frame.
  const frame = (useCurrentFrame() * 60) / fps;
  // The measured footage track includes the original demo video's crop.
  // Frame new media in the settled visible player, then apply only its AE motion.
  const photoPose = sample(photoMotion, frame);
  const coverPose = relativeMediaProjection(photoPose, settledPhoto);
  const footageCrop = props.featuredVideo ? props.videoCrop : props.coverArt?.filter(c=>c.startMs<=frame*1000/60).pop()?.crop ?? props.imageCrop;
  // R2: hold until the measured artist/title exit begins at master frame 198.
  // Use the master timeline so 30 fps InSitu and 60 fps exports stay aligned.
  const logoExit = interpolate(frame, [198, 250], [0, 1], clamp);
  const logoExitX =
    -18 * Math.sin(2 * Math.PI * logoExit) * Math.sin(Math.PI * logoExit);
  const logoExitY = 160 * logoExit * logoExit;
  const progressGradientId = React.useId().replace(/:/g, "");
  const maskPoints = (videoMasks as Record<string, number[][]>)[
    Math.min(frame, 350)
  ];
  const footageMotion = framedMediaProjection(sample(videoPlaneMeasured, frame), sample(videoPlaneMeasured, 350),1280,720,2235,894,footageCrop,maskPoints);
  const videoClip = maskPoints
    ? `polygon(${maskPoints.map(([x, y]) => `${x}px ${y}px`).join(",")})`
    : "polygon(0 0,0 0,0 0)";
  const [barX, barY, dotX, dotY] = sample(playbarMeasured, frame);
  const finalLogoH = sample(logoRefined, frame);
  const filled = interpolate(
    frame,
    [268, 276, 286, 300, 350, 898],
    [0.83, 0.78, 0.65, 0.46, 0.48, 0.56],
    clamp,
  );
  return (
    <AbsoluteFill data-copy-lines={fitted.lineCount} data-placement={fitted.leftShift?'left-shift':'default'} style={{ background: theme.background, overflow: "hidden" }}>
      <DoohFonts prefix="LA" />
      {frame < 304 && (
        <>
          <div style={{...plane,transform:`translateX(${fitted.leftShift?-230:0}px)`}}><div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: 1360,
              height: 894,
              borderBottomRightRadius: 80,
              overflow: "hidden",
              transformOrigin: "0 0",
              transform: matrix(coverPose),
            }}
          >
            <MediaImage showBottomScrim={props.showBottomScrim}
              crop={props.imageCrop} covers={props.coverArt} src={props.featuredArtistImage}
              style={{
                position: "absolute",
                width: 1360,
                height: 894,
                left: 0,
                top: 0,
                objectFit: "cover",
              }}
            />
          </div>
          <div style={{...plane,width:1615,height:975,transform:matrix(photoPose),overflow:'hidden',borderRadius:52}}>
            <UI frame={frame} photo leftShift={fitted.leftShift} />
          </div></div>
          {frame < 264 && <Copy props={props} frame={frame} fitted={fitted} />}
          {frame < 250 && (
            <Img
              src={doohStaticAsset(`assets/la-sunset/logo-${theme.dark?'white':'black'}.png`)}
              style={{
                position: "absolute",
                left: 1770,
                top: 770,
                width: 550,
                transform: `translate(${logoExitX}px, ${logoExitY}px)`,
              }}
            />
          )}
        </>
      )}
      {/* The plane enters at 4.15 s; source playback starts at master frame 267.
          Hold its first frame during the early turn, as in the manual LA final. */}
      <Sequence from={Math.round((249 / 60) * fps)}>
        <div style={{ ...plane, clipPath: videoClip, background: "#111" }}>
          <Freeze active={Boolean(props.featuredVideo)} frame={Math.max(0, Math.floor((frame-267)*fps/60))}>
          <DoohVideo showBottomScrim={props.showBottomScrim} crop={props.featuredVideo ? props.videoCrop : props.imageCrop} fallbackImage={props.featuredArtistImage} covers={props.coverArt} clockOffsetFrames={Math.round((249/60)*fps)}
            videoStartMs={props.videoStartMs}
            src={props.featuredVideo ? asset(props.featuredVideo) : ""}
            muted
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: 1280,
              height: 720,
              objectFit: "cover",
              transformOrigin: "0 0",
              transform: matrix(footageMotion),
              filter: "brightness(.70)",
            }}
          />
          </Freeze>
          <div
            style={{
              ...plane,
              transform: matrix(sample(buttonsRefined, frame)),
            }}
          >
            <div
              style={{
                position: "absolute",
                left: -40,
                top: -80,
                width: 2280,
                height: 990,
                borderRadius: 65,
                overflow: "hidden",
              }}
            >
              <UI frame={frame} />
            </div>
          </div>
          <div style={{ ...plane, transform: matrix(finalLogoH) }}>
            <Img
              src={doohStaticAsset("assets/la-sunset/logo-white.png")}
              style={{ position: "absolute", left: 1552, top: 3, width: 690 }}
            />
          </div>
          {frame >= playbarMeasured[0][0] && (
            <svg
              width={2304}
              height={936}
              style={{ position: "absolute", left: 0, top: 0 }}
            >
              <defs>
                <linearGradient
                  id={progressGradientId}
                  gradientUnits="userSpaceOnUse"
                  x1={barX}
                  y1={barY}
                  x2={dotX}
                  y2={dotY}
                >
                  <stop offset="0%" stopColor="#ff0033" />
                  <stop offset="100%" stopColor="#ff2a9b" />
                </linearGradient>
              </defs>
              <line
                x1={barX}
                y1={barY}
                x2={barX + (dotX - barX) / filled}
                y2={barY + (dotY - barY) / filled}
                stroke="#ffffff33"
                strokeWidth={14}
              />
              <line
                x1={barX}
                y1={barY}
                x2={dotX}
                y2={dotY}
                stroke={`url(#${progressGradientId})`}
                strokeWidth={14}
              />
              <circle cx={dotX} cy={dotY} r={20} fill="#ff0033" />
            </svg>
          )}
        </div>
      </Sequence>
      <Copy props={props} frame={frame} fitted={fitted} video />
    </AbsoluteFill>
  );
};
