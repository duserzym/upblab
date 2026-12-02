import {expect,it,vi} from 'vitest';
vi.mock('./identity.svelte',()=>({identity:{}}));
vi.mock('./outbox.svelte',()=>({outbox:{}}));
vi.mock('./tims-rights.svelte',()=>({timsRights:{}}));
vi.mock('./oversight.svelte',()=>({oversight:{}}));
import {blankHistory,blankStat} from '../../tests/fixtures/tims-blanks';
import {excludedUses,plottedUses,historyMarks,valueLabel,revisionLabel,statisticPlot,statSummary,dayLabel,dayValue} from './tims-blank-display';
it('keeps excluded and unknown uses off the plot, preserves stale assertions and stored sigma bars',()=>{
  expect(plottedUses(blankHistory).map(r=>r.row_id)).toEqual(['invented-blank-observation','invented-measured','invented-assumption','invented-stale']);
  expect(excludedUses(blankHistory).map(r=>r.row_id)).toEqual(['invented-apatite','invented-unknown','invented-missing']);
  const marks=historyMarks(blankHistory,'invented-lab-blank');expect(marks).toHaveLength(4);
  expect(marks[1].marker).toBe('square');expect(marks[1].boxed).toBe(true);expect(marks[1].path?.map(p=>p?.[1])).toEqual([0.18000000000000002,0.22]);
  expect(marks[3].marker).toBe('cross');expect(revisionLabel(blankHistory[3])).toContain('stale');expect(marks[1].spot.sampleName).toContain('(2σ)');
});
it('displays missing, zero and sigma bases without inventing uncertainties',()=>{
  expect(valueLabel('0','0',2)).toBe('0 ± 0 pg (2σ)');expect(valueLabel('0.2',null,null)).toContain('uncertainty not recorded');expect(valueLabel(null,null,null)).toBe('Not recorded');
  expect(dayLabel(dayValue('2026-01-20'))).toBe('2026-01-20');
});
it('draws precisely the server means, SD band and weighted uncertainty without recomputing averages',()=>{
  const r=blankStat({mean_pg:'123',sd_pg:'7',weighted_mean_pg:'99',weighted_uncertainty_pg:'3'}),copy=structuredClone(r);
  const plot=statisticPlot([r],()=> 'invented-color');expect(plot.marks.map(m=>m.point?.[1])).toEqual([123,99]);expect(plot.bands[0].upper).toHaveLength(2);expect(plot.bands[0].upper[0]?.[1]).toBe(130);expect(plot.bands[0].lower[0]?.[1]).toBe(116);
  expect(plot.marks[1].path?.map(p=>p?.[1])).toEqual([96,102]);expect(r).toEqual(copy);expect(statSummary(r)).toContain('Reduction: 1. Measured: 1. Assumed: 1');expect(statSummary(r)).toContain('Zero uncertainty: 1');expect(plot.marks[0].spot.sampleName).toContain('Assertions: 3');
});
it('keeps null-bin gaps and null uncertainty instead of drawing invented values',()=>{
  const rows=[blankStat(),blankStat({bin_key:'missing',bin_date:'2026-02-01',mean_pg:null,sd_pg:null,weighted_mean_pg:null,weighted_uncertainty_pg:null,weighted_uncertainty_sigma:null}),blankStat({bin_key:'later',bin_date:'2026-03-01',weighted_mean_pg:null,weighted_uncertainty_pg:null,weighted_uncertainty_sigma:null})];
  const plot=statisticPlot(rows,()=> '#4477aa');expect(plot.bands[0].upper[1]).toBeNull();expect(plot.marks.at(-1)?.path).toBeUndefined();expect(plot.marks).toHaveLength(3);
});
it('fits every source, stored uncertainty endpoint and aggregate band with room for rings in narrow and wide panes',async()=>{
  const {markBounds,padBoundsForPixels}=await import('../components/review/plot-bounds');
  for(const rows of [[blankStat()], [blankStat(),blankStat({bin_key:'later',bin_date:'2026-04-01',mean_pg:'0.5',sd_pg:'0.4',weighted_mean_pg:'0.2',weighted_uncertainty_pg:'0.3',set_key:'another-set'})]]){
    const aggregate=statisticPlot(rows,()=> '#4477aa');
    for(const {marks,bands} of [{marks:historyMarks(blankHistory),bands:[]},aggregate])for(const width of [95,500,1900]){
      const fitted=padBoundsForPixels(markBounds(marks,bands,false,false),width,280,16);
      const all=[...marks.flatMap(m=>[m.point,...(m.path??[])]),...bands.flatMap(b=>[...b.upper,...b.lower])].filter(p=>p!=null);
      for(const p of all){
        const x=(p[0]-fitted.x[0])/(fitted.x[1]-fitted.x[0])*width,y=(p[1]-fitted.y[0])/(fitted.y[1]-fitted.y[0])*280;
        expect(x).toBeGreaterThanOrEqual(16);expect(x).toBeLessThanOrEqual(width-16);
        expect(y).toBeGreaterThanOrEqual(16);expect(y).toBeLessThanOrEqual(264);
      }
    }
  }
});
