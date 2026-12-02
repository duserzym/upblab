import { displayDate } from './display-date';
import { blankNumber, type BlankUse, type BlankStat, type BlankSource } from './tims-blank-api';
import type { Mark, Band } from '../components/review/plot-data';
import { normalise } from './review-data';
import type { Point } from './concordia';
export const sourceLabels: Record<BlankSource,string> = { reduction_pbc:'Reduction Pbc',measured_lab_blank:'Measured lab blank',entered_assumption:'Entered assumption',not_recorded:'Not recorded' };
export const pg = (value: string | null) => value === null ? 'not recorded' : value;
export const valueLabel = (value: string | null, u: string | null, sigma: number | null) => value === null ? 'Not recorded' : `${value}${u === null ? ' pg (uncertainty not recorded)' : ` ± ${u} pg (${sigma}σ)`}`;
export const revisionLabel = (r: BlankUse) => [r.superseded?'superseded':'', r.stale?'stale revision':r.source==='reduction_pbc'?(r.is_current?'current revision':'noncurrent revision'):'',r.eligibility_mismatch?'eligibility changed':''].filter(Boolean).join(', ') || 'manual assertion';
export const plottedUses = (rows: BlankUse[]) => rows.filter(r => r.eligibility === 'eligible' && blankNumber(r.pb_blank_pg) !== null);
export const excludedUses = (rows: BlankUse[]) => rows.filter(r => r.eligibility !== 'eligible' || r.source === 'not_recorded');
export const statKey = (r: BlankStat) => `${r.set_key}:${r.bin_key}`;
export const statSummary = (r: BlankStat) => `Assertions: ${r.n}. Uses: ${r.n_uses}. Reduction: ${r.n_reduction_pbc}. Measured: ${r.n_measured_lab_blank}. Assumed: ${r.n_entered_assumption}. Weighted: ${r.n_weighted}. Without uncertainty: ${r.n_without_uncertainty}. Zero uncertainty: ${r.n_zero_uncertainty}. Stale: ${r.stale_observations}. Eligibility changes: ${r.eligibility_mismatches}`;
export const dayValue = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86400000;
export const dayLabel = (v: number) => Number.isFinite(v) && Math.abs(v) < 100000000 ? new Date(Math.round(v)*86400000).toISOString().slice(0,10) : '';
const spot = (key: string, label: string) => normalise({acquisition_id:key,label,sample_name:label});
export function historyMarks(rows: BlankUse[], currentUse?: string): Mark[] {
  return plottedUses(rows).map(r => {
    const x=dayValue(r.used_on), y=blankNumber(r.pb_blank_pg)!, u=blankNumber(r.uncertainty_pg);
    return { spot:spot(r.row_id,`Date: ${displayDate(r.used_on)}. Batch: ${r.batch_label}. Fraction: ${r.fraction_name}. Blank: ${valueLabel(r.pb_blank_pg,r.uncertainty_pg,r.uncertainty_sigma)}. Source: ${sourceLabels[r.source]}. Date basis: ${r.date_basis}. Revision: ${revisionLabel(r)}`),
      point:[x,y],path:u===null?undefined:[[x,y-u],[x,y+u]], boxed:r.fraction_id===currentUse,
      markerSize:10,strokeWidth:1.8,errorCaps:u!==null,
      ink:r.stale?'#cc6677':r.source==='entered_assumption'?'#aa4499':r.source==='measured_lab_blank'?'#009988':'#4477aa',
      marker:r.stale?'cross':r.source==='entered_assumption'?'triangle':r.source==='measured_lab_blank'?'square':'circle', dash:r.superseded?[3,3]:undefined,opacity:r.superseded?0.55:1 };
  });
}
/** Coordinates and bands only: all statistics are the server's stored response. */
export function statisticPlot(rows: BlankStat[], ink: (set: string) => string): {marks:Mark[];bands:Band[]} {
  const marks:Mark[]=[],bands:Band[]=[];
  const groups=new Map<string,BlankStat[]>();
  for(const r of rows){const group=groups.get(r.set_key)??[];group.push(r);groups.set(r.set_key,group);}
  for(const [set,group] of groups){
    group.sort((a,b)=>String(a.bin_date).localeCompare(String(b.bin_date))||a.bin_key.localeCompare(b.bin_key));
    const upper:(Point|null)[]=[],lower:(Point|null)[]=[];
    let previous:Point|undefined, previousWeighted:Point|undefined;
    for(const r of group){
      const x=r.bin_date?dayValue(r.bin_date):NaN, y=blankNumber(r.mean_pg), sd=blankNumber(r.sd_pg), weighted=blankNumber(r.weighted_mean_pg), u=blankNumber(r.weighted_uncertainty_pg);
      if(!Number.isFinite(x)) {previous=undefined;previousWeighted=undefined;upper.push(null);lower.push(null);continue;}
      const s=spot(statKey(r),`Bin: ${r.batch_label??r.bin_key}${set?`. Set: ${set}`:''}. Assertions: ${r.n}. Mean: ${pg(r.mean_pg)} pg. SD: ${pg(r.sd_pg)} pg. Weighted: ${valueLabel(r.weighted_mean_pg,r.weighted_uncertainty_pg,r.weighted_uncertainty_sigma)}. ${statSummary(r)}`);
      if(y!==null){const point:Point=[x,y];marks.push({spot:s,point,markerSize:8,strokeWidth:1.8,ink:ink(set),path:previous?[previous,point]:undefined});previous=point;}else previous=undefined;
      upper.push(y!==null&&sd!==null?[x,y+sd]:null);lower.push(y!==null&&sd!==null?[x,y-sd]:null);
      if(weighted!==null){const point:Point=[x,weighted];marks.push({spot:s,point,markerSize:10,strokeWidth:1.8,ink:ink(set),marker:'diamond',dash:[4,3],path:[...(previousWeighted?[previousWeighted,point,null]:[]),...(u===null?[]:[[x,weighted-u] as Point,[x,weighted+u] as Point])]});previousWeighted=point;}else previousWeighted=undefined;
    }
    // A lone bin still needs a visible SD band; half a day is a display width.
    if(upper.length===1&&upper[0]&&lower[0]){const a=upper[0],b=lower[0];upper.splice(0,1,[a[0]-.5,a[1]],[a[0]+.5,a[1]]);lower.splice(0,1,[b[0]-.5,b[1]],[b[0]+.5,b[1]]);}
    bands.push({seriesKey:set,upper,lower,color:ink(set)});
  }
  return {marks,bands};
}
