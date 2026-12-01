import {expect,it} from 'vitest';
import {normalise} from './review-data';
import {assignDatasetStyles,datasetRef,datasetColor,okabeIto,parseSpec,buildSpec,newSpec,filteredRows,basisWarnings,compilationCsv,styleDatasetMarks,supportsLevel,levelRows,type Dataset} from './compilation';
const rows=[normalise({acquisition_id:'a',label:'one',preferred_date:550,preferred_date_2e:.1,preferred_date_pass:true,'disc%':2,'206Pb/238U date':550}),normalise({acquisition_id:'b',label:'two',preferred_date:550.1,preferred_date_pass:false,'disc%':3}),normalise({acquisition_id:'c',preferred_date_pass:true,'disc%':-12}),normalise({acquisition_id:'d',preferred_date_pass:true})];
const d=():Dataset=>({ref:datasetRef('laicpms_session','a','Invented session'),rows,basis:{internal_available:true,common_pb:'model A'}});
it('assigns unique reproducible redundant styles using the Okabe–Ito palette',()=>{
  const refs=Array.from({length:30},(_,i)=>datasetRef('laicpms_session',`s${i}`,`Invented ${i}`));
  const a=assignDatasetStyles(refs),b=assignDatasetStyles([...refs].reverse());
  for(const r of a){expect(r.style).toEqual(b.find(v=>v.ref_id===r.ref_id)!.style);expect(okabeIto).toContain(datasetColor(r));}
  expect(assignDatasetStyles(JSON.parse(JSON.stringify(a)))).toEqual(a);
  expect(assignDatasetStyles([...a,datasetRef('tims_date_revision','new','New')]).slice(0,30)).toEqual(a);
});
it('filters accepted/rejected/absolute stored discordance without inventing missing values',()=>{
  const a=d();expect(filteredRows(a).map(r=>r.key)).toEqual(['a']);a.ref.filters.accepted_only=false;a.ref.filters.show_rejected_grey=true;expect(filteredRows(a).map(r=>r.key)).toEqual(['a','b']);a.ref.filters.disc_max_pct=null;expect(filteredRows(a)).toHaveLength(4);
});
it('round trips references and rejects unknown fields or versions without copying results',()=>{
  const spec=buildSpec([d().ref],['sample-a'],newSpec().display);
  expect(parseSpec(JSON.stringify(spec))).toEqual(spec);expect(JSON.stringify(spec)).not.toContain('550');
  expect(()=>parseSpec({...spec,future:{retained:true}})).toThrow('Unknown');expect(()=>parseSpec({...spec,spec_version:2})).toThrow('version');expect(()=>parseSpec({...spec,datasets:[{...d().ref,filters:{}}]})).toThrow();
});
it('warns about differences, missing uncertainty levels and unavailable stored discordance',()=>{
  const a=d(),b=d();b.ref=datasetRef('tims_date_revision','b','Synthetic fraction');b.basis.common_pb='model B';
  const warnings=basisWarnings([a,b],'with_systematics');expect(warnings).toContain('Common Pb differs between datasets.');expect(warnings.some(w=>w.includes('excluded from plots'))).toBe(true);expect(warnings.some(w=>w.includes('without stored discordance'))).toBe(true);
});
it('exports every filtered age including legend-hidden datasets with quoted per-dataset footnotes',()=>{
  const a=d();a.ref.visible=false;a.ref.label='Invented, "quoted"';const csv=compilationCsv([a],'internal');expect(csv).toContain('550');expect(csv).toContain('Invented, ""quoted""');expect(csv).toContain('Common Pb: model A');expect(csv).toContain('errors absolute 2σ');
});
it('does not silently supply a missing systematic uncertainty level',()=>{
  const a=d();expect(styleDatasetMarks([{spot:rows[0],point:[1,2]}],[a])[0].ink).toBe(datasetColor(a.ref));
});
it('keeps filtering linear for thousands of mocked results',()=>{const a=d();a.rows=Array.from({length:5000},(_,i)=>({...rows[0],key:String(i)}));expect(filteredRows(a)).toHaveLength(5000);});
it('excludes unknown acceptance only when the filter explicitly requires it',()=>{const a=d();a.rows=[normalise({acquisition_id:'unknown','disc%':0})];expect(filteredRows(a)).toEqual([]);a.ref.filters.accepted_only=false;expect(filteredRows(a)).toHaveLength(1);});
it('uses one stored uncertainty level for every table, ratio, ranked date and CSV field',()=>{
  const a=d();a.basis.with_systematics_available=true;
  const values:Record<string,number>={'disc%':0,err_corr:.5,err_corr_with_calibration:.6};
  for(const k of ['206Pb/238U','207Pb/235U','207Pb/206Pb'])Object.assign(values,{[k]:.1,[k+'_2e']:.01,[k+'_2e_with_calibration']:.02,[k+' date']:550,[k+' date ±']:.1,[k+' date_with_calibration']:550,[k+' date ±_with_calibration']:.2});
  a.rows=[normalise({...values,acquisition_id:'levels',accepted:true})];
  expect(supportsLevel(a,'with_systematics')).toBe(true);
  const result=levelRows(a,'with_systematics')[0];
  expect(result.date?.two_sigma).toBe(.2);expect(result.values['207Pb/206Pb date ±']).toBe(.2);expect(result.values['207Pb/235U_2e']).toBe(.02);expect(result.values.err_corr).toBe(.6);
  expect(compilationCsv([a],'with_systematics')).toContain('"550","0.2","550","0.2","550","0.2"');
  delete a.rows[0].values['207Pb/235U_2e_with_calibration'];expect(supportsLevel(a,'with_systematics')).toBe(false);expect(levelRows(a,'with_systematics')).toEqual([]);
  a.basis={};expect(supportsLevel(a,'internal')).toBe(false);
});
it('rejects invalid style limits, nonfinite layouts and too many cross-dataset sample references',()=>{
  const s=buildSpec([d().ref],[],newSpec().display);
  expect(()=>parseSpec({...s,datasets:[{...s.datasets[0],style:{color_index:256,marker:'circle',dash:''}}]})).toThrow('style');
  expect(()=>parseSpec({...s,display:{...s.display,panels:{split:Infinity}}})).toThrow('layout');
  expect(()=>parseSpec({...s,datasets:[{...s.datasets[0],sample_ids:Array.from({length:501},(_,i)=>String(i))}]})).toThrow('500');
});
it('keeps 500 saved styles distinct and can append beyond the first style cycle',()=>{
  const refs=assignDatasetStyles(Array.from({length:500},(_,i)=>datasetRef('tims_date_revision',String(i),String(i))));
  expect(new Set(refs.map(r=>`${datasetColor(r)}:${r.style!.marker}:${r.style!.dash}`)).size).toBe(500);
  expect(assignDatasetStyles([...refs,...Array.from({length:200},(_,i)=>datasetRef('tims_date_revision',String(i+500),String(i+500)))]).length).toBe(700);
});
