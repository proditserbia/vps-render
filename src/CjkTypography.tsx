import React,{createContext,useContext,useEffect,useState} from 'react';
import {cancelRender,continueRender,delayRender} from 'remotion';
import {doohStaticAsset} from './doohAssets';
import {resolveCopyLocale,type CopyLocale} from './cjkText';

// Regional OFL fallbacks cover characters absent from the supplied subsets.
export const cjkFiles={
  'ko-KR':'NotoSansKR-Variable.ttf','ja-JP':'NotoSansJP-Variable.ttf',
  'zh-HK':'NotoSansHK-Variable.ttf','zh-TW':'NotoSansTC-Variable.ttf',
};
export const approvedCjkFiles:Partial<Record<CopyLocale,string>>={
  'ko-KR':'YouTubeDisplayHangulOne-ExtraBold.ttf',
  'ja-JP':'YouTubeDisplayJPOneMini-ExtraBold.ttf',
};
const Context=createContext<CopyLocale>('en');
const pending=new Map<string,Promise<unknown>>();
export function loadCjkFonts(locale:CopyLocale){
  if(locale==='en'||locale==='auto')return Promise.resolve();
  if(!pending.has(locale))pending.set(locale,Promise.all(
    (['Extra','Bold','Roboto'] as const).map(async(kind)=>{
      const font=new FontFace(`CJK-${locale}-${kind}`,`url("${doohStaticAsset('assets/fonts/'+cjkFiles[locale])}")`,
        {weight:String(kind==='Extra'?800:kind==='Bold'?700:500)});
      await font.load();document.fonts.add(font);
      if(approvedCjkFiles[locale]){
        const approved=new FontFace('YT-CJK-'+locale+'-'+kind,
          'url("'+doohStaticAsset('assets/fonts/'+approvedCjkFiles[locale])+'")');
        await approved.load();document.fonts.add(approved);
      }
    })).catch(error=>{pending.delete(locale);throw error;}));
  return pending.get(locale)!;
}
export function resolveCjkFamily(family:string,locale:CopyLocale){
  return family.replace(/var\(--cjk-(extra|bold|roboto)(?:,\s*sans-serif)?\)/g,(_,kind:string)=>
    locale==='en'?'sans-serif':
      (approvedCjkFiles[locale] ? '"YT-CJK-'+locale+'-'+kind[0].toUpperCase()+kind.slice(1)+'", ' : '')+
      '"CJK-'+locale+'-'+kind[0].toUpperCase()+kind.slice(1)+'"');
}
export function useCjkTypography(){
  const locale=useContext(Context);
  return {locale,family:(base:string)=>resolveCjkFamily(base,locale)};
}
const cache=new WeakMap<object,React.ComponentType<any>>();
/** Wrap registration, not the media plane, so nested panels share one locale. */
export function withCjk<P extends object>(Component:React.ComponentType<P>):React.ComponentType<P>{
  if(cache.has(Component))return cache.get(Component)!;
  const Wrapped=(props:P)=>{
    const values=props as Record<string,unknown>;
    const text=['artistName','songTitle','pillCopy','verticalArtist','verticalTitle'].map(k=>{
      const v=values[k];return typeof v==='string'?v:(v as {value?:string}|undefined)?.value??'';
    }).join(' ');
    const locale=resolveCopyLocale(values.copyLocale,text);
    const [handle]=useState(()=>delayRender('Load deterministic CJK fonts'));
    useEffect(()=>{let active=true;const h=delayRender('Load CJK locale '+locale);
      loadCjkFonts(locale).then(()=>{if(active){continueRender(h);continueRender(handle);}}).catch(error=>{if(active)cancelRender(error);});
      return()=>{active=false;continueRender(h);continueRender(handle);};
    },[locale,handle]);
    const style={display:'contents',
      '--cjk-extra':resolveCjkFamily('var(--cjk-extra)',locale),
      '--cjk-bold':resolveCjkFamily('var(--cjk-bold)',locale),
      '--cjk-roboto':resolveCjkFamily('var(--cjk-roboto)',locale)} as React.CSSProperties;
    return <Context.Provider value={locale}>{locale==='en'?<Component {...props}/>:<div lang={locale} style={style}><Component {...props}/></div>}</Context.Provider>;
  };
  cache.set(Component,Wrapped);return Wrapped;
}
