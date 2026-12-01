import { identity } from './identity.svelte';
import { ApiReadError, apiReplyMessage } from './server-error';
import type { DateRevision, FractionReview, Acquisition } from './tims-review';
export interface ReadPage<T> {items: T[]; next: string | null}
export const requestMetrics = {count:0, milliseconds:0};
/** Identity supplies account-scoped ETag cache, gzip and connect/stall handling. */
export async function resultRead<T>(path: string): Promise<{body:T;next:string|null}> {
  const start = performance.now(); requestMetrics.count++;
  try {
    const reply = await identity.get<T>(path);
    if (reply.status !== 200) throw new ApiReadError(reply.status, reply.body, apiReplyMessage(reply));
    return {body:reply.body,next:reply.nextCursor ?? null};
  } finally { requestMetrics.milliseconds += performance.now()-start; }
}
export async function resultPage<T>(path: string, filters: Record<string,string> = {}, cursor?: string, cursorName = 'after'): Promise<ReadPage<T>> {
  const params = new URLSearchParams({limit:'200',...filters,...(cursor ? {[cursorName]:cursor} : {})});
  const r = await resultRead<T[] | {items:T[]}>(`${path}?${params}`);
  const items = Array.isArray(r.body) ? r.body : r.body?.items;
  if (!Array.isArray(items)) throw new Error('This server did not return a results list.');
  if (cursor && cursor === r.next) throw new Error('The server repeated a results cursor.');
  return {items,next:r.next};
}
export const reduction = {
  acquisitions: (cursor?: string) => resultPage<Acquisition>('/v1/tims/reduction/acquisitions',{},cursor),
  fractions: (selector: Record<string,string>, cursor?: string) => resultPage<FractionReview>('/v1/tims/reduction/fractions',selector,cursor),
  dates: (fraction: string,cursor?: string) => resultPage<DateRevision>('/v1/tims/reduction/date-revisions',{fraction_id:fraction},cursor),
};
/** One read-only bounded POST per 200 details, with partial replies retained.
 * No mutation guard, handoff, outbox or idempotency record is involved. */
export async function dateDetails(ids: string[], publish: (items: DateRevision[]) => void): Promise<string[]> {
  let pending = [...new Set(ids)], notes: string[] = [];
  while (pending.length) {
    const chunk = pending.splice(0,200);
    const start = performance.now(); requestMetrics.count++;
    let reply;
    try { reply = await identity.readPost<{items?:DateRevision[];remaining_ids?:string[];missing_ids?:string[];too_large_ids?:string[]}>('/v1/tims/reduction/date-revisions/details',{ids:chunk}); }
    finally { requestMetrics.milliseconds += performance.now()-start; }
    if (reply.status === 404 || reply.status === 405) { notes.push('Full revision details require a newer server; stored summaries remain visible.'); break; }
    if (reply.status !== 200 && reply.status !== 413) throw new ApiReadError(reply.status,reply.body,apiReplyMessage(reply));
    if(!reply.body||typeof reply.body!=='object'){notes.push('Full revision details are not available in this server response; stored summaries remain visible.');continue;}
    publish(Array.isArray(reply.body.items)?reply.body.items:[]);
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
