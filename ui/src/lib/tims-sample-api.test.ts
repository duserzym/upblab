import {it,expect,vi,beforeEach} from 'vitest';
vi.mock('./review-results-api',()=>({resultPage:vi.fn(async()=>({items:Array.from({length:200},(_,i)=>({id:String(i)})),next:'next'}))}));
vi.mock('./tims-reduction-api',()=>({reduction:{fractions:vi.fn(async()=>({items:Array.from({length:200},(_,i)=>({fraction_id:String(i)})),next:'next'}))}}));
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
