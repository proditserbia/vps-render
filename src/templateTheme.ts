export type ColorMode = 'light' | 'dark';
export type ThemeProps = {colorMode?: ColorMode; backgroundColor?: string; showBottomScrim?: boolean};
export function templateTheme({colorMode='light',backgroundColor}:ThemeProps = {}) {
  if(colorMode!=='light' && colorMode!=='dark')throw new Error('colorMode must be light or dark');
  if(backgroundColor!==undefined && !/^#[0-9a-f]{6}$/i.test(backgroundColor))throw new Error('Invalid backgroundColor');
  return {mode:colorMode,dark:colorMode==='dark',background:backgroundColor??(colorMode==='dark'?'#212121':'#FFFFFF'),foreground:colorMode==='dark'?'#FFFFFF':'#212121'};
}
/** App slots and the direct render API accept the same explicit palette contract. */
export function readTheme(input:Record<string,unknown>):ThemeProps {
  const read=(key:string)=>{
    const v=input[key];if(v===undefined)return undefined;
    if(typeof v==='string')return v;
    if(v && typeof v==='object' && !Array.isArray(v) && (v as any).type==='text' && typeof (v as any).value==='string')return (v as any).value as string;
    throw new Error(`Invalid ${key}`);
  };
  const colorMode=(read('colorMode')??'light') as ColorMode,backgroundColor=read('backgroundColor');
  const v=input.showBottomScrim;
  const showBottomScrim=v===undefined?false:typeof v==='boolean'?v:(v && typeof v==='object' && (v as any).type==='boolean'?(v as any).value:undefined);
  if(typeof showBottomScrim!=='boolean')throw new Error('Invalid showBottomScrim');
  templateTheme({colorMode,backgroundColor});return {colorMode,backgroundColor,showBottomScrim};
}

/** WCAG relative luminance contrast choice, independent of media-copy mode. */
export function lightForeground(background:string):boolean {
 const rgb=[1,3,5].map(i=>parseInt(background.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 const l=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
 return 1.05/(l+.05)>(l+.05)/.05;
}
