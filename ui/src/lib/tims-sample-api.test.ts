import {it,expect,vi,beforeEach} from 'vitest';
vi.mock('./review-results-api',()=>({resultPage:vi.fn(async()=>({items:Array.from({length:200},(_,i)=>({id:String(i)})),next:'next'}))}));
vi.mock('./tims-reduction-api',()=>({reduction:{fractions:vi.fn(async()=>({items:Array.from({length:200},(_,i)=>({fraction_id:String(i)})),next:'next'}))}}));
import {sampleGrainLinks} from './grain-links-api';
import type {FractionOut} from './tims-api';
import {sampleRequests} from './tims-sample-api';
import {resultPage} from './review-results-api';
import {reduction} from './tims-reduction-api';
beforeEach(()=>vi.clearAllMocks());
it('starts three bounded reads independent of a 5000-row server dataset, no automatic next-page reads',async()=>{
  const start=performance.now();const requests=sampleRequests('sample',{results:null,registry:null,batches:null});
  const pages=await Promise.all(requests.map(([,promise])=>promise));
  expect(resultPage).toHaveBeenCalledTimes(2);expect(reduction.fractions).toHaveBeenCalledTimes(1);expect(pages.every(page=>page.items.length===200)).toBe(true);
  expect(resultPage).toHaveBeenCalledWith('/v1/fractions',{sample:'sample'},undefined);
  console.info(`TIMS sample page: 3 summary requests (plus 1 bulk details request when dated), ${(performance.now()-start).toFixed(2)} ms mocked`);
});
it('loads only unfinished cursors on demand',()=>{
  expect(sampleRequests('sample',{results:null,registry:'opaque',batches:null},true)).toHaveLength(1);
  expect(reduction.fractions).not.toHaveBeenCalled();expect(resultPage).toHaveBeenCalledWith('/v1/fractions',{sample:'sample'},'opaque');
});

it('shares the bounded sample registry with grain colour and trace instead of reading it again',async()=>{
  const requests=sampleRequests('sample',{results:null,registry:null,batches:null});
  const registry=await requests.find(([kind])=>kind==='registry')![1];
  const links=await sampleGrainLinks('sample',undefined,{items:registry.items as FractionOut[],next:registry.next});
  await Promise.all(requests.map(([,read])=>read));
  expect(links.fractions).toBe(registry.items);expect(links.fractionNext).toBe('next');
  expect(vi.mocked(resultPage).mock.calls.filter(([path])=>path==='/v1/fractions')).toHaveLength(1);
  expect(resultPage).toHaveBeenCalledWith('/v1/samples/sample/loose-grains',{},undefined);
  expect(resultPage).toHaveBeenCalledTimes(3);expect(reduction.fractions).toHaveBeenCalledTimes(1);
});
