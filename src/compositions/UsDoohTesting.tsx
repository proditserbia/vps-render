import {setImageDecodeDiagnosticFrame} from '../imageDecodeDiagnostics';
import {withCjk} from "../CjkTypography";
import {readCrop, type Cover} from "../MediaFrame";
import {readTheme} from '../templateTheme';
import { StreetSocial } from "./StreetSocial";
import { ArtistLAStatic } from "./ArtistLAStatic";
import React from "react";
import { AbsoluteFill, Composition, getRemotionEnvironment, useCurrentFrame, useVideoConfig } from "remotion";
import {
  ArtistSunsetLA,
  ArtistSunsetLAInSitu,
  artistLADefaults,
  type ArtistLAProps,
} from "./ArtistSunsetLA";
import {
  GodzillaFlat,
  GodzillaInSitu,
  GodzillaMaster,
  godzillaDefaults,
} from "./ArtistGodzilla";
import outputs from "../usDoohOutputs.json";

type Family = "la" | "ny";
type Input = Record<string, unknown>;
type Output = {
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  cropX?: number;
};

export function resolveDoohOutput(family: Family, props: Input): Output {
  const choices: Record<string, Output> = outputs[family];
  const key = props.outputVariant;
  if (typeof key !== "string" || !Object.prototype.hasOwnProperty.call(choices, key)) {
    throw new Error(
      `Unsupported ${family.toUpperCase()} output: ${String(key)}`,
    );
  }
  return choices[key];
}

/** Keep the reviewed animation's plain-string contract separate from app slots. */
export function resolveDoohProps(family: Family, props: Input): ArtistLAProps {
  const slot = (key: string, type: string, field: string): string => {
    const input = props[key];
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new Error(`Missing ${key}`);
    const value = input as Record<string, unknown>;
    if (
      value.type !== type ||
      typeof value[field] !== "string" ||
      !(value[field] as string).trim()
    )
      throw new Error(`Invalid ${key}`);
    if (field === "uri") {
      if (value.fit_mode && value.fit_mode !== "cover")
        throw new Error(`${key} currently supports cover only`);
      if (value.crop_anchor && value.crop_anchor !== "center")
        throw new Error(`${key} currently supports a centered crop only`);
      if (value.trim_start_seconds)
        throw new Error(
          "Prepare the video clip before uploading; trim offsets are not supported yet",
        );
    }
    return value[field] as string;
  };
  const color = props.songTitleColor === undefined ? undefined : slot("songTitleColor", "text", "value");
  if (color !== undefined && !/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Invalid song title color");
  const start = props.videoStartMs as {type?:string;value?:number} | undefined;
  if (start !== undefined && (!start || start.type !== "number" || !Number.isSafeInteger(start.value) || start.value! < 0))
    throw new Error("Invalid videoStartMs: use non-negative integer milliseconds");
  const covers = props.coverArt as {type?:string;value?:Cover[]} | undefined;
  if(covers!==undefined && (covers.type!=='images'||!Array.isArray(covers.value)||covers.value.length<1||covers.value.length>6))throw new Error('Use 1-6 cover images');
  const coverArt=covers?.value?.map((c,i)=>{
    if(typeof c.uri!=='string'||!c.uri||!Number.isSafeInteger(c.startMs)||c.startMs<0||c.startMs>=15000||(i===0&&c.startMs!==0)||(i>0&&c.startMs<=covers.value![i-1].startMs))throw new Error('Invalid cover timing');
    return {...c,crop:readCrop(c.crop)};
  });
  return {
    ...readTheme(props),
    imageCrop: readCrop((props.featuredArtistImage as {crop?:unknown})?.crop),
    videoCrop: readCrop((props.featuredVideo as {crop?:unknown})?.crop),
    coverArt,
    videoStartMs: start?.value ?? 0,
    songTitleColor: color,
    artistName: slot("artistName", "text", "value"),
    songTitle: slot("songTitle", "text", "value"),
    pillCopy: slot("pillCopy", "text", "value"),
    featuredArtistImage: slot("featuredArtistImage", "image", "uri"),
    featuredVideo: props.featuredVideo ? slot("featuredVideo", "video", "uri") : "",
    background:
      family === "la"
        ? artistLADefaults.background
        : godzillaDefaults.background,
  };
}

const Scene: React.FC<{ family: Family; input: Input }> = ({
  family,
  input,
}) => {
  const diagnosticFrame=useCurrentFrame(), diagnosticFps=useVideoConfig().fps;
  if(getRemotionEnvironment().isRendering)setImageDecodeDiagnosticFrame(diagnosticFrame,diagnosticFps);
  const output = resolveDoohOutput(family, input);
  const props = resolveDoohProps(family, input);
  if (input.outputVariant === "static") return <ArtistLAStatic {...props} />;
  if (input.outputVariant === "static-insitu")
    return (
      <ArtistSunsetLAInSitu {...props} staticWide>
        <ArtistLAStatic {...props} />
      </ArtistSunsetLAInSitu>
    );
  if (input.outputVariant === "social")
    return <StreetSocial family={family} props={props} />;
  if (family === "la")
    return input.outputVariant === "insitu" ? (
      <ArtistSunsetLAInSitu {...props} />
    ) : (
      <ArtistSunsetLA {...props} />
    );
  if (input.outputVariant === "insitu") return <GodzillaInSitu {...props} />;
  if (output.cropX !== undefined)
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <div
          style={{
            position: "absolute",
            left: -output.cropX,
            top: 0,
            width: 12552,
            height: 1666,
          }}
        >
          <GodzillaMaster {...props} />
        </div>
      </AbsoluteFill>
    );
  return <GodzillaFlat {...props} />;
};
const LA: React.FC<Input> = (props) => <Scene family="la" input={props} />;
const NY: React.FC<Input> = (props) => <Scene family="ny" input={props} />;
const defaults: Input = {
  outputVariant: "flat",
  artistName: { type: "text", value: "Artist Name" },
  songTitle: { type: "text", value: "SONG TITLE" },
  pillCopy: { type: "text", value: "New Single" },
  featuredArtistImage: {
    type: "image",
    uri: artistLADefaults.featuredArtistImage,
  },
};
export const UsDoohTestingCompositions = () => (
  <>
    {(["la", "ny"] as const).map((family) => (
      <Composition
        key={family}
        id={`us-dooh-${family}-test-v1`}
        component={withCjk(family === "la" ? LA : NY)}
        {...outputs[family].flat}
        defaultProps={defaults}
        calculateMetadata={({ props }) => {
          resolveDoohProps(family, props);
          const { width, height, fps, durationInFrames } = resolveDoohOutput(
            family,
            props,
          );
          return { width, height, fps, durationInFrames };
        }}
      />
    ))}
  </>
);
