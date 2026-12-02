export type ColorMode = 'light' | 'dark';
export type ThemeProps = {colorMode?: ColorMode; backgroundColor?: string};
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
  templateTheme({colorMode,backgroundColor});return {colorMode,backgroundColor};
}
