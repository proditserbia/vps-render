import {hasCjk, type CopyLocale} from '../cjkText';
import {resolveCjkFamily} from '../CjkTypography';

// Measure the actual boundary glyphs after useCopyLayout has loaded the fonts.
// This keeps a Latin descender or a tall Han character clear of the next line.
function inkDistance(artist:string,title:string,size:number,locale:CopyLocale) {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return size;
  ctx.font = size+'px '+resolveCjkFamily('LAExtra, var(--cjk-extra, sans-serif)',locale);
  const descent = ctx.measureText(artist).actualBoundingBoxDescent;
  ctx.font = size+'px '+resolveCjkFamily('LABold, var(--cjk-bold, sans-serif)',locale);
  const ascent = ctx.measureText(title).actualBoundingBoxAscent;
  return descent + ascent;
}

type Plan = {artist:string; title:string; artistHeight:number; titleHeight:number; size:number; leftShift:boolean};

// LA uses different leading on the JPG and the moving planes. Keep the fitted
// breaks, and reserve the left-shift pill row even with six lines of full-height glyphs.
export function laCopySpacing<T extends Plan>(plan:T, locale:CopyLocale, leading:number) {
  const chinese = locale==='zh-HK' || locale==='zh-TW';
  const japanese = locale==='ja-JP';
  const artistLines = plan.artist.split('\n');
  const titleLines = plan.title.split('\n');
  const artistLeading = (chinese || japanese) && artistLines.length>1 && hasCjk(plan.artist) ? 1.04 : leading;
  const titleLeading = (chinese || japanese) && titleLines.length>1 && hasCjk(plan.title) ? 1.08 : leading;
  const units = artistLines.length*artistLeading + titleLines.length*titleLeading;
  // Allow for the CTA's 49px entry travel above the progress line.
  // The six-line video plane scales to .78 rather than .9.
  const size = artistLeading===leading && titleLeading===leading ? plan.size :
    Math.min(plan.size, (plan.leftShift ? 746 : 640)/units);
  const lastArtist = artistLines[artistLines.length-1];
  const chineseBoundary = chinese && hasCjk(lastArtist+titleLines[0]);
  // The canvas bounds include the outer anti-aliased pixels. Subtract
  // half-leading when changing line height, retaining the original baseline
  // distance if the ink already takes up the entire available gap.
  const halfLeading = (artistLeading+titleLeading)/2;
  const gap = chineseBoundary
    ? Math.min(12, Math.max(0, inkDistance(lastArtist,titleLines[0],size,locale) + 2 - leading*size)) + (leading-halfLeading)*size
    : 12;
  const artistHeight = artistLines.length*size*artistLeading;
  const titleHeight = titleLines.length*size*titleLeading;
  return {...plan, size, artistLeading, titleLeading, artistHeight, titleHeight, gap};
}
