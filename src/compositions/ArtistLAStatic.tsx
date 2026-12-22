import {MediaImage} from "../MediaFrame";
import {FittedDoohText} from "../FittedDoohText";
import {useCjkTypography} from '../CjkTypography';
import {laCopySpacing} from './laCopySpacing';
import {useCopyLayout} from "../copyLayout";
import {templateTheme} from '../templateTheme';
import {DoohFonts} from "../doohAssets";
import { doohStaticAsset } from "../doohAssets";
import React from "react";
import {
  AbsoluteFill,
  Img,
} from "remotion";
import type { ArtistLAProps } from "./ArtistSunsetLA";

export const laDefaultTitleColor = "#466173";

// Shared static artwork and opening motion coordinates in the 1360 x 894 viewport.
export const LAOpeningControls: React.FC<{
  shift: number;
  frame?: number;
  overscan?: number;
}> = ({shift, frame, overscan = 0}) => {
  // Align with the still at 2s and retain the original 1.1% per second travel.
  const head = 680 + ((frame ?? 120) - 120) / 60 * 1205 * 0.011;
  return (
    <>
      <Img
        src={doohStaticAsset("assets/la-sunset/like.png")}
        style={{
          position: "absolute",
          left: 45+shift,
          top: 732,
          width: 172,
          height: 76,
        }}
      />
      <Img
        src={doohStaticAsset("assets/la-sunset/subscribe.png")}
        style={{
          position: "absolute",
          left: 245+shift,
          top: 732,
          width: 207,
          height: 76,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -overscan,
          top: 846,
          width: 1288 + overscan,
          height: 8,
          background: "#999",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -overscan,
          top: 846,
          width: head + overscan,
          height: 8,
          // Static reserves pink for the last fifth. Motion reveals a longer
          // ramp as the photo rotates and exposes its hidden left edge.
          background: frame === undefined
            ? "linear-gradient(90deg, #ff0033 80%, #ff2691 100%)"
            : `linear-gradient(90deg, #ff0033 ${overscan - 380}px, #ff0d53 ${overscan}px, #ff1c76 ${overscan + head * .42}px, #ff2691 ${overscan + head * .85}px)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: head - 22,
          top: 828,
          width: 44,
          height: 44,
          borderRadius: "50%",
          background: "#ff0033",
        }}
      />
    </>
  );
};

/** Dedicated still layout measured from the supplied LA delivery JPG.
 * The reviewed motion's frame 25 is mid-entry and must not be mislabeled a settled still.
 */
export const ArtistLAStatic: React.FC<ArtistLAProps> = (props) => {
  const fitted = useCopyLayout(props.artistName, props.songTitle, "LA", 780, 780, 170);
  const theme=templateTheme(props), shift=fitted.leftShift?230:0;
  const layout = laCopySpacing(fitted,useCjkTypography().locale,.92);
  const sizes = {artist:layout.size, song:layout.size, pill:50};
  const songTop=20+layout.artistHeight+layout.gap;
  const pillTop=fitted.leftShift?800:songTop+layout.titleHeight+48;
  return (
    <AbsoluteFill data-copy-lines={fitted.lineCount} data-placement={fitted.leftShift?'left-shift':'default'} style={{ background: theme.background, color: theme.foreground }}>
      <DoohFonts prefix="LA" />
      <div style={{position:'absolute',inset:0,transform:`translateX(${-shift}px)`}}>
      <MediaImage showBottomScrim={props.showBottomScrim}
        crop={props.imageCrop} covers={props.coverArt} src={props.featuredArtistImage}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 1360,
          height: 894,
          objectFit: "cover",
          borderBottomRightRadius: 80,
        }}
      />
      <LAOpeningControls shift={shift} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 1398-shift,
          top: 20,
          width: 860,
          fontFamily: "LAExtra, var(--cjk-extra, sans-serif)",
          fontSize: sizes.artist,
          lineHeight: layout.artistLeading,
          transform: 'scaleX(1.1)', transformOrigin:'top left',
          whiteSpace: "pre",
        }}
      >
        {layout.artist}
      </div>
      <div
        style={{
          position: "absolute",
          left: 1398-shift,
          top: songTop,
          width: 860,
          fontFamily: "LABold, var(--cjk-bold, sans-serif)",
          fontSize: sizes.song,
          lineHeight: layout.titleLeading,
          transform: 'scaleX(1.1)', transformOrigin:'top left',
          whiteSpace: "pre",
          color: props.songTitleColor ?? laDefaultTitleColor,
        }}
      >
        {layout.title}
      </div>
      <div
        style={{
          position: "absolute",
          left: 1398-shift,
          top: pillTop,
          maxWidth: fitted.leftShift?500:860,
          border: "5px solid currentColor",
          borderRadius: 18,
          padding: "9px 24px",
          fontFamily: "LARoboto, var(--cjk-roboto, sans-serif)",
          fontSize: sizes.pill,
          lineHeight: 1.2,
          whiteSpace: "pre",
        }}
      >
        <FittedDoohText text={props.pillCopy.replace(/\s+/g,' ')} prefix="LA" family="LARoboto, var(--cjk-roboto, sans-serif)" baseSize={50} maxWidth={fitted.leftShift?450:780} maxHeight={60} style={{padding:'5px 0'}} />
      </div>
      <Img
        src={doohStaticAsset(`assets/la-sunset/logo-${theme.dark?'white':'black'}.png`)}
        style={{ position: "absolute", left: 1784, top: 762, width: 550 }}
      />
    </AbsoluteFill>
  );
};
