/** Social-specific edits override shared edits only for their exact output. */
export function empVideoKey(input: Record<string, unknown>): 'featuredVideoSocial10' | 'featuredVideoSocial15' | 'featuredVideo10' | 'featuredVideo' {
 const has=(key:string)=>{const v=input[key];return typeof v==='string'?Boolean(v.trim()):Boolean((v as {uri?:string;value?:string})?.uri||(v as {value?:string})?.value);};
 const variant=String(input.outputVariant??'');
 if(variant==='social-10' && has('featuredVideoSocial10'))return 'featuredVideoSocial10';
 if(variant==='social-15' && has('featuredVideoSocial15'))return 'featuredVideoSocial15';
 return variant.endsWith('-10') && has('featuredVideo10') ? 'featuredVideo10':'featuredVideo';
}
