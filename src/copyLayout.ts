import {hasCjk,wrapCjkParagraph} from "./cjkText";
import {useCjkTypography,loadCjkFonts} from "./CjkTypography";
import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import { loadDoohFonts } from "./doohAssets";

/** Preserve explicit breaks; otherwise wrap at words, measuring the actual font. */
export function wrapCopy(
  text: string,
  width: number,
  measure: (s: string) => number,
): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((line)=>line.trim())
    .flatMap((paragraph) => {
      if(hasCjk(paragraph))return wrapCjkParagraph(paragraph,width,measure);
      const words = paragraph.trim().split(/\s+/);
      const lines: string[] = [];
      let line = "";
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && measure(candidate) > width) {
          lines.push(line);
          line = word;
        } else line = candidate;
      }
      lines.push(line);
      return lines;
    });
}
export function measureCopy(
  artist: string,
  title: string,
  width: number,
  maxHeight: number,
  base: number,
  measure: (s: string, kind: "artist" | "title", size: number) => number,
  placement: 'dooh' | 'emp' = 'dooh',
  lineHeight = 1,
) {
  const explicit=(s:string)=>s.split(/\r?\n/).filter(l=>l.trim()).length;
  if(!artist.trim()||!title.trim())throw new Error('Artist name and release title are required');
  if(explicit(artist)+explicit(title)>6)throw new Error('Artist name + release title must use at most 6 lines');
  for (let size = base; size >= 12; size -= 1) {
    const a = wrapCopy(artist, width, (s) => measure(s, "artist", size));
    const t = wrapCopy(title, width, (s) => measure(s, "title", size));
    const lineCount=a.length+t.length;
    if(lineCount>6)continue;
    // Choose a readable plan within the height budget before freezing breaks.
    const schedule=placement==='dooh' ? (lineCount===6?.75:1-(lineCount-2)*5/170) : 1;
    const widest=Math.max(...a.map(s=>measure(s,'artist',size)),...t.map(s=>measure(s,'title',size)),1);
    const fittedSize=Math.min(size,base*schedule,maxHeight/(lineCount*lineHeight),size*width/widest);
    if(fittedSize+0.001<Math.min(size,base*schedule))continue;
    if(fittedSize>=12)
      return {
        artist: a.join("\n"),
        title: t.join("\n"),
        size:fittedSize,
        artistHeight: a.length * fittedSize * lineHeight,
        titleHeight: t.length * fittedSize * lineHeight,
        lineCount,
        leftShift:placement==='dooh' && lineCount===6,
      };
  }
  throw new Error("Copy cannot fit safely in this layout; shorten the text");
}
export function useCopyLayout(
  artist: string,
  title: string,
  prefix: "LA" | "Godz" | "Mega",
  width: number,
  maxHeight: number,
  base: number,
  placement: 'dooh' | 'emp' = 'dooh',
  lineHeight = 1,
) {
  const {locale,family}=useCjkTypography();
  const chinese=(locale==='zh-HK'||locale==='zh-TW')&&hasCjk(artist+title);
  const measuredBase=placement==='dooh'&&chinese ? Math.floor(base*.88) : base;
  const [layout, setLayout] = useState({
    artist,
    title,
    size: base,
    artistHeight: base,
    titleHeight: base,
    lineCount:2,
    leftShift:false,
  });
  const [initial] = useState(() => delayRender("Measure combined copy block"));
  useEffect(() => {
    let active = true;
    const handle = delayRender("Fit combined copy");
    Promise.all([loadDoohFonts(prefix),loadCjkFonts(locale)])
      .then(() => {
        if (!active) return;
        const ctx = document.createElement("canvas").getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable");
        setLayout(
          measureCopy(
            artist,
            title,
            width,
            maxHeight,
            measuredBase,
            (text, kind, size) => {
              ctx.font = `${size}px ${family(`${prefix}${kind === "artist" ? "Extra" : "Bold"}, var(--cjk-${kind === "artist" ? "extra" : "bold"}, sans-serif)`)}`;
              return ctx.measureText(text).width;
            },
            placement,
            lineHeight,
          ),
        );
        continueRender(handle);
        continueRender(initial);
      })
      .catch(cancelRender);
    return () => {
      active = false;
      continueRender(handle);
      continueRender(initial);
    };
  }, [artist, title, prefix, width, maxHeight, measuredBase, placement, initial, locale, lineHeight]);
  return layout;
}
