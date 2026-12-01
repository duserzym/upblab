import { normalise, type ReviewSpot } from './review-data';
import type { FractionOut } from './tims-api';
import { ellipse } from './concordia';
export interface Acquisition { id: string; fraction_id: string | null; run_name: string; acquired_at: string | null; instrument: string; created_at?: string }
export interface DateRevision { id: string; fraction_id: string; created_at: string; created_by_name?: string; is_current?: boolean; ever_approved?: boolean; is_stale?: boolean; constants_version?: string; constants_hash?: string; spike_version_id?: string; canonical_results?: string; settings_canonical_json?: string; [key: string]: unknown }
export interface FractionReview { fraction_id: string; sample_id: string; batch_id: string | null; name: string; runs: Acquisition[]; current_date: DateRevision | null; latest_date?: DateRevision | null; date_stale?: boolean; date_revision_count?: number }
export const reductionUnavailable = (error: unknown) => !!error && typeof error === 'object' && 'status' in error && [404, 405].includes(Number(error.status));
export function resultObject(text: unknown): Record<string, unknown> {
  try { const value = typeof text === 'string' ? JSON.parse(text) : text; return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; } catch { return {}; }
}
export const finiteCell = (v: unknown): number | null => (typeof v === 'number' || typeof v === 'string' && v.trim() !== '') && Number.isFinite(Number(v)) ? Number(v) : null;
/** Summary typed columns win. No ages, discordance, means or regressions are derived. */
export function timsSpot(revision: DateRevision, fraction?: FractionOut, overview?: FractionReview): ReviewSpot {
  const results = resultObject(revision.canonical_results);
  const cell = (typed: string, key: string) => finiteCell(revision[typed]) ?? finiteCell(results[key]);
  const values: Record<string, number | string | boolean | null> = {};
  for (const [k, v] of Object.entries(results)) if (typeof v === 'string' || typeof v === 'boolean' || v === null || typeof v === 'number') values[k] = v;
  for (const [isotope, date, ratio] of [['206Pb/238U','68','68'],['207Pb/235U','75','75'],['207Pb/206Pb','76','76']]) {
    values[isotope + ' date'] = cell('date'+date+'_ma', isotope+' date');
    values[isotope + ' date ±'] = cell('date'+date+'_2s_ma', isotope+' date ±');
    const r = cell('ratio'+ratio, isotope), pct = cell('ratio'+ratio+'_2s_pct', isotope+' % err');
    values[isotope] = r; values[isotope+'_2e'] = r !== null && pct !== null ? Math.abs(r)*pct/100 : null;
  }
  values.err_corr = cell('rho75_68', 'corr. coef. 7/5-6/8');
  values['Pbc (pg)'] = cell('pbc_pg', 'Pbc (pg)');
  values['disc%'] = finiteCell(results['% disc']) ?? finiteCell(results['disc%']) ?? finiteCell(revision.discordance_percent);
  // Ratio-coordinate transformation only; analytical covariance is mapped as geometry.
  const r68 = values['206Pb/238U'] as number | null;
  const e68 = values['206Pb/238U_2e'] as number | null;
  if (r68 && r68 > 0) {
    values['238U/206Pb'] = 1/r68;
    values['238U/206Pb_2e'] = e68 === null ? null : e68/(r68*r68);
  }
  const source = fraction?.sources.find(s => !s.retired_at);
  return normalise({ ...values, acquisition_id: revision.fraction_id, label: fraction?.name ?? overview?.name ?? revision.fraction_id,
    sample_id: fraction?.sample.id ?? overview?.sample_id, sample_name: fraction?.sample.name ?? overview?.sample_id ?? 'Not recorded',
    mount_id: source?.mount_id, grain_id: source?.grain_id, atlas_spot_id: source?.atlas_spot_id, preferred_date: values['206Pb/238U date'], preferred_date_2e: values['206Pb/238U date ±'], preferred_date_method:'206Pb/238U',
    preferred_date_pass: typeof results.accepted === 'boolean' ? results.accepted : typeof results.preferred_date_pass === 'boolean' ? results.preferred_date_pass : null,
    automatic_flags: [revision.is_stale ? 'Stale date' : '', !revision.is_current ? revision.ever_approved ? 'Previously approved' : 'Draft' : ''].filter(Boolean).join(';'),
  });
}
/** Transform stored Wetherill covariance pointwise. Never assume a missing TW rho is zero. */
export function timsTwPolygon(spot: ReviewSpot): [number, number][] | undefined {
  const x = finiteCell(spot.values['207Pb/235U']), y = finiteCell(spot.values['206Pb/238U']);
  const ex = finiteCell(spot.values['207Pb/235U_2e']), ey = finiteCell(spot.values['206Pb/238U_2e']), rho = finiteCell(spot.values.err_corr);
  const r76 = finiteCell(spot.values['207Pb/206Pb']);
  if (x === null || y === null || !y || !x || r76 === null || ex === null || ey === null || rho === null) return;
  // Preserve the stored 207/206 centre, using only the local Jacobian for covariance.
  return ellipse(x,y,ex,ey,rho).map(([a,b]) => [1/y-(b-y)/(y*y),r76 + r76/x*(a-x)-r76/y*(b-y)]);
}
export function runGroups(items: Acquisition[]) {
  const fractionSets = new Map<string,Set<string>>();
  const groups = new Map<string, {id: string; date: string; label: string; fractionIds: string[]; instrument: string}>();
  for (const a of items) {
    const date = a.acquired_at?.slice(0,10) ?? 'Unknown analysis date';
    const key = `${date}|${a.instrument}`;
    const g = groups.get(key) ?? {id:key,date,label:`${date} · ${a.instrument || 'Instrument not recorded'}`,fractionIds:[],instrument:a.instrument};
    const ids=fractionSets.get(key)??new Set<string>();if(a.fraction_id)ids.add(a.fraction_id);fractionSets.set(key,ids);
    groups.set(key,g);
  }
  return [...groups.values()].map(g=>({...g,fractionIds:[...(fractionSets.get(g.id)??[])]})).sort((a,b) => a.date==='Unknown analysis date'?1:b.date==='Unknown analysis date'?-1:b.date.localeCompare(a.date));
}
