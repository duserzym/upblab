import { expect, it } from 'vitest';
import { dates, reviewBatch } from '../../../tests/fixtures/review5b';
import { timsSpot, timsTwPolygon } from '../../lib/tims-review';
import { ratioMarks } from './plot-data';
import { markBounds } from './plot-bounds';
import { mainClusterBounds } from './concordia-framing';
import { concordiaLabels, type ConcordiaMode } from '../../lib/concordia';
import { envelopeForX } from '../../lib/concordia-envelope';
import { ellipseExtents } from '../../lib/concordia-geometry';

it.each(['wetherill','tw'] as ConcordiaMode[])('contains every main-cluster 2σ extent and both band edges in %s', mode=>{
  const rows=dates.map((d,i)=>timsSpot(d,reviewBatch.fractions[i]));
  const marks=ratioMarks(rows,mode).map(m=>mode==='tw'?{...m,ellipse:undefined,polygon:timsTwPolygon(m.spot)}:m);
  const fit=mainClusterBounds(marks,mode,false)!,band=mainClusterBounds(marks,mode,true)!;
  for(const m of marks.slice(0,8))for(const p of m.ellipse?ellipseExtents(m.ellipse):m.polygon!)for(const [i,axis] of ['x','y'].entries()){
    expect(fit[axis as 'x'|'y'][0]).toBeLessThan(p[i]);expect(fit[axis as 'x'|'y'][1]).toBeGreaterThan(p[i]);
  }
  const envelope=envelopeForX(mode,fit.x)!;
  for(const p of [...envelope.upper,...envelope.lower]){expect(band.y[0]).toBeLessThan(p[1]);expect(band.y[1]).toBeGreaterThan(p[1]);}
  expect(band.x[1]-band.x[0]).toBeGreaterThan((fit.x[1]-fit.x[0])*3);
  const labels=concordiaLabels(band.x,band.y,mode,.5e6);
  expect(labels.length).toBeGreaterThanOrEqual(3);
  expect(labels[1].age-labels[0].age).toBeGreaterThanOrEqual(.5e6);
  const unflagged=marks.map(m=>({...m,spot:{...m.spot,values:{...m.spot.values,outlier:null}}}));
  expect(mainClusterBounds(unflagged,mode,false)).toEqual(markBounds(unflagged,[],false,false,undefined,true));
  // Keep the approved default TIMS view.
  expect(markBounds(marks,[],false,false,undefined,true)).toEqual(markBounds(marks,[],false,false));
});
it('fits full ellipses even when they exceed the spread of the centres',()=>{
  const marks=ratioMarks(dates.slice(0,2).map(d=>timsSpot(d)),'wetherill');
  const full=markBounds(marks,[],false,false,undefined,true);
  for(const m of marks)for(const p of ellipseExtents(m.ellipse!)){
    expect(p[0]).toBeGreaterThan(full.x[0]);expect(p[0]).toBeLessThan(full.x[1]);expect(p[1]).toBeGreaterThan(full.y[0]);expect(p[1]).toBeLessThan(full.y[1]);
  }
});
