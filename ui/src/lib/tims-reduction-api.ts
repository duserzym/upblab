import { identity } from './identity.svelte';
import { ApiReadError, apiReplyMessage } from './server-error';
import { resultPage, requestMetrics, resultScope } from './review-results-api';
import { firstPage, read, type ListPage } from './tims-api';
import { outbox } from './outbox.svelte';
import { oversight } from './oversight.svelte';
import { timsRights } from './tims-rights.svelte';

/** Immutable engine text is transported unchanged: never reserialize upbdb-json/1. */
export type RevisionKind = 'ratio' | 'date';
export type RunState = 'usable' | 'aborted-or-empty' | 'superseded';
export type StoredNumber = number | string | null;
export interface ReductionRecord { id: string; lab_id: string; created_at: string; created_by_id: string | null; created_by_name: string | null }
export interface RunFile { id: string; kind: 'raw' | 'xls' | 'trip'; original_name: string; blob_id: string | null; bundle_id: string | null; sha256: string; size_bytes: number; file_count: number }
export interface Acquisition extends ReductionRecord { fraction_id: string | null; element: 'Pb' | 'U'; run_name: string; state: RunState; note: string; files: RunFile[]; acquired_at: string | null; instrument: string }
export interface Revision extends ReductionRecord {
  is_current: boolean; ever_approved: boolean;
  fraction_id: string; parent_id: string | null; author_id?: string; engine_version: string;
  revision_hash: string; warnings: string[]; app_version?: string; parameters_id?: string;
  canonical_row?: string; canonical_results?: string; settings_canonical_json?: string;
  ratio_revision_id?: string; is_stale?: boolean;
  date68_ma?: StoredNumber; date68_2s_ma?: StoredNumber; date75_ma?: StoredNumber; date75_2s_ma?: StoredNumber;
  ratio68?: StoredNumber; ratio68_2s_pct?: StoredNumber; ratio75?: StoredNumber; ratio75_2s_pct?: StoredNumber; ratio76?: StoredNumber; ratio76_2s_pct?: StoredNumber;
  date76_ma?: StoredNumber; date76_2s_ma?: StoredNumber; th_u?: StoredNumber; pb_star_pbc?: StoredNumber; pbc_pg?: StoredNumber;
  constants_version?: string; constants_hash?: string; spike_version_id?: string;
  [key: string]: unknown;
}
export interface ReductionFraction { sample_weight_mg?: string | null; sample_weight_estimated?: boolean; fraction_id: string; sample_id: string; batch_id: string | null; name: string; runs: Acquisition[]; runs_truncated: boolean; current_ratio: Revision | null; current_date: Revision | null; latest_ratio: Revision | null; latest_date: Revision | null; ratio_revision_count: number; date_revision_count: number; date_stale: boolean }
export interface RunLabels { count: number; items: {id: string; label: string}[] }
export interface RunSummary { reduction_context?: import('./overview.svelte').CardContext | null; id: string; analysis_date: string | null; instrument: string; acquisition_count: number; fraction_count: number; samples: RunLabels; batches: RunLabels; capsule_sets: RunLabels; current_revision_count: number; draft_revision_count: number; stale_revision_count: number; last_changed: string }
export interface DateDetailsReply { items: Revision[]; missing_ids: string[]; remaining_ids: string[]; too_large_ids: string[]; partial: boolean; max_response_bytes: number }
export interface Approval extends ReductionRecord { reviewer_name: string | null; kind: RevisionKind; previous_id: string | null; revision_id: string; revision_hash: string }
export type OverviewSelector = { batch_id: string; sample_id?: never; fraction_ids?: never } | { sample_id: string; batch_id?: never; fraction_ids?: never } | { fraction_ids: string[]; batch_id?: never; sample_id?: never };
const base = '/v1/tims/reduction';
const id = encodeURIComponent;
const refreshMetadata = 'TIMS reduction metadata needs an online refresh. Connect to the updated UPbDB server and retry.';
/** Old offline cache entries lack live round-2 flags. Never guess a revision state. */
function requireRevision(row: Revision): Revision {
  if (typeof row.is_current !== 'boolean' || typeof row.ever_approved !== 'boolean' || !('created_by_name' in row)) throw new Error(refreshMetadata);
  return row;
}
function requireOverview(row: ReductionFraction): ReductionFraction {
  if (!('latest_ratio' in row) || !('latest_date' in row) || !Number.isSafeInteger(row.ratio_revision_count) || row.ratio_revision_count < 0 || !Number.isSafeInteger(row.date_revision_count) || row.date_revision_count < 0) throw new Error(refreshMetadata);
  for (const revision of [row.current_ratio, row.current_date, row.latest_ratio, row.latest_date]) if (revision) requireRevision(revision);
  return row;
}
async function checkedPage<T>(request: Promise<ListPage<T>>, check: (row: T) => T): Promise<ListPage<T>> {
  const page = await request;
  page.items.forEach(check);
  return { ...page, more: async () => { const next = await page.more(); return next ? checkedPage(Promise.resolve(next), check) : null; } };
}
function queue(lab: string, objectKey: string, path: string, body: unknown) {
  oversight.assertWritable(path);
  if (!timsRights.canEdit(lab, objectKey)) throw new Error('TIMS editing access is required to review TIMS reduction.');
  return outbox.enqueue({ method: 'POST', objectKey, path, body });
}
function note(text: string) { if (!text.trim()) throw new Error('Record a note explaining this change.'); return text; }
export const reduction = {
  /** Review/Compile use bounded 200-record pages through this same reduction client. */
  runSummaries: (q = '', cursor?: string, context = false) => resultPage<RunSummary>(`${base}/runs`, {q,...(context?{with_context:'true'}:{})}, cursor),
  dateDetailsGet: async (ids: string[]): Promise<DateDetailsReply> => {
    const unique = [...new Set(ids)];
    if (ids.length < 1 || ids.length > 200 || unique.some(value => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value))) throw new Error('Choose 1–200 canonical revision UUIDs.');
    const reply = await read<DateDetailsReply>(`${base}/date-revisions/details?${new URLSearchParams({ids:unique.join(',')})}`);
    reply.items.forEach(requireRevision); return reply;
  },
  runs: (cursor?: string) => resultPage<Acquisition>(`${base}/acquisitions`, {}, cursor),
  fractions: async (selector: Record<string,string>, cursor?: string) => {
    if (Object.keys(selector).length !== 1 || !['sample_id','batch_id','fraction_ids','run_key'].includes(Object.keys(selector)[0])) throw new Error('Choose exactly one reduction overview selector.');
    const page = await resultPage<ReductionFraction>(`${base}/fractions`, selector, cursor);
    page.items.forEach(requireOverview); return page;
  },
  dates: async (fraction: string, cursor?: string) => { const page=await resultPage<Revision>(`${base}/date-revisions`, {fraction_id:fraction}, cursor); page.items.forEach(requireRevision); return page; },
  overview(selector: OverviewSelector, revalidate = false): Promise<ListPage<ReductionFraction>> {
    const selected = Object.entries(selector).filter(([, value]) => value !== undefined);
    if (selected.length !== 1) throw new Error('Choose exactly one reduction overview selector.');
    if ('fraction_ids' in selector && selector.fraction_ids && (selector.fraction_ids.length < 1 || selector.fraction_ids.length > 500)) throw new Error('Choose 1–500 fractions per overview page.');
    return checkedPage(firstPage<ReductionFraction>(`${base}/fractions`, Object.fromEntries(selected.map(([key, value]) => [key, Array.isArray(value) ? value.join(',') : value as string])), undefined, revalidate), requireOverview);
  },
  revisions: (kind: RevisionKind, fraction: string, revalidate = false) => checkedPage(firstPage<Revision>(`${base}/${kind}-revisions`, { fraction_id: fraction, limit: '50' }, undefined, revalidate), requireRevision),
  revision: (kind: RevisionKind, revision: string) => read<Revision>(`${base}/${kind}-revisions/${id(revision)}`).then(requireRevision),
  parameters: (parameter: string) => read<ReductionRecord & { canonical_json: string; sha256: string }>(`${base}/parameter-sets/${id(parameter)}`),
  acquisitions: (fraction: string, revalidate = false) => firstPage<Acquisition>(`${base}/acquisitions`, { fraction_id: fraction, limit: '50' }, undefined, revalidate),
  approvals: (fraction: string, revalidate = false) => firstPage<Approval>(`${base}/fractions/${id(fraction)}/approvals`, { limit: '50' }, undefined, revalidate),
  makeCurrent: (lab: string, fraction: string, kind: RevisionKind, revision: Revision, expectedCurrent: string | null) => queue(lab, `reduction:${fraction}`, `${base}/fractions/${id(fraction)}/current`, {
    kind, revision_id: revision.id, revision_hash: revision.revision_hash, expected_current_id: expectedCurrent, expected_parent_id: revision.parent_id,
  }),
  state: (run: Acquisition, state: RunState, explanation: string) => queue(run.lab_id, `acquisition:${run.id}`, `${base}/acquisitions/${id(run.id)}/state`, { state, expected_state: run.state, note: note(explanation) }),
  link: (run: Acquisition, fraction: string | null, explanation: string) => queue(run.lab_id, `acquisition:${run.id}`, `${base}/acquisitions/${id(run.id)}/link`, { fraction_id: fraction, expected_fraction_id: run.fraction_id, note: note(explanation) }),
};
/** One read-only bounded POST per 200 details, with partial replies retained.
 * No mutation guard, handoff, outbox or idempotency record is involved. */
export async function dateDetails(ids: string[], publish: (items: Revision[]) => void): Promise<string[]> {
  const owner=resultScope();
  let pending = [...new Set(ids)], notes: string[] = [];
  while (pending.length) {
    const chunk = pending.splice(0,200);
    const start = performance.now(); requestMetrics.count++;
    let reply;
    try { reply = await identity.readPost<{items?:Revision[];remaining_ids?:string[];missing_ids?:string[];too_large_ids?:string[]}>('/v1/tims/reduction/date-revisions/details',{ids:chunk}); }
    finally { requestMetrics.milliseconds += performance.now()-start; }
    if(owner!==resultScope())throw new Error('The account or server changed during the request.');
    if (reply.status === 404 || reply.status === 405) { notes.push('Full revision details require a newer server; stored summaries remain visible.'); break; }
    if (reply.status !== 200 && reply.status !== 413) throw new ApiReadError(reply.status,reply.body,apiReplyMessage(reply));
    if(!reply.body||typeof reply.body!=='object'){notes.push('Full revision details are not available in this server response; stored summaries remain visible.');continue;}
    const items=Array.isArray(reply.body.items)?reply.body.items:[]; items.forEach(requireRevision); publish(items);
    if (reply.body.missing_ids?.length) notes.push(`${reply.body.missing_ids.length} revision details are unavailable.`);
    if (reply.body.too_large_ids?.length) notes.push(`${reply.body.too_large_ids.length} revision details exceed the bulk size limit; summary values are shown.`);
    const remaining = reply.body.remaining_ids ?? [];
    if (remaining.length && remaining.length < chunk.length) pending.unshift(...remaining);
    else if (remaining.length || reply.status === 413 && !reply.body.too_large_ids?.length) {
      if (chunk.length > 1) { const mid = Math.ceil(chunk.length/2); await dateDetails(chunk.slice(0,mid),publish).then(n=>notes.push(...n)); await dateDetails(chunk.slice(mid),publish).then(n=>notes.push(...n)); }
      else notes.push('One revision detail is too large; summary values are shown.');
    }
  }
  return notes;
}
