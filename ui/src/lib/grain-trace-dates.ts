import { reduction } from './tims-reduction-api';
/** One bounded overview read per requested group, never a request for each fraction. */
export function grainTraceDatePage(ids: string[], cursor?: string) {
  const bounded = [...new Set(ids)].slice(0, 200);
  if (!bounded.length) throw new Error('Choose at least one registered fraction.');
  return reduction.fractions({fraction_ids:bounded.join(',')},cursor);
}
