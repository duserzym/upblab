import { beforeEach, expect, it, vi } from 'vitest';
const auth = vi.hoisted(() => ({ signedIn: true }));
vi.mock('./identity.svelte',()=>({identity:{get:vi.fn(),target:{server:'https://invented.invalid'},account:{id:'viewer'},revision:0,get signedIn() { return auth.signedIn; }}}));
const {identity}=await import('./identity.svelte');
const {parentSamples,searchSamples}=await import('./sample-discovery-api');
const {requestMetrics}=await import('./review-results-api');
beforeEach(()=>{vi.mocked(identity.get).mockReset();auth.signedIn=true;identity.revision=0;requestMetrics.count=0;requestMetrics.milliseconds=0;});
it('uses exact search q/limit/cursor and parent routes with opaque cursors',async()=>{
  vi.mocked(identity.get).mockResolvedValue({status:200,body:[],nextCursor:'next'});
  expect((await searchSamples(' CeDAR ','opaque +/')).next).toBe('next');
  expect(identity.get).toHaveBeenLastCalledWith('/v1/samples/search?q=CeDAR&limit=100&cursor=opaque+%2B%2F',{signal:undefined});
  await parentSamples({kind:'session',id:'old/session',name:'Old'});
  expect(identity.get).toHaveBeenLastCalledWith('/v1/sessions/old%2Fsession/samples?limit=300',{signal:undefined});
  await parentSamples({kind:'mount',id:'mount',name:'Mount'},'after');
  expect(identity.get).toHaveBeenLastCalledWith('/v1/mounts/mount/samples?limit=300&cursor=after',{signal:undefined});
  expect(requestMetrics.count).toBe(3);expect(requestMetrics.milliseconds).toBeGreaterThanOrEqual(0);
});
it('reports sign-in, status/excerpt and malformed reply errors',async()=>{
  auth.signedIn=false;await expect(searchSamples('x')).rejects.toThrow('Search needs the database — sign in');expect(identity.get).not.toHaveBeenCalled();
  auth.signedIn=true;vi.mocked(identity.get).mockResolvedValue({status:503,body:{detail:'Invented database unavailable'}});
  await expect(searchSamples('x')).rejects.toThrow('503: Invented database unavailable');
  vi.mocked(identity.get).mockResolvedValue({status:200,body:{} as []});await expect(searchSamples('x')).rejects.toThrow('sample list');
});
it('returns saved or mirror data with its offline/read-only marking',async()=>{
  vi.mocked(identity.get).mockResolvedValue({status:200,body:[],cached:{asOf:'2026-12-01',reason:'unreachable'}});
  expect((await searchSamples('x')).notice).toContain('Offline — saved samples from 2026-12-01');
  vi.mocked(identity.get).mockResolvedValue({status:200,body:[],offlineCopy:'Invented mirror'});
  expect((await searchSamples('x')).notice).toBe('Read-only offline copy: Invented mirror');
});
it('rejects identity changes, cancellation, and repeated cursors',async()=>{
  vi.mocked(identity.get).mockImplementationOnce(async()=>{identity.revision++;return {status:200,body:[]};});
  await expect(searchSamples('x')).rejects.toThrow('account or server changed');
  const controller=new AbortController();controller.abort();await expect(searchSamples('x',undefined,controller.signal)).rejects.toThrow();
  vi.mocked(identity.get).mockResolvedValue({status:200,body:[],nextCursor:'same'});await expect(searchSamples('x','same')).rejects.toThrow('repeated');
});
it('measures a 3,000-sample overview: zero previous discovery calls, ten bounded reads, no per-row requests',async()=>{
  vi.mocked(identity.get).mockImplementation(async path=>{const n=Number(new URL(String(path),'https://invented.invalid').searchParams.get('cursor')??0);return {status:200,body:Array.from({length:300},(_,i)=>({id:String(n+i)})),nextCursor:n<2700?String(n+300):undefined};});
  const before={requests:requestMetrics.count,milliseconds:requestMetrics.milliseconds};
  let next:string|undefined,rows=0;
  do {const p=await parentSamples({kind:'session',id:'invented',name:'Invented'},next);rows+=p.items.length;next=p.next??undefined;} while(next);
  expect(rows).toBe(3000);expect(requestMetrics.count).toBe(10);
  console.info('sample-discovery mocked-request-benchmark',JSON.stringify({rows,before,after:{requests:requestMetrics.count,milliseconds:requestMetrics.milliseconds},network:'none; immediate invented replies; previous UI had no discovery endpoint calls'}));
});

it('explains an uncached connection failure as offline/unavailable', async () => {
  vi.mocked(identity.get).mockRejectedValue(new TypeError('Failed to fetch'));
  await expect(searchSamples('cedar')).rejects.toThrow('database is offline or unavailable');
});

it('reads 3,000 search hits with server standard metadata in bounded pages without extra requests', async () => {
  vi.mocked(identity.get).mockImplementation(async path => {
    const params = new URL(String(path),'https://invented.invalid').searchParams;
    expect(params.get('limit')).toBe('100');
    const offset = Number(params.get('cursor') ?? 0);
    return {status:200,body:Array.from({length:100},(_,i) => ({
      id:String(offset+i),name:`Invented ${offset+i}`,material:'rock',minerals:['zircon'],
      is_standard:i===0,reference_materials:i===0?['Invented A','Invented B']:[],
      sessions:[],session_count:0,sessions_remaining:0,mounts:[],mount_count:0,mounts_remaining:0,tims_fraction_count:0,
    })),nextCursor:offset<2900?String(offset+100):undefined};
  });
  let next:string|undefined, rows=0;
  const before={requests:requestMetrics.count,milliseconds:requestMetrics.milliseconds};
  do {
    const p=await searchSamples('invented',next);
    expect(p.items[0]).toMatchObject({is_standard:true,reference_materials:['Invented A','Invented B']});
    expect(p.items[1]).toMatchObject({is_standard:false,reference_materials:[]});
    rows+=p.items.length;next=p.next??undefined;
  } while(next);
  expect(rows).toBe(3000);expect(requestMetrics.count).toBe(30);
  console.info('sample-search mocked-request-benchmark',JSON.stringify({rows,before,after:{requests:requestMetrics.count,milliseconds:requestMetrics.milliseconds},network:'none; immediate invented replies'}));
});
