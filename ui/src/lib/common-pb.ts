/** Stored provenance only. No ratios, ages, weighted means or fits are calculated. */
export const pbObject = (value: unknown): Record<string, unknown> => {
  try { const v = typeof value === 'string' ? JSON.parse(value) : value; return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};
const finite = (v: unknown): number | null => (typeof v === 'number' || typeof v === 'string' && v.trim() !== '') && Number.isFinite(Number(v)) ? Number(v) : null;
const sigma = (v: unknown) => { const n = finite(v); return n !== null && n >= 0 ? n : null; };
export interface CommonPbBasis {
  branch: string; source: string; records: {revision_id: string; content_hash: string; label: string}[];
  combine: string; resolved: Record<string, unknown>; assigned: Record<string, unknown>; extra: unknown;
}
/** Handles LA PipelineConfig and the IDTIMS Settings JSON, including canonical wrappers. */
export function readCommonPb(input: unknown): CommonPbBasis {
  const root = pbObject(input);
  const settings = pbObject(root.settings_canonical_json ?? root.parameter_document ?? root.settings ?? root.pipeline_config ?? root.config ?? root);
  const pipeline = pbObject(settings.pipeline);
  const config = Object.keys(pipeline).length ? pbObject(pipeline.config ?? pipeline) : settings;
  const options = pbObject(config.common_pb_options);
  const tims = pbObject(config.common_pb);
  const decision = pbObject(config.decision);
  const model = Object.hasOwn(options,'common_pb_model') ? options.common_pb_model : tims.model ?? config.common_pb_model;
  const rawBranch = decision.common_pb_method ?? config.common_pb_method;
  const branch = ['none','204','207','208'].includes(String(rawBranch)) ? String(rawBranch) : 'not recorded';
  const source = model === 'none' ? 'none' : model === 'measured' ? 'measured' : model === 'stacey_kramers' ? 'Stacey-Kramers' : model === 'explicit' || model === 'fixed' || model === null && Object.keys(options).length > 0 ? 'assigned values' : branch === 'none' ? 'none' : 'not recorded';
  const pin = model === 'measured' ? pbObject(options.measured ?? options.measured_common_pb ?? tims) : {};
  const records = Array.isArray(pin.records) ? pin.records.map(pbObject).map(r => ({revision_id: typeof r.revision_id === 'string' ? r.revision_id : 'not recorded', content_hash: typeof r.content_hash === 'string' ? r.content_hash : '', label: typeof r.label === 'string' ? r.label : 'Measured composition'})) : [];
  return {branch,source,records,combine: typeof pin.combine === 'string' ? pin.combine : 'not recorded',resolved:pbObject(pin.resolved),assigned:source === 'assigned values' || source === 'Stacey-Kramers' ? {...options,...tims} : {},extra:pin.extra_rel_1s_pct};
}
const display = (v: unknown) => finite(v) === null ? 'not recorded' : Number(finite(v)!.toPrecision(7)).toString();
export function formatCommonPb(b: CommonPbBasis): string {
  if (b.source === 'none') return 'none';
  const branch = `${b.branch === 'not recorded' ? 'Branch not recorded' : b.branch + ' correction'}`;
  if (b.source === 'measured') {
    const records = b.records.map(r => `${r.label} · revision ${r.revision_id}`).join('; ') || 'records not recorded';
    return `${branch} · measured · ${records} · ${b.combine === 'single' ? 'single' : b.combine === 'weighted_mean' ? 'weighted mean' : 'combination not recorded'} · MSWD ${display(b.resolved.mswd)}`;
  }
  const a=b.assigned;
  const values = b.source === 'assigned values' ? ['206/204 '+display(a.common_pb206_pb204 ?? a.R64c),'207/204 '+display(a.common_pb207_pb204 ?? a.R74c),'208/204 '+display(a.common_pb208_pb204 ?? a.R84c),'207/206 '+display(a.common_pb207_pb206 ?? a.r76),'206/208 '+display(a.common_pb206_pb208)].join('; ') : '';
  return `${branch} · ${b.source}${values ? ' · '+values : ''}${b.source === 'Stacey-Kramers' && a.age_Ga !== undefined ? ' · '+display(a.age_Ga)+' Ga' : ''}`;
}
/** One-line provenance for the spot dock; formatCommonPb supplies the full tooltip. */
export function compactCommonPb(b: CommonPbBasis): string {
  if (b.source === 'none') return 'none';
  const branch = b.branch === 'not recorded' ? '' : `${b.branch} · `;
  const records = b.source === 'measured' ? b.records.map(r => r.label).join('; ') : '';
  return `${branch}${b.source}${records ? ' ' + records : ''}`;
}
/** Canonical comparison excludes mutable display labels and record order. */
export function commonPbIdentity(b: CommonPbBasis): string {
  const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])) : v;
  return JSON.stringify(canonical({...b,records:b.records.map(({revision_id,content_hash})=>({revision_id,content_hash})).sort((a,b)=>a.revision_id.localeCompare(b.revision_id))}));
}
export interface CommonPbMarker { key: string; label: string; value: number; twoSigma: number | null }
export function commonPbMarker(b: CommonPbBasis): CommonPbMarker | null {
  if (!['measured','assigned values'].includes(b.source)) return null;
  const r=b.source === 'measured' ? b.resolved : b.assigned;
  const value=finite(r.r76 ?? r.common_pb207_pb206);
  if (value === null) return null; // Never infer r76 from r64 and r74.
  const one=sigma(r.r76_1s ?? r.common_pb207_pb206_1s);
  const two=sigma(r.r76_2s) ?? (one === null ? null : 2*one);
  return {key:commonPbIdentity(b),label:b.source === 'measured' ? b.records.map(r=>r.label+' · '+r.revision_id).join('; ') || 'Measured common Pb' : 'Assigned common Pb',value,twoSigma:two};
}
/** Only covariance diagonal → 2σ display geometry is permitted here. */
export function compositionPair(record: Record<string,unknown>, key: string): string {
  const reported=pbObject(record.reported), value=finite(key==='r76'?reported.r76:record[key]);
  if(value===null)return 'not recorded';
  const i=['r64','r74','r84'].indexOf(key),cov=record.cov;
  const diagonal=i>=0&&Array.isArray(cov)&&Array.isArray(cov[i])?sigma(cov[i][i]):null;
  const two=key==='r76'?sigma(reported.r76_2s):diagonal===null?sigma(reported[key+'_2s']):2*Math.sqrt(diagonal);
  return `${display(value)} ± ${two===null?'not recorded':display(two)} (2σ)`;
}
