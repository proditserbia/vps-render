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
    .replace(/,\s*/g, ",\n")
    .split("\n")
    .flatMap((paragraph) => {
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
) {
  for (let size = base; size >= 12; size -= 1) {
    const a = wrapCopy(artist, width, (s) => measure(s, "artist", size));
    const t = wrapCopy(title, width, (s) => measure(s, "title", size));
    if (
      (a.length + t.length) * size <= maxHeight &&
      a.every((s) => measure(s, "artist", size) <= width) &&
      t.every((s) => measure(s, "title", size) <= width)
    )
      return {
        artist: a.join("\n"),
        title: t.join("\n"),
        size,
        artistHeight: a.length * size,
        titleHeight: t.length * size,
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
) {
  const [layout, setLayout] = useState({
    artist,
    title,
    size: base,
    artistHeight: base,
    titleHeight: base,
  });
  const [initial] = useState(() => delayRender("Measure combined copy block"));
  useEffect(() => {
    let active = true;
    const handle = delayRender("Fit combined copy");
    loadDoohFonts(prefix)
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
            base,
            (text, kind, size) => {
              ctx.font = `${size}px ${prefix}${kind === "artist" ? "Extra" : "Bold"}`;
              return ctx.measureText(text).width;
            },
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
  }, [artist, title, prefix, width, maxHeight, base, initial]);
  return layout;
}
