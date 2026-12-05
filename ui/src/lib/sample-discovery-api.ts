import { identity } from './identity.svelte';
import { ApiReadError, apiReplyMessage } from './server-error';
import { requestMetrics, resultScope, type ReadPage } from './review-results-api';

// Exact read schemas from UPbDB SampleSearchHit and ParentSample. No registry writes.
export interface SampleSession {
  id: string; name: string; date: string | null; acquisition_count: number;
  spot_count: number; material: string; preferred_run_id: string | null;
}
export interface SampleSearchHit {
  id: string; name: string; material: string; minerals: string[];
  // Absent on older servers; an explicit false still overrides loaded-row inference.
  is_standard?: boolean; reference_materials?: string[];
  sessions: SampleSession[]; session_count: number; sessions_remaining: number;
  mounts: { id: string; label: string }[]; mount_count: number; mounts_remaining: number;
  tims_fraction_count: number;
}
export interface ParentSample {
  id: string | null; name: string; material: string; spot_count: number;
  acquisition_count: number; standard_count: number; unknown_count: number;
  is_standard: boolean; reference_material_names: string[];
}
export interface SampleParent { kind: 'session' | 'mount'; id: string; name: string }
export interface SamplePage<T> extends ReadPage<T> { notice: string }
export const discoveryOwner = resultScope;
export const SIGN_IN_SEARCH = 'Search needs the database — sign in';

async function page<T>(path: string, query: Record<string, string>, cursor?: string, signal?: AbortSignal): Promise<SamplePage<T>> {
  if (!identity.target || !identity.signedIn) throw new Error(SIGN_IN_SEARCH);
  signal?.throwIfAborted();
  const owner = discoveryOwner(), start = performance.now();
  requestMetrics.count++;
  try {
    // Identity owns auth, view-as, private ETags/304 reuse, saved reads, mirror marking
    // and connect/stall timeouts. Never cache a second account-independent copy here.
    const params = new URLSearchParams({ ...query, ...(cursor ? { cursor } : {}) });
    const reply = await identity.get<T[]>(`${path}?${params}`, { signal }).catch(error => {
      if (signal?.aborted || owner !== discoveryOwner() || error instanceof ApiReadError) throw error;
      throw new Error(`The database is offline or unavailable: ${String(error)}`);
    });
    signal?.throwIfAborted();
    if (owner !== discoveryOwner()) throw new Error('The account or server changed during the request.');
    if (reply.status !== 200) throw new ApiReadError(reply.status, reply.body, apiReplyMessage(reply));
    if (!Array.isArray(reply.body)) throw new Error('The database did not return a sample list.');
    const next = reply.nextCursor ?? null;
    if (cursor && next === cursor) throw new Error('The database repeated a samples cursor.');
    return { items: reply.body, next, notice: reply.cached
      ? `Offline — saved samples from ${reply.cached.asOf}. ${reply.cached.detail ?? ''}`.trim()
      : reply.offlineCopy ? `Read-only offline copy: ${reply.offlineCopy}` : '' };
  } finally { requestMetrics.milliseconds += performance.now() - start; }
}
export function searchSamples(q: string, cursor?: string, signal?: AbortSignal) {
  return page<SampleSearchHit>('/v1/samples/search', { q: q.trim(), limit: '100' }, cursor, signal);
}
export function parentSamples(parent: SampleParent, cursor?: string, signal?: AbortSignal) {
  return page<ParentSample>(`/v1/${parent.kind === 'session' ? 'sessions' : 'mounts'}/${encodeURIComponent(parent.id)}/samples`, { limit: '300' }, cursor, signal);
}
