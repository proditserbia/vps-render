/// <reference lib="es2022.intl" />
export const copyLocales = ['auto','en','ko-KR','ja-JP','zh-HK','zh-TW'] as const;
export type CopyLocale = typeof copyLocales[number];
export const hasCjk = (text:string) => /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
export function resolveCopyLocale(value:unknown, text:string):CopyLocale {
  const slot = value && typeof value==='object' ? (value as {value?:unknown}).value : value;
  if(slot!==undefined && !copyLocales.includes(slot as CopyLocale))throw new Error('Unsupported copyLocale');
  if(slot && slot!=='auto' && slot!=='en')return slot as CopyLocale;
  if(!hasCjk(text))return 'en';
  if(/[\p{Script=Hangul}]/u.test(text))return 'ko-KR';
  if(/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text))return 'ja-JP';
  return 'zh-TW'; // Han alone cannot identify a region: callers should select it.
}
const opening=/^[（［｛〈《「『【〔〖〘〚“‘(\[{]$/u;
const closing=/^[、。，．！？：；）］｝〉》」』】〕〗〙〛”’!?,.:;\)\]}ー々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]$/u;
const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'});
/** Break between CJK graphemes, keep Latin words and punctuation clusters intact.
 * Never separate a combining mark, Hangul jamo cluster or surrogate pair. */
export function cjkUnits(text:string):string[] {
  const graphemes=Array.from(segmenter.segment(text.normalize('NFC')),s=>s.segment);
  const units:string[]=[];
  for(const g of graphemes){
    const last=units[units.length-1];
    if(last && (closing.test(g)||opening.test(Array.from(last).slice(-1)[0]??'') ||
      (!hasCjk(g)&&!hasCjk(last)&&!opening.test(g)&&!/^\s$/u.test(g)&&!/^\s$/u.test(last))))units[units.length-1]+=g;
    else units.push(g);
  }
  return units;
}
export function wrapCjkParagraph(text:string,width:number,measure:(s:string)=>number):string[]{
  // Korean normally breaks at spaces (keep-all), unlike Japanese/Chinese.
  // Let the existing fit loop reduce long Korean words rather than chopping
  // every syllable and producing an unnecessary six-line layout.
  if(/[\p{Script=Hangul}]/u.test(text)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)&&/\s/u.test(text.trim())){
    const lines:string[]=[];let line='';
    for(const word of text.trim().split(/\s+/u)){
      const candidate=line?line+' '+word:word;
      if(line&&measure(candidate)>width){lines.push(line);line=word;}else line=candidate;
    }
    if(line)lines.push(line);return lines;
  }
  const units=cjkUnits(text.trim());
  const wrapAt=(limit:number)=>{
    const lines:string[]=[];let line='';
    for(const unit of units){
      const candidate=line+unit;
      if(line.trim() && measure(candidate.trimEnd())>limit){lines.push(line.trim());line=unit.trimStart();}
      else line=candidate;
    }
    if(line.trim())lines.push(line.trim());return lines;
  };
  let lines=wrapAt(width);
  // Balance two-line Han titles (including 6+4 or 7+3), without adding lines or changing
  // explicit paragraph boundaries. Punctuation clusters remain indivisible.
  if(lines.length>1 && ((lines.length===2 && /[\p{Script=Han}]/u.test(text)) || measure(lines[lines.length-1])<measure(lines[0])*.45)){
    const score=(values:string[])=>{const widths=values.map(measure);return Math.max(...widths)-Math.min(...widths);};
    let best=score(lines);const count=lines.length;
    for(let factor=.95;factor>=.55;factor-=.05){
      const candidate=wrapAt(width*factor);
      if(candidate.length!==count)continue;
      const difference=score(candidate);
      if(difference<best){lines=candidate;best=difference;}
    }
  }
  return lines;
}
