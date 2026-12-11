import {hasCjk} from '../cjkText';

/** Compact Latin leading without changing the fitted font, breaks or Left-Shift. */
export function nyCopySpacing<T extends {artist:string;title:string;artistHeight:number;titleHeight:number}>(copy:T) {
  // CJK glyphs occupy more of the em box: retain their existing safe leading.
  const lineHeight=hasCjk(copy.artist+copy.title)?1:0.9;
  return {...copy,lineHeight,artistHeight:copy.artistHeight*lineHeight,titleHeight:copy.titleHeight*lineHeight};
}
