import { identity } from './identity.svelte';
import { apiReplyMessage, ApiReadError } from './server-error';
import { requestMetrics, resultScope } from './review-results-api';
export interface PbComposition extends Record<string,unknown> {
  revision_id: string; label: string; method: string; leach_step: string|null; leach_step_ordinal: number|null; created_at: string;
  history?: Record<string,unknown>[];
}
async function read<T>(path:string):Promise<{body:T;next:string|null;cached:boolean}> {
  const owner=resultScope(),start=performance.now();requestMetrics.count++;
  try {
    const r=await identity.get<T>(path);
    if(owner!==resultScope())throw new Error('The account or server changed during the request.');
    if(r.status!==200)throw new ApiReadError(r.status,r.body,apiReplyMessage(r));
    return {body:r.body,next:r.nextCursor??null,cached:!!r.cached || !!r.offlineCopy};
  } finally {requestMetrics.milliseconds+=performance.now()-start;}
}
export async function compositionPage(sample:string,after?:string) {
  const params=new URLSearchParams({sample_id:sample,limit:'100',...(after?{after}:{})});
  const r=await read<PbComposition[]|{items:PbComposition[]}>(`/v1/tims/pb-compositions?${params}`);
  const items=Array.isArray(r.body)?r.body:r.body?.items;
  if(!Array.isArray(items))throw new Error('The server did not return a common Pb composition list.');
  if(after&&after===r.next)throw new Error('The server repeated a common Pb cursor.');
  return {items,next:r.next,cached:r.cached};
}
export const compositionDetail=(id:string)=>read<PbComposition>(`/v1/tims/pb-compositions/${encodeURIComponent(id)}`);
export const sortCompositions=(items:PbComposition[])=>[...new Map(items.map(r=>[r.revision_id,r])).values()].sort((a,b)=>(b.leach_step_ordinal??-Infinity)-(a.leach_step_ordinal??-Infinity)||b.created_at.localeCompare(a.created_at));

type RunReply = Awaited<ReturnType<typeof read<{parameter_document?:Record<string,unknown>}>>>;
interface RunRead { at:number; pending:boolean; promise:Promise<RunReply>; reply?:RunReply }
const runReads = new Map<string,RunRead>();
let runScope = '';
export function clearCommonPbRunCache() { runReads.clear(); runScope=''; }
/** Read only a completed, fresh entry. A cache miss never starts a request. */
export function cachedCommonPbRun(run:string):RunReply|undefined {
  if(resultScope()!==runScope)return undefined;
  const entry=runReads.get(run);
  return entry&&!entry.pending&&Date.now()-entry.at<60_000?entry.reply:undefined;
}
/** Explicit reads share a bounded 60 s cache; identity GET revalidates via ETag. */
export function commonPbRun(run:string,force=false):Promise<RunReply> {
  const owner=resultScope();
  if(owner!==runScope){clearCommonPbRunCache();runScope=owner;}
  const old=runReads.get(run);
  if(old&&(old.pending||!force&&Date.now()-old.at<60_000))return old.promise;
  const entry:RunRead={at:Date.now(),pending:true,promise:undefined!};
  entry.promise=read<{parameter_document?:Record<string,unknown>}>(`/v1/reductions/${encodeURIComponent(run)}`)
    .then(reply=>{entry.at=Date.now();entry.reply=reply;return reply;})
    .catch(error=>{if(runReads.get(run)===entry)runReads.delete(run);throw error;})
    .finally(()=>{entry.pending=false;});
  if(runReads.size>=100)runReads.delete(runReads.keys().next().value!);
  runReads.set(run,entry);
  return entry.promise;
}
