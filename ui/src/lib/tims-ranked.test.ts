import {describe,it,expect} from 'vitest';
import {rankedDateCells,timsDateAxes,rankedMarks,readEngineMean,matchingMean} from './tims-ranked';
import {normalise} from './review-data';
import type {Revision} from './tims-reduction-api';
const revision=(values:Record<string,unknown>)=>values as Revision;
const row=(id:string,age:number,sample='sample')=>normalise({acquisition_id:id,sample_id:sample,'206Pb/238U date':age,'206Pb/238U date ±':.2});
const mean={date_type:'206Pb/238U',sample_id:'sample',value:123.4,two_sigma:.1,n:1,mswd:.9,included_fraction_ids:['a']};
describe('stored ranked dates',()=>{
  it('keeps stored typed date and its own 2σ, offers only available date axes',()=>{
    const cells=rankedDateCells(revision({date68_ma:'123.4',date68_2s_ma:'.12',date75_ma:124,date75_2s_ma:1,canonical_results:JSON.stringify({'207Pb/206Pb date':null})}));
    const axes=timsDateAxes([normalise({acquisition_id:'a',...cells})]);
    expect(axes.map(a=>a.label)).toEqual(['206Pb/238U','207Pb/235U']);
    expect(cells['206Pb/238U date ±']).toBe(.12);
  });
  it('keeps corrected basis and only scales an explicitly stored 1σ convention',()=>{
    const cells=rankedDateCells(revision({date68_ma:100,date68_2s_ma:.4,settings_canonical_json:'{"th_corrected_dates":true}',canonical_results:JSON.stringify({t68:99,t68_std:.3,t68_Th_corr:100,t68_Th_corr_std:.2,t75_Pa_corr:102,t75_Pa_corr_std:.5,'206Pb/238U date (DS74 common-Pb-corrected)':101,'206Pb/238U date (DS74 common-Pb-corrected) ±':.7})}));
    expect(cells['206Pb/238U date']).toBe(99);
    expect(cells['206Pb/238U date ±']).toBe(.6);
    expect(cells['206Pb/238U (Th-corrected) date ±']).toBe(.4);
    expect(cells['207Pb/235U (Pa-corrected) date ±']).toBe(1);
    expect(cells['206Pb/238U date (DS74 common-Pb-corrected) ±']).toBe(.7);
  });
  it('sorts youngest left including zero, and caps analytical 2σ bars',()=>{
    const marks=rankedMarks([row('b',102),row('a',100),row('zero',0)],'206Pb/238U date');
    expect(marks.map(m=>m.spot.key)).toEqual(['zero','a','b']);
    expect(marks[1].path).toEqual([[2,99.8],[2,100.2]]);
    expect(marks.every(m=>m.errorCaps)).toBe(true);
  });
  it('uses the selected date and uncertainty in point descriptions without changing other plot rows',()=>{
    const original=row('a',100);original.values['207Pb/235U date']=105;original.values['207Pb/235U date ±']=1.5;
    const mark=rankedMarks([original],'207Pb/235U date')[0];
    expect(mark.spot.date).toMatchObject({value:105,two_sigma:1.5,method:'207Pb/235U'});expect(mark.path).toEqual([[1,103.5],[1,106.5]]);expect(original.date).toBeNull();
  });
  it('never invents absent or negative error bars',()=>{
    const spot=row('a',1);spot.values['206Pb/238U date ±']=null;
    expect(rankedMarks([spot],'206Pb/238U date')[0].path).toBeUndefined();
    spot.values['206Pb/238U date ±']=-1;
    expect(rankedMarks([spot],'206Pb/238U date')[0].path).toBeUndefined();
  });
  it('requires complete engine basis and membership, without computing a mean',()=>{
    expect(readEngineMean(mean)).toEqual(mean);
    for(const field of ['date_type','sample_id','n','mswd','two_sigma','included_fraction_ids']){const partial={...mean};delete partial[field as keyof typeof partial];expect(readEngineMean(partial)).toBeNull();}
    expect(readEngineMean({...mean,n:2})).toBeNull();
    expect(readEngineMean({...mean,value:Infinity})).toBeNull();
  });
  it('draws only a matching sample/date interpretation and explicitly marks exclusions',()=>{
    const rows=[row('a',100),row('b',102)];
    expect(matchingMean([mean,mean],'206Pb/238U date',rows)).toEqual(mean);
    expect(matchingMean([mean],'207Pb/235U date',rows)).toBeNull();
    expect(matchingMean([mean],'206Pb/238U date',[...rows,row('c',104,'other')])).toBeNull();
    expect(matchingMean([mean,{...mean,value:100}],'206Pb/238U date',rows)).toBeNull();
    const marks=rankedMarks(rows,'206Pb/238U date',mean);expect(marks[0].dash).toBeUndefined();expect(marks[1].dash).toEqual([4,3]);expect(marks[1].marker).toBe('cross');
  });
});
