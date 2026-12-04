import { resultRead } from './review-results-api';
import { reduction, type ReductionFraction } from './tims-reduction-api';
import type { FractionOut } from './tims-api';
/** Explicit navigation may point beyond the loaded page. Resolve only that
 * registered identity, retaining every list cursor and avoiding row-read loops. */
export async function traceFractionTarget(id:string,sample:string,fractions:FractionOut[],results:ReductionFraction[],deferToBatch=false) {
  const known=fractions.find(row=>row.id===id),summary=results.find(row=>row.fraction_id===id);
  const mismatch=()=>new Error('The linked fraction does not belong to the registered sample.');
  if(known&&known.sample.id!==sample||summary&&summary.sample_id!==sample)throw mismatch();
  // The overview already identifies this fraction and its registered sample.
  // Selecting it loads its batch in Review. Do not race that batch with a
  // redundant identity read just because its fractions have not arrived yet.
  // By-sample lists still need the registry record to insert an off-page target.
  if(summary&&(known||deferToBatch&&summary.batch_id))return {fraction:known,row:summary};
  const [fraction,row]=await Promise.all([
    known?Promise.resolve(known):resultRead<FractionOut>(`/v1/fractions/${encodeURIComponent(id)}`).then(reply=>reply.body),
    summary?Promise.resolve(summary):reduction.fractions({fraction_ids:id}).then(page=>page.items.find(row=>row.fraction_id===id)),
  ]);
  if(fraction.id!==id||fraction.sample.id!==sample||row&&row.sample_id!==sample)throw mismatch();
  return {fraction,row};
}
