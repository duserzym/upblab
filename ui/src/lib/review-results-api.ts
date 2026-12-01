import { identity } from './identity.svelte';
import { ApiReadError, apiReplyMessage } from './server-error';
export interface ReadPage<T> {items: T[]; next: string | null}
export const resultScope=()=>JSON.stringify([identity.target?.server,identity.account?.id,identity.revision]);
export const requestMetrics = {count:0, milliseconds:0};
/** Identity supplies account-scoped ETag cache, gzip and connect/stall handling. */
export async function resultRead<T>(path: string, options?: { optional?: boolean }): Promise<{body:T;next:string|null}> {
  const owner=resultScope();
  const start = performance.now(); requestMetrics.count++;
  try {
    const reply = await (options ? identity.get<T>(path, options) : identity.get<T>(path));
    if(owner!==resultScope())throw new Error('The account or server changed during the request.');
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
