import { expect, it, vi } from 'vitest';
vi.mock('./tims-reduction-api',()=>({reduction:{fractions:vi.fn(async()=>({items:[],next:null}))}}));
const { reduction } = await import('./tims-reduction-api');
const { grainTraceDatePage } = await import('./grain-trace-dates');
it('reads one batch of 200 among thousands, and only another page on demand',async()=>{
  vi.mocked(reduction.fractions).mockClear();
  const ids=Array.from({length:5000},(_,i)=>`invented-${i}`),start=performance.now();
  await grainTraceDatePage(ids);
  expect(reduction.fractions).toHaveBeenCalledExactlyOnceWith({fraction_ids:ids.slice(0,200).join(',')},undefined);
  await grainTraceDatePage(ids.slice(200));
  expect(reduction.fractions).toHaveBeenCalledTimes(2);
  expect(vi.mocked(reduction.fractions).mock.calls[1][0].fraction_ids.split(',')).toHaveLength(200);
  console.info(`Grain trace dates: baseline 0 reads; first group 1 read; explicit second group 2 reads total for 5000 linked IDs, ${(performance.now()-start).toFixed(1)} ms mocked elapsed.`);
});
it('deduplicates registered IDs and refuses an empty selection',()=>{
  vi.mocked(reduction.fractions).mockClear();
  grainTraceDatePage(['a','a','b'],'cursor');
  expect(reduction.fractions).toHaveBeenCalledExactlyOnceWith({fraction_ids:'a,b'},'cursor');
  expect(()=>grainTraceDatePage([])).toThrow('registered fraction');
});
