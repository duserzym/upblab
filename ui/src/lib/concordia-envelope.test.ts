import {expect,it} from 'vitest';
import reference from './__fixtures__/reference-envelope.json';
import {DECAY_CONSTANTS,envelope,wetherill,teraWasserburg,readableBasis,envelopeForX,decayCaption} from './concordia-envelope';
const near=(a:number,b:number)=>expect(b===0?Math.abs(a-b):Math.abs((a-b)/b)).toBeLessThanOrEqual(1e-9);
it('matches all 5,214 UPbRPy reference coordinates and half-widths at rtol 1e-9',()=>{
  expect(DECAY_CONSTANTS).toEqual(reference.constants);
  for(const [system,data] of Object.entries(reference.systems)){
    for(const row of data.samples){const band=envelope(system,row.tMa,row.tMa+.5,2);const point=system==='wetherill'?wetherill(row.tMa):teraWasserburg(row.tMa);point.forEach((v,i)=>near(v,row.curve[i]));for(const part of ['curve','lower','upper'] as const)band[part][0].forEach((v,i)=>near(v,row[part][i]));}
    for(const grid of [data.dense,data.zoom]){const band=envelope(system,grid.tMinMa,grid.tMaxMa,grid.n);for(let i=0;i<grid.n;i++){const row=grid.points[i];near(band.agesMa[i],row.tMa);for(const part of ['curve','lower','upper'] as const)band[part][i].forEach((v,j)=>near(v,row[part][j]));near((band.upper[i][1]-band.lower[i][1])/4,row.sigmaY);}expect(band.polygon[grid.n]).toEqual(band.lower.at(-1));}
  }
});
it('samples tight visible X ranges and discloses independent 2σ constants',()=>{
  for(const mode of ['wetherill','tw'] as const){const point=mode==='tw'?teraWasserburg(550.15):wetherill(550.15);const band=envelopeForX(mode,[point[0]-.000001,point[0]+.000001])!;expect(band.curve).toHaveLength(1001);expect(band.agesMa.at(-1)!-band.agesMa[0]).toBeLessThan(.1);}
  expect(readableBasis()).toContain('λ238 = 1.55125 × 10⁻¹⁰ yr⁻¹ ± 0.11 % (2σ)');expect(readableBasis()).toContain('held fixed');
  expect(()=>envelope('TW',0,1,2)).toThrow();expect(()=>envelope('bad',1,2,2)).toThrow();
});

it('formats four caption items from the geometry metadata without duplicate constants',()=>{
  const c=decayCaption();expect(c.decays.map(d=>Number(d.mantissa+'e'+d.exponent))).toEqual([DECAY_CONSTANTS.lambda238.value,DECAY_CONSTANTS.lambda235.value]);
  expect(c.decays.map(d=>d.percent)).toEqual(['0.11','0.14']);expect(c.uranium).toBe(String(DECAY_CONSTANTS.u238u235.value));
  expect(c.decays[0].citation).toBe('Jaffey et al. 1971');expect(c.uraniumCitation).toBe('Hiess et al. 2012');expect(readableBasis().split('\n')).toHaveLength(4);
});
