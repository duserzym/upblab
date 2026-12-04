import type { ReviewSpot } from './review-data';
const finiteCell = (value: unknown): number | null => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) ? Number(value) : null;
function resultObject(value: unknown): Record<string,unknown> { try { const parsed = typeof value === 'string' ? JSON.parse(value) : value; return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; } }
import type { Revision } from './tims-reduction-api';
import type { Mark } from '../components/review/plot-data';

export interface DateAxis { key: string; label: string }
/** An API-supplied engine interpretation. Membership and basis must be explicit. */
export interface EngineMean {
  date_type: string;
  sample_id: string;
  value: number;
  two_sigma: number;
  n: number;
  mswd: number;
  included_fraction_ids: string[];
}
const isotopes = ['206Pb/238U', '207Pb/235U', '207Pb/206Pb'];
const rawKinds = [
  ['t68', '206Pb/238U'], ['t75', '207Pb/235U'], ['t76', '207Pb/206Pb'],
  ['t68_Th_corr', '206Pb/238U (Th-corrected)'], ['t76_Th_corr', '207Pb/206Pb (Th-corrected)'],
  ['t75_Pa_corr', '207Pb/235U (Pa-corrected)'],
] as const;
const dateKey = (kind: string) => `${kind} date`;
/** Copy stored dates into display cells. Scaling a stored 1σ by two only changes
 * its reporting convention; no uncertainty, date or statistic is estimated. */
export function rankedDateCells(revision: Revision): Record<string, number | string | boolean | null> {
  const result = resultObject(revision.canonical_results), settings = resultObject(revision.settings_canonical_json);
  const cells: Record<string, number | string | boolean | null> = {};
  for (const [i, isotope] of isotopes.entries()) {
    const suffix = ['68', '75', '76'][i];
    const corrected = settings.th_corrected_dates === true && i !== 1;
    const kind = corrected ? `${isotope} (Th-corrected)` : isotope;
    cells[dateKey(kind)] = finiteCell(revision[`date${suffix}_ma`]) ?? finiteCell(result[`${isotope} date`]);
    cells[dateKey(kind) + ' ±'] = finiteCell(revision[`date${suffix}_2s_ma`]) ?? finiteCell(result[`${isotope} date ±`]);
    if (corrected) cells[`${isotope} date`] = null;
  }
  for (const [raw, kind] of rawKinds) {
    const value = finiteCell(result[raw]);
    if (value === null || cells[dateKey(kind)] != null) continue;
    const sigma = finiteCell(result[`${raw}_std`]);
    cells[dateKey(kind)] = value;
    cells[dateKey(kind) + ' ±'] = sigma !== null && sigma >= 0 ? 2 * sigma : null;
  }
  // Explicit engine-exported corrected date/2σ pairs retain their full basis.
  // A ratio or an unlabelled scalar is never inferred to be a date.
  for (const [key, value] of Object.entries(result)) {
    if (!/^(206Pb\/238U|207Pb\/235U|207Pb\/206Pb)(?: date \(.+\)| \(.+\) date)$/.test(key)) continue;
    const number = finiteCell(value);
    if (number !== null) {
      cells[key] = number;
      cells[key + ' ±'] = finiteCell(result[key + ' ±']);
    }
  }
  return cells;
}
export function timsDateAxes(rows: ReviewSpot[]): DateAxis[] {
  const found = new Set<string>();
  for (const row of rows) for (const key of Object.keys(row.values)) {
    if (/^(206Pb\/238U|207Pb\/235U|207Pb\/206Pb)(?: date(?: \(.+\))?| \(.+\) date)$/.test(key) && finiteCell(row.values[key]) !== null) found.add(key);
  }
  const base = isotopes.map(dateKey);
  return [...found].sort((a,b) => {
    const ai=base.indexOf(a), bi=base.indexOf(b);
    return (ai < 0 ? 10 : ai) - (bi < 0 ? 10 : bi) || a.localeCompare(b);
  }).map(key => ({key,label:key.replace(/ date(?= \(|$)/,'').replace(/ date$/,'')}));
}
export function rankedMarks(rows: ReviewSpot[], axis: string, mean?: EngineMean | null, sort: 'youngest'|'oldest' = 'youngest'): Mark[] {
  const included = mean ? new Set(mean.included_fraction_ids) : null;
  return rows.flatMap(spot => {
    const value = finiteCell(spot.values[axis]);
    return value === null ? [] : [{spot,value}];
  }).sort((a,b) => (sort==='oldest'?-1:1)*(a.value-b.value) || a.spot.key.localeCompare(b.spot.key)).map(({spot,value}, i) => {
    const sigma=finiteCell(spot.values[axis+' ±']), excluded=!!included&&!included.has(spot.key);
    const displayed={...spot,date:{value,two_sigma:sigma!==null&&sigma>=0?sigma:null,method:axis.replace(/ date(?= \(|$)/,'').replace(/ date$/,''),passes:spot.date?.passes??null}};
    return {spot:displayed,point:[i+1,value],path:sigma!==null&&sigma>=0?[[i+1,value-sigma],[i+1,value+sigma]]:undefined,
      errorCaps:true,strokeWidth:2,marker:excluded?'cross':undefined,dash:excluded?[4,3]:undefined,
      opacity:excluded ? .65 : 1} satisfies Mark;
  });
}
/** Reject legacy unscoped means; never guess date type, sample or membership. */
export function readEngineMean(value: unknown): EngineMean | null {
  const m=resultObject(value), ids=m.included_fraction_ids;
  const number=finiteCell(m.value), sigma=finiteCell(m.two_sigma), n=finiteCell(m.n), mswd=finiteCell(m.mswd);
  if(typeof m.date_type!=='string'||typeof m.sample_id!=='string'||!m.sample_id||!Array.isArray(ids)||!ids.every(id=>typeof id==='string'&&id)||
    number===null||sigma===null||sigma<0||n===null||!Number.isSafeInteger(n)||n<1||mswd===null||mswd<0||new Set(ids).size!==n)return null;
  return {date_type:m.date_type,sample_id:m.sample_id,value:number,two_sigma:sigma,n,mswd,included_fraction_ids:ids};
}
export function matchingMean(means: EngineMean[], axis: string, rows: ReviewSpot[]): EngineMean | null {
  const samples=new Set(rows.map(row=>String(row.values.sample_id??'')));
  if(samples.size!==1||samples.has(''))return null;
  const kind=axis.replace(/ date(?= \(|$)/,'').replace(/ date$/,'');
  const candidates=means.filter(mean=>mean.sample_id===[...samples][0]&&mean.date_type===kind);
  // Conflicting interpretations need an explicit picker, not an arbitrary choice.
  const unique=new Map(candidates.map(mean=>[JSON.stringify(mean),mean]));
  return unique.size===1?[...unique.values()][0]:null;
}
