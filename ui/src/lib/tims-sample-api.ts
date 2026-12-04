import { resultPage } from './review-results-api';
import { reduction } from './tims-reduction-api';
import type { FractionOut, BatchOut } from './tims-api';
export interface SampleCursors { results: string | null; registry: string | null; batches: string | null }
/** Same bounded, ETag-cached clients as LA sample/Compile. Each page starts at
 * most three independent reads; full date details are bulk-loaded separately. */
export function sampleRequests(sample: string, cursors: SampleCursors, more = false): [keyof SampleCursors, Promise<{items:unknown[];next:string|null}>][] {
  const requests: ReturnType<typeof sampleRequests> = [];
  if(!more||cursors.results)requests.push(['results',reduction.fractions({sample_id:sample},more?cursors.results??undefined:undefined)]);
  if(!more||cursors.registry)requests.push(['registry',resultPage<FractionOut>('/v1/fractions',{sample},more?cursors.registry??undefined:undefined)]);
  if(!more||cursors.batches)requests.push(['batches',resultPage<BatchOut>('/v1/tims/batches',{sample},more?cursors.batches??undefined:undefined)]);
  return requests;
}
