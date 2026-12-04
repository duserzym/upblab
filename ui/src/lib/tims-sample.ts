import type { BatchOut, FractionOut } from './tims-api';
import type { ReductionFraction } from './tims-reduction-api';
import { formatTimsPair } from './tims-reduction-display';
import { displayDate } from './display-date';

/** Linear joins of loaded pages; never request a batch or revision per row. */
export function sampleFractionRows(fractions: FractionOut[], results: ReductionFraction[], batches: BatchOut[]) {
  const dates=new Map(results.map(row=>[row.fraction_id,row.current_date??row.latest_date]));
  const chemistry=new Map(batches.map(row=>[row.id,row]));
  return fractions.map(fraction=>{
    const date=dates.get(fraction.id), batch=chemistry.get(fraction.batch_id??'');
    const methods=batch?.schedule?.map(step=>`${step.step_name}${step.temperature_c==null?'':` ${step.temperature_c} °C`}${step.date?`, ${displayDate(step.date)}`:''}`).join('; ')
      ||batch?.recipe_snapshot.map(step=>step.method_code).join('; ');
    return {fraction, date:date?`${formatTimsPair(date.date68_ma,date.date68_2s_ma)} Ma`:'No stored date in loaded results',
      batch:batch?.started_on?displayDate(batch.started_on):fraction.batch_id?'Batch summary not loaded':'No batch recorded',
      methods:methods||'Methods not recorded in loaded batch summaries'};
  });
}
