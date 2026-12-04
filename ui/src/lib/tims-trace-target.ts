import { resultRead } from './review-results-api';
import { reduction, type ReductionFraction } from './tims-reduction-api';
import type { FractionOut } from './tims-api';
/** Explicit navigation may point beyond the loaded page. Resolve only that
 * registered identity, retaining every list cursor and avoiding row-read loops. */
export async function traceFractionTarget(id:string,sample:string,fractions:FractionOut[],results:ReductionFraction[]) {
  const known=fractions.find(row=>row.id===id),summary=results.find(row=>row.fraction_id===id);
  const [fraction,row]=await Promise.all([
    known?Promise.resolve(known):resultRead<FractionOut>(`/v1/fractions/${encodeURIComponent(id)}`).then(reply=>reply.body),
    summary?Promise.resolve(summary):reduction.fractions({fraction_ids:id}).then(page=>page.items.find(row=>row.fraction_id===id)),
  ]);
  if(fraction.id!==id||fraction.sample.id!==sample||row&&row.sample_id!==sample)throw new Error('The linked fraction does not belong to the registered sample.');
  return {fraction,row};
}
