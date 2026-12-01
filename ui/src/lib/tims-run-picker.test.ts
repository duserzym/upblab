import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./tims-reduction-api',()=>({reduction:{runSummaries:vi.fn(),runs:vi.fn()}}));
import { reduction, type RunSummary } from './tims-reduction-api';
import { runPage } from './tims-run-picker';
beforeEach(()=>vi.resetAllMocks());
const summary=(i:number)=>({id:`invented-${i}`,analysis_date:'2026-11-30',instrument:'Invented TIMS',fraction_count:2000}) as RunSummary;
it('loads only the requested newest-first summary page, preserving search and opaque cursor',async()=>{
  const rows=Array.from({length:4000},(_,i)=>summary(i));
  vi.mocked(reduction.runSummaries).mockImplementation(async(q,cursor)=>{
    expect(q).toBe('Invented');const offset=Number(cursor??0);
    return {items:rows.slice(offset,offset+200),next:offset<3800?String(offset+200):null};
  });
  const start=performance.now();let result=await runPage('Invented');
  expect(result.kind).toBe('summary');expect(result.page.items).toEqual(rows.slice(0,200));
  expect(reduction.runSummaries).toHaveBeenCalledTimes(1);expect(reduction.runs).not.toHaveBeenCalled();
  while(result.page.next)result=await runPage('Invented',result.page.next);
  expect(reduction.runSummaries).toHaveBeenCalledTimes(20);
  console.info(`Run summaries: 4000 mocked rows / 20 requests in ${(performance.now()-start).toFixed(2)} ms; first 200 rows use 1 request. Legacy probe + first page uses 2 requests.`);
});
for(const status of [404,405])it(`falls back on ${status}, then pages the legacy catalog without probing per page`,async()=>{
  vi.mocked(reduction.runSummaries).mockRejectedValue({status});
  vi.mocked(reduction.runs).mockResolvedValue({items:[],next:'opaque&cursor'});
  expect((await runPage('search')).kind).toBe('legacy');
  await runPage('search','opaque&cursor',true);
  expect(reduction.runSummaries).toHaveBeenCalledTimes(1);
  expect(reduction.runs).toHaveBeenLastCalledWith('opaque&cursor');
});
for(const status of [401,403,500])it(`keeps ${status} visible without a legacy read`,async()=>{
  vi.mocked(reduction.runSummaries).mockRejectedValue({status});
  await expect(runPage('')).rejects.toEqual({status});expect(reduction.runs).not.toHaveBeenCalled();
});
