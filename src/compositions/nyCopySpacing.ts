import {hasCjk} from '../cjkText';

/** Compact Latin leading without changing the fitted font, breaks or Left-Shift. */
export function nyCopySpacing<T extends {artist:string;title:string;artistHeight:number;titleHeight:number}>(copy:T) {
  // CJK glyphs occupy more of the em box: retain their existing safe leading.
  const lineHeight=hasCjk(copy.artist+copy.title)?1:0.9;
  // Hangul One has more built-in clearance than the Japanese and Han faces.
  // Only compact a Hangul-to-Hangul boundary, including manually broken copy.
  const hangul = /\p{Script=Hangul}/u;
  const hangulBoundary = hangul.test(copy.artist.split('\n').at(-1) ?? '') && hangul.test(copy.title.split('\n')[0]);
  return {...copy,lineHeight,hangulBoundary,artistHeight:copy.artistHeight*lineHeight,titleHeight:copy.titleHeight*lineHeight};
}
