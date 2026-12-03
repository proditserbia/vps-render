/** The optional short edit affects both 10s formats, never 15s or banners. */
export function empVideoKey(input: Record<string, unknown>): 'featuredVideo10' | 'featuredVideo' {
  const value=input.featuredVideo10;
  const uri=typeof value==='string'?value:(value as {uri?:unknown;value?:unknown}|undefined)?.uri ?? (value as {value?:unknown}|undefined)?.value;
  return String(input.outputVariant??'').endsWith('-10') && typeof uri==='string' && uri.trim()
    ? 'featuredVideo10' : 'featuredVideo';
}
