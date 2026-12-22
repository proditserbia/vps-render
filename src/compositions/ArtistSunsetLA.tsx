import {withCjk} from "../CjkTypography";
import type {Crop,Cover} from "../MediaFrame";
import type {ThemeProps} from '../templateTheme';
import { doohStaticAsset } from "../doohAssets";
import React from "react";
import { ArtistSunsetLAScene } from "./ArtistSunsetLAScene";
import { AbsoluteFill, Composition, Img } from "remotion";

export type ArtistLAProps = ThemeProps & {
  artistName: string;
  songTitle: string;
  songTitleColor?: string;
  videoStartMs?: number;
  imageCrop?: Crop;
  videoCrop?: Crop;
  coverArt?: Cover[];
  pillCopy: string;
  featuredArtistImage: string;
  featuredVideo: string;
  background: string;
};
export const artistLADefaults: ArtistLAProps = {
  artistName: "Artist Name",
  songTitle: "SONG TITLE",
  pillCopy: "New Single",
  featuredArtistImage: "assets/la-sunset/artist.jpg",
  featuredVideo: "assets/la-sunset/video.mp4",
  background: doohStaticAsset("assets/la-sunset/background.jpg"),
};
export const ArtistSunsetLA = ArtistSunsetLAScene;
export const ArtistSunsetLAInSitu: React.FC<
  ArtistLAProps & { children?: React.ReactNode; staticWide?: boolean }
> = (props) => (
  <AbsoluteFill style={{ background: "#111", overflow:'hidden' }}>
    {/* The static plate is already 1800 x 1200. Keep its edges on whole
        pixels and apply the fractional AE transform only to the billboard. */}
    <Img
      src={doohStaticAsset(props.background)}
      style={props.staticWide
        ? {position: "absolute", inset: 0, width: "100%", height: "100%"}
        : {position: "absolute", width: 2557.44, height: 1704.96, left: -325.38, top: -219.68}}
    />
    <div style={{position:'absolute',width:1920,height:1080,transformOrigin:'0 0',transform:props.staticWide ? `matrix(${1800/2557.44},0,0,${1800/2557.44},${325.38*1800/2557.44},${219.68*1800/2557.44})` : undefined}}>
    {/* AE Corner Pin followed by layer anchor (1152,468), scale 20%, rotation 3 degrees, position (54,-192), and parent scale 111% at (960,544). */}
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 2304,
        height: 936,
        transformOrigin: "0 0",
        transform:
          "matrix3d(0.2999913508,0.0288439576,0,0.0000143020017,0.0009270464,0.3275971283,0,0.00000152914555,0,0,1,0,670.7182761,148.7275016,0,1)",
      }}
    >
      <div style={{ width: 2304, height: 936, position: "relative" }}>
        {props.children ?? <ArtistSunsetLA {...props} />}
      </div>
    </div>
    </div>
  </AbsoluteFill>
);
export const ArtistLACompositions = () => (
  <>
    <Composition
      id="artist-sunset-la-v1"
      component={withCjk(ArtistSunsetLA)}
      width={2304}
      height={936}
      fps={60}
      durationInFrames={900}
      defaultProps={artistLADefaults}
    />
    <Composition
      id="artist-sunset-la-insitu-v1"
      component={withCjk(ArtistSunsetLAInSitu)}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={450}
      defaultProps={artistLADefaults}
    />
  </>
);
