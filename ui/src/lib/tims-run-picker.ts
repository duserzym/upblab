import { reduction, type Acquisition, type RunSummary } from './tims-reduction-api';
import { reductionUnavailable } from './tims-review';
import type { ReadPage } from './review-results-api';
export type RunPage = {kind: 'summary'; page: ReadPage<RunSummary>} | {kind: 'legacy'; page: ReadPage<Acquisition>};
/** Probe once per account/server scope; only an unsupported read enables the legacy catalog. */
export async function runPage(q: string, cursor?: string, legacy = false): Promise<RunPage> {
  if (!legacy) {
    try { return {kind:'summary',page:await reduction.runSummaries(q,cursor)}; }
    catch (error) { if (!reductionUnavailable(error)) throw error; }
  }
  return {kind:'legacy',page:await reduction.runs(cursor)};
}
