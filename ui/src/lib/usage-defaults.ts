/** Versioned, field-wise tolerant view choices stored in the shell settings file. */
export interface UsageDefaults { version:1; rankedAxis:string; sort:'youngest'|'oldest'; timsView:'runs'|'samples'; ratios:boolean; diagram:'wetherill'|'tw' }
export const usageDefaults = ():UsageDefaults=>({version:1,rankedAxis:'206Pb/238U date',sort:'youngest',timsView:'runs',ratios:false,diagram:'wetherill'});
export function readUsage(raw:string|undefined):UsageDefaults {
  const out=usageDefaults();
  try {
    const v=JSON.parse(raw??'{}');if(!v||typeof v!=='object'||Array.isArray(v))return out;
    if(typeof v.rankedAxis==='string'&&v.rankedAxis.length<200&&/^(206Pb\/238U|207Pb\/235U|207Pb\/206Pb).*date/.test(v.rankedAxis))out.rankedAxis=v.rankedAxis;
    if(v.sort==='youngest'||v.sort==='oldest')out.sort=v.sort;
    if(v.timsView==='runs'||v.timsView==='samples')out.timsView=v.timsView;
    if(typeof v.ratios==='boolean')out.ratios=v.ratios;
    if(v.diagram==='wetherill'||v.diagram==='tw')out.diagram=v.diagram;
  }catch{ /* Independently readable defaults remain usable offline. */ }
  return out;
}
export const availableAxis=(preferred:string,axes:{key:string}[])=>axes.find(a=>a.key===preferred)?.key??axes[0]?.key??preferred;
