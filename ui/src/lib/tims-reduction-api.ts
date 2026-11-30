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
  fraction_id: string; parent_id: string | null; author_id: string; engine_version: string;
  revision_hash: string; warnings: string[]; app_version?: string; parameters_id?: string;
  canonical_row?: string; canonical_results?: string; settings_canonical_json?: string;
  ratio_revision_id?: string; is_stale?: boolean;
  date68_ma?: StoredNumber; date68_2s_ma?: StoredNumber; date75_ma?: StoredNumber; date75_2s_ma?: StoredNumber;
  ratio68?: StoredNumber; ratio68_2s_pct?: StoredNumber; ratio75?: StoredNumber; ratio75_2s_pct?: StoredNumber; ratio76?: StoredNumber; ratio76_2s_pct?: StoredNumber;
  date76_ma?: StoredNumber; date76_2s_ma?: StoredNumber; th_u?: StoredNumber; pb_star_pbc?: StoredNumber; pbc_pg?: StoredNumber;
  [key: string]: unknown;
}
export interface ReductionFraction { fraction_id: string; sample_id: string; batch_id: string | null; name: string; runs: Acquisition[]; runs_truncated: boolean; current_ratio: Revision | null; current_date: Revision | null; latest_ratio: Revision | null; latest_date: Revision | null; ratio_revision_count: number; date_revision_count: number; date_stale: boolean }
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
  if (!timsRights.canEdit(lab, objectKey)) throw new Error('Lab membership is required to review TIMS reduction.');
  return outbox.enqueue({ method: 'POST', objectKey, path, body });
}
function note(text: string) { if (!text.trim()) throw new Error('Record a note explaining this change.'); return text; }
export const reduction = {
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
