/** Banner text may be selected by the client; omission uses the R3 luminance threshold. */
export function empPalette(songTitleColor='#ff8732', bannerTextColor?:string) {
  if (!/^#[0-9a-f]{6}$/i.test(songTitleColor)) throw new Error('Invalid songTitleColor');
  if (bannerTextColor !== undefined && !/^#[0-9a-f]{6}$/i.test(bannerTextColor)) throw new Error('Invalid bannerTextColor');
  const channels=[1,3,5].map(start=>parseInt(songTitleColor.slice(start,start+2),16)/255)
    .map(c=>c<=0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4);
  const luminance=0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
  return {
    songTitleColor,
    textColor:'#FFFFFF',
    videoTextColor:'#FFFFFF',
    backgroundColor:'#FFFFFF',
    bannerColor:songTitleColor,
    // R3 approved threshold; explicit client text colour always wins.
    bannerTextColor:bannerTextColor ?? (luminance>0.179 ? '#212121' : '#FFFFFF'),
  };
}
