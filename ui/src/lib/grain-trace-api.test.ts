import { expect,it,vi } from 'vitest';
import { timsFraction } from '../../tests/fixtures/review';
vi.mock('./tims-api',()=>({tims:{grainFractions:vi.fn(async()=>({items:[],nextCursor:'next'})),spotFractions:vi.fn(async()=>({items:[],nextCursor:null}))}}));
const {tims}=await import('./tims-api');
const {grainTraceRegistryPage}=await import('./grain-trace-api');
it('reads one registered grain page across batches, with further pages left to the caller',async()=>{
  const source=timsFraction.sources[0], start=performance.now();vi.clearAllMocks();
  await grainTraceRegistryPage(source);
  expect(tims.grainFractions).toHaveBeenCalledExactlyOnceWith(source.grain_id);
  expect(tims.spotFractions).not.toHaveBeenCalled();
  console.info(`Grain trace registry: baseline 0 reads; first registered-link page 1 bounded read, ${(performance.now()-start).toFixed(1)} ms mocked. Date summaries add one batch read per requested 200 missing dates.`);
});
it('uses registered atlas/spot IDs when needed, and never guesses an identity from a label',async()=>{
  const source={...timsFraction.sources[0],grain_id:null};vi.clearAllMocks();
  await grainTraceRegistryPage(source);expect(tims.grainFractions).toHaveBeenCalledExactlyOnceWith(source.atlas_grain_id,true);
  await grainTraceRegistryPage({...source,atlas_grain_id:null});expect(tims.spotFractions).toHaveBeenCalledExactlyOnceWith(source.spot_id);
  expect(await grainTraceRegistryPage({...source,atlas_grain_id:null,spot_id:null,atlas_spot_id:null})).toBeNull();
  expect(await grainTraceRegistryPage({...source,retired_at:'2026-12-03'})).toBeNull();
});
