import {beforeEach,expect,it,vi} from 'vitest';
vi.mock('./identity.svelte',()=>({identity:{get:vi.fn(),target:{server:'https://invented.invalid'},account:{id:'invented'},revision:0}}));
import {identity} from './identity.svelte';
import {compositionPage,compositionDetail,sortCompositions,commonPbRun,cachedCommonPbRun,clearCommonPbRunCache} from './common-pb-api';
import {requestMetrics} from './review-results-api';
beforeEach(()=>{vi.restoreAllMocks();clearCommonPbRunCache();vi.mocked(identity.get).mockReset();identity.revision=0;requestMetrics.count=requestMetrics.milliseconds=0;});
it('publishes the first page and follows an opaque cursor only on demand, with no per-row reads',async()=>{vi.mocked(identity.get).mockResolvedValue({status:200,body:[{revision_id:'r'}],nextCursor:'opaque/?after'});const p=await compositionPage('sample/a');expect(p.items).toHaveLength(1);expect(identity.get).toHaveBeenCalledTimes(1);expect(identity.get).toHaveBeenCalledWith('/v1/tims/pb-compositions?sample_id=sample%2Fa&limit=100');vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:[],nextCursor:undefined});await compositionPage('sample/a',p.next!);expect(identity.get).toHaveBeenLastCalledWith('/v1/tims/pb-compositions?sample_id=sample%2Fa&limit=100&after=opaque%2F%3Fafter');});
it('details are an explicit separate read and cached status is retained',async()=>{vi.mocked(identity.get).mockResolvedValue({status:200,body:{revision_id:'r',history:[]},cached:{reason:'unreachable',asOf:'2026-12-02'}});expect((await compositionDetail('r/a')).cached).toBe(true);expect(identity.get).toHaveBeenLastCalledWith('/v1/tims/pb-compositions/r%2Fa');});
it('rejects malformed pages, repeated cursors, status errors and stale identities',async()=>{vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:{}}).mockResolvedValueOnce({status:200,body:[],nextCursor:'same'}).mockResolvedValueOnce({status:403,body:{detail:'Synthetic restriction'}});await expect(compositionPage('s')).rejects.toThrow('composition list');await expect(compositionPage('s','same')).rejects.toThrow('repeated');await expect(compositionPage('s')).rejects.toThrow('403: Synthetic restriction');vi.mocked(identity.get).mockImplementationOnce(async()=>{identity.revision++;return{status:200,body:[]};});await expect(compositionPage('s')).rejects.toThrow('account or server changed');});
it('sorts highest leach ordinal, then newest; deduplicates revisions',()=>{const rows=[{revision_id:'a',leach_step_ordinal:null,created_at:'2026-12-02'},{revision_id:'b',leach_step_ordinal:4,created_at:'2026-12-01'},{revision_id:'c',leach_step_ordinal:4,created_at:'2026-12-02'}] as never[];expect(sortCompositions([...rows,rows[0]]).map(r=>r.revision_id)).toEqual(['c','b','a']);});
it('measures a modeled eager/per-row baseline against 3,000 invented records paged on demand',async()=>{
 const rows=Array.from({length:3000},(_,i)=>({revision_id:`invented-${i}`}));
 vi.mocked(identity.get).mockImplementation(async(path)=>{const u=new URL(path,'https://invented.invalid');const start=Number(u.searchParams.get('after')??0);return{status:200,body:rows.slice(start,start+100),nextCursor:start+100<rows.length?String(start+100):undefined};});
 const beforeStart=performance.now();for(const row of rows)await identity.get(`/v1/tims/pb-compositions/${row.revision_id}`);const modeledPerRow={requests:3000,elapsed_ms:performance.now()-beforeStart};const before={requests:0,elapsed_ms:0,note:'feature absent before this change'};vi.mocked(identity.get).mockClear();
 const firstStart=performance.now(),first=await compositionPage('synthetic');const firstPage={requests:requestMetrics.count,elapsed_ms:performance.now()-firstStart};expect(first.items).toHaveLength(100);expect(firstPage.requests).toBe(1);
 let next=first.next,count=first.items.length;const allStart=performance.now();while(next){const p=await compositionPage('synthetic',next);count+=p.items.length;next=p.next;}
 const after={requests:requestMetrics.count,elapsed_ms:firstPage.elapsed_ms+performance.now()-allStart};expect(count).toBe(3000);expect(after.requests).toBe(30);
 console.info('common-pb mocked-request-benchmark',JSON.stringify({rows:count,before,firstPage,after,modeledPerRow,network:'none; immediate synthetic replies; modeled eager per-row baseline (feature previously absent)'}));
});
it('reads the selected immutable run settings once, rather than one request per result',async()=>{const {commonPbRun}=await import('./common-pb-api');vi.mocked(identity.get).mockResolvedValue({status:200,body:{parameter_document:{decision:{common_pb_method:'207'}}}});expect((await commonPbRun('invented-run')).body.parameter_document).toEqual({decision:{common_pb_method:'207'}});expect(identity.get).toHaveBeenCalledTimes(1);expect(identity.get).toHaveBeenCalledWith('/v1/reductions/invented-run');});
it('shares pending run reads across views, caches for 60 seconds and allows explicit revalidation',async()=>{
 const now=vi.spyOn(Date,'now').mockReturnValue(1000);
 vi.mocked(identity.get).mockResolvedValue({status:200,body:{parameter_document:{}}});
 const first=commonPbRun('invented-cache-run'),second=commonPbRun('invented-cache-run');
 expect(second).toBe(first);await first;
 now.mockReturnValue(60_999);await commonPbRun('invented-cache-run');expect(identity.get).toHaveBeenCalledTimes(1);
 now.mockReturnValue(61_000);await commonPbRun('invented-cache-run');expect(identity.get).toHaveBeenCalledTimes(2);
 await commonPbRun('invented-cache-run',true);expect(identity.get).toHaveBeenCalledTimes(3);
});
it('does not retain failed reads or share run settings after a scope change or sign-out cache clear',async()=>{
 vi.mocked(identity.get).mockResolvedValueOnce({status:503,body:{detail:'Synthetic stall'}}).mockResolvedValue({status:200,body:{parameter_document:{}}});
 await expect(commonPbRun('invented-scope-run')).rejects.toThrow('503: Synthetic stall');
 await commonPbRun('invented-scope-run');identity.revision++;
 await commonPbRun('invented-scope-run');clearCommonPbRunCache();await commonPbRun('invented-scope-run');
 expect(identity.get).toHaveBeenCalledTimes(4);
});
it('rejects an old pending scope without evicting the new scope reply',async()=>{
 let finish!:(reply:never)=>void;
 vi.mocked(identity.get).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue({status:200,body:{parameter_document:{}}});
 const old=commonPbRun('invented-race-run');const rejected=expect(old).rejects.toThrow('account or server changed');
 identity.revision++;await commonPbRun('invented-race-run');finish({status:200,body:{}} as never);await rejected;
 await commonPbRun('invented-race-run');expect(identity.get).toHaveBeenCalledTimes(2);
});
it('peeks only completed fresh run replies without fetching or waiting on pending reads',async()=>{
 const now=vi.spyOn(Date,'now').mockReturnValue(1000);
 expect(cachedCommonPbRun('invented-peek')).toBeUndefined();
 expect(identity.get).not.toHaveBeenCalled();
 let finish!:(reply:never)=>void;
 vi.mocked(identity.get).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 const pending=commonPbRun('invented-peek');
 expect(cachedCommonPbRun('invented-peek')).toBeUndefined();
 finish({status:200,body:{parameter_document:{decision:{common_pb_method:'207'}}}} as never);
 await pending;
 expect(cachedCommonPbRun('invented-peek')?.body.parameter_document).toEqual({decision:{common_pb_method:'207'}});
 now.mockReturnValue(60_999);expect(cachedCommonPbRun('invented-peek')).toBeDefined();
 now.mockReturnValue(61_000);expect(cachedCommonPbRun('invented-peek')).toBeUndefined();
 now.mockReturnValue(1000);identity.revision++;
 expect(cachedCommonPbRun('invented-peek')).toBeUndefined();
 expect(identity.get).toHaveBeenCalledTimes(1);
 clearCommonPbRunCache();expect(cachedCommonPbRun('invented-peek')).toBeUndefined();
});
