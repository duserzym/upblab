import {expect,it,vi,beforeEach} from 'vitest';
vi.mock('./identity.svelte',()=>({identity:{get:vi.fn(),readPost:vi.fn(),revision:0,target:{server:'https://synthetic.example'},account:{id:'invented'}}}));
const {identity}=await import('./identity.svelte');
vi.mock('./outbox.svelte',()=>({outbox:{}}));
const {resultPage,resultRead,requestMetrics}=await import('./review-results-api');
const {dateDetails}=await import('./tims-reduction-api');
beforeEach(()=>{identity.revision=0;vi.mocked(identity.get).mockReset();vi.mocked(identity.readPost).mockReset();requestMetrics.count=0;requestMetrics.milliseconds=0;});
it('loads a bounded page immediately, never automatically walking thousands of rows',async()=>{vi.mocked(identity.get).mockResolvedValue({status:200,body:Array.from({length:200},(_,id)=>({id})),nextCursor:'opaque'});const p=await resultPage('/v1/tims/reduction/acquisitions');expect(p.items).toHaveLength(200);expect(p.next).toBe('opaque');expect(identity.get).toHaveBeenCalledTimes(1);expect(identity.get).toHaveBeenCalledWith('/v1/tims/reduction/acquisitions?limit=200');});
it('batches 3,000 revision reads in 15 requests instead of one per fraction',async()=>{vi.mocked(identity.readPost).mockImplementation(async(_p,b)=>({status:200,body:{items:b.ids.map(id=>({id,fraction_id:id,is_current:true,ever_approved:true,created_by_name:'Invented'})),remaining_ids:[],missing_ids:[],too_large_ids:[]}}));let count=0;await dateDetails(Array.from({length:3000},(_,i)=>String(i)),items=>count+=items.length);expect(count).toBe(3000);expect(requestMetrics.count).toBe(15);expect(requestMetrics.milliseconds).toBeGreaterThanOrEqual(0);});
it('retains partial details and retries only remaining IDs',async()=>{vi.mocked(identity.readPost).mockResolvedValueOnce({status:200,body:{items:[{id:'a',is_current:true,ever_approved:true,created_by_name:'Invented'}],remaining_ids:['b']}}).mockResolvedValueOnce({status:200,body:{items:[{id:'b',is_current:true,ever_approved:true,created_by_name:'Invented'}],missing_ids:[],remaining_ids:[]}});const ids:string[]=[];await dateDetails(['a','b'],items=>ids.push(...items.map(i=>i.id)));expect(ids).toEqual(['a','b']);expect(identity.readPost).toHaveBeenLastCalledWith('/v1/tims/reduction/date-revisions/details',{ids:['b']});});
it('uses summary fallback on 404 and preserves status on other failures',async()=>{vi.mocked(identity.readPost).mockResolvedValue({status:404,body:{}});expect(await dateDetails(['a'],()=>{})).toEqual([expect.stringContaining('newer server')]);vi.mocked(identity.get).mockResolvedValue({status:403,body:{detail:'Restricted synthetic lab'}});await expect(resultPage('/v1/tims/reduction/acquisitions')).rejects.toThrow('403: Restricted');});
it('measures mocked one-detail-per-row versus bounded bulk request counts and elapsed time',async()=>{
  const ids=Array.from({length:3000},(_,i)=>String(i));
  vi.mocked(identity.get).mockResolvedValue({status:200,body:{}});
  const beforeStart=performance.now();for(const id of ids)await resultRead(`/v1/tims/reduction/date-revisions/${id}`);
  const before={requests:requestMetrics.count,elapsed_ms:performance.now()-beforeStart};requestMetrics.count=0;requestMetrics.milliseconds=0;
  vi.mocked(identity.readPost).mockImplementation(async(_p,b)=>({status:200,body:{items:b.ids.map(id=>({id,fraction_id:id,is_current:true,ever_approved:true,created_by_name:'Invented'})),remaining_ids:[]}}));
  const afterStart=performance.now();await dateDetails(ids,()=>{});const after={requests:requestMetrics.count,elapsed_ms:performance.now()-afterStart};
  expect(before.requests).toBe(3000);expect(after.requests).toBe(15);
  console.info('review5b mocked-request-benchmark',JSON.stringify({rows:ids.length,before,after,network:'none; immediate synthetic replies; baseline is a modeled per-row design'}));
});

it('handles a bulk 413 too-large item without repeating it or hiding the summary fallback',async()=>{
 vi.mocked(identity.readPost).mockResolvedValue({status:413,body:{code:'too_large',detail:'Synthetic bound exceeds 16 MiB',max_response_bytes:16777216,too_large_ids:['huge'],remaining_ids:[],missing_ids:[]}});
 const publish=vi.fn();const notes=await dateDetails(['huge'],publish);
 expect(identity.readPost).toHaveBeenCalledTimes(1);expect(publish).toHaveBeenCalledWith([]);
 expect(notes).toEqual([expect.stringContaining('summary values are shown')]);
});
it('retains successful partial items and splits a defensive 413 without re-fetching successes',async()=>{
 const item=(id:string)=>({id,is_current:true,ever_approved:true,created_by_name:'Invented'});
 vi.mocked(identity.readPost)
  .mockResolvedValueOnce({status:200,body:{items:[item('a')],remaining_ids:['b','c']}})
  .mockResolvedValueOnce({status:413,body:{code:'too_large',detail:'Synthetic serialization exceeds 16 MiB',max_response_bytes:16777216}})
  .mockResolvedValueOnce({status:200,body:{items:[item('b')],remaining_ids:[]}})
  .mockResolvedValueOnce({status:200,body:{items:[item('c')],remaining_ids:[]}});
 const ids:string[]=[];await dateDetails(['a','b','c'],items=>ids.push(...items.map(i=>i.id)));
 expect(ids).toEqual(['a','b','c']);expect(vi.mocked(identity.readPost).mock.calls.map(([,body])=>body.ids)).toEqual([['a','b','c'],['b','c'],['b'],['c']]);
});
it('rejects generic and bulk replies after identity changes before publishing any stale detail',async()=>{
 vi.mocked(identity.get).mockImplementationOnce(async()=>{identity.revision++;return {status:200,body:[]};});
 await expect(resultPage('/v1/tims/reduction/acquisitions')).rejects.toThrow('account or server changed');
 const publish=vi.fn();vi.mocked(identity.readPost).mockImplementationOnce(async()=>{identity.revision++;return {status:200,body:{items:[{id:'private'}]}};});
 await expect(dateDetails(['private'],publish)).rejects.toThrow('account or server changed');expect(publish).not.toHaveBeenCalled();
});
