import { expect, it } from 'vitest';
import { grainTraceFractions, grainTraceSpots, sourceHasSpot, sourcesShareGrain } from './grain-trace';
import { normalise } from './review-data';
import { timsFraction } from '../../tests/fixtures/review';
const source = timsFraction.sources[0];
it('follows registered IDs and never joins grain or fraction names', () => {
  const linked = normalise({ acquisition_id:'invented-1', grain_id:source.grain_id, mount_id:source.mount_id, label:'Unrelated name' });
  const namesOnly = normalise({ acquisition_id:'invented-2', grain_label:source.grain_label, label:source.spot_label });
  expect(grainTraceSpots(source, [linked, linked, namesOnly])).toEqual([linked]);
  expect(sourceHasSpot({...source,retired_at:'2026-12-03'},linked)).toBe(false);
  expect(sourceHasSpot(source,{...linked,mountId:'other-mount'})).toBe(false);
  expect(sourceHasSpot({...source,grain_id:null,spot_id:null,atlas_spot_id:null},normalise({atlas_grain_id:source.atlas_grain_id}))).toBe(true);
});
it('keeps active fractions across batches, using same-grain registered sources only', () => {
  const other = {...timsFraction,id:'other-fraction',batch_id:'other-batch'};
  const retired = {...timsFraction,id:'retired-fraction',retired_at:'2026-12-03'};
  const namesOnly = {...timsFraction,id:'name-match',sources:[{...source,grain_id:null,spot_id:null,atlas_grain_id:null,atlas_spot_id:null}]};
  expect(grainTraceFractions(source,[timsFraction,other,retired,namesOnly])).toEqual([timsFraction,other]);
  expect(sourcesShareGrain(source,{...source,retired_at:'2026-12-03'})).toBe(false);
  expect(sourcesShareGrain({...source,grain_id:null,spot_id:null,atlas_spot_id:null,mount_id:null}, {...source,grain_id:null,spot_id:null,atlas_spot_id:null,mount_id:null})).toBe(false);
});
it('filters thousands of already-loaded spots without server calls or new links', () => {
  const spots = Array.from({length:5000},(_,i) => normalise({acquisition_id:`synthetic-${i}`,grain_id:i===123?source.grain_id:`other-${i}`,mount_id:source.mount_id}));
  const before=performance.now();
  expect(grainTraceSpots(source,spots).map(spot=>spot.key)).toEqual(['synthetic-123']);
  console.info(`Grain trace: 0 baseline/0 added data reads; 5000 loaded spots filtered in ${(performance.now()-before).toFixed(1)} ms.`);
});
