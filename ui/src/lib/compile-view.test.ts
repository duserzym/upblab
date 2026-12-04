import { expect, it } from 'vitest';
import { readTimsGrains, writeTimsGrains, timsDatedView, timsViewCounts, visibleGrainStyles, labelCompileRows, compileViewRows, linkedLaserFilterNotes, markLinkedLaserFilters } from './compile-view';
import { datasetRef, buildSpec, newSpec, compilationCsv, filteredRows, styleDatasetMarks, type Dataset } from './compilation';
import { normalise } from './review-data';
import { grainMarks } from './grain-colour';
import { seriesColors } from './chart-colors';
const row = (key:string, grain:string|null) => normalise({acquisition_id:key,grain_id:grain,grain_label:grain,mount_id:'invented-mount',mount_label:'Invented mount',sample_name:'sample-id','206Pb/238U date':550});
const dataset = (kind:'tims_date_revision'|'tims_run'|'laicpms_session', id:string, grains:(string|null)[]):Dataset => ({ref:datasetRef(kind,id,id,['sample-id']),fractionId:kind.startsWith('tims')?id:undefined,rows:grains.map((grain,i)=>row(`${id}-${i}`,grain)),basis:{internal_available:true}});
it('parses only the current boolean viewer setting and round trips both choices',()=>{
 for(const value of [undefined,'','{','true','{"version":2,"on":true}','{"version":1,"on":"true"}','{"version":1,"on":1}','null'])expect(readTimsGrains(value)).toBe(false);
 expect(readTimsGrains(writeTimsGrains(true))).toBe(true);expect(readTimsGrains(writeTimsGrains(false))).toBe(false);
});
it('keeps linked included laser spots and date revision rows; omits undated, unlinked and laser-only rows',()=>{
 const laser=dataset('laicpms_session','laser',['g1','g1','g2','g2','laser-only',null]);
 const dated=dataset('tims_date_revision','dated',['g1','g2',null]);
 // A registered fraction with a ratio/run but no date revision must never qualify.
 const undated=dataset('tims_run','undated',['g1','undated-grain']);
 const excluded=dataset('tims_date_revision','excluded',['laser-only']);
 const included=[laser,dated,undated],snapshot=JSON.stringify(included);
 const view=timsDatedView(included,included,true);
 expect(view.map(d=>[d.ref.ref_id,d.rows.length])).toEqual([['laser',4],['dated',2]]);
 expect(timsViewCounts(view)).toEqual({grains:2,laser:4,fractions:1});
 expect(view.flatMap(d=>d.rows.map(r=>r.grainId))).not.toContain('laser-only');
 expect(timsDatedView([laser,excluded],[laser],true)[0].rows.map(r=>r.grainId)).toEqual(['laser-only']);
 expect(timsDatedView(included,included,false)).toEqual(included);
 expect(JSON.stringify(included)).toBe(snapshot);
});
it('date-row presence qualifies regardless of approval, numeric dates and source visibility',()=>{
 const laser=dataset('laicpms_session','laser',['g1']);
 const revision=dataset('tims_date_revision','draft',['g1']);revision.rows[0].date=null;revision.ref.visible=false;
 expect(timsDatedView([laser,revision],[laser],true)[0].rows).toHaveLength(1);
 expect(timsDatedView([laser],[laser],true)).toEqual([]);
});
it('gives visible grains unique palette colours shared by laser and TIMS and no hidden allocations',()=>{
 const rows=Array.from({length:seriesColors.length},(_,i)=>row(`la${i}`,`g${i}`));
 const styles=visibleGrainStyles(rows),marks=grainMarks(rows.map(spot=>({spot})),styles);
 expect(new Set(marks.map(m=>m.ink)).size).toBe(seriesColors.length);
 const one=visibleGrainStyles([rows.at(-1)!]);expect(one.size).toBe(1);expect(one.get(rows.at(-1)!.grainId!)!.ink).toBe(seriesColors[0]);
 const shared=grainMarks([{spot:rows[0]},{spot:{...rows[0],key:'tims'}}],styles);
 expect(shared[0].ink).toBe(shared[1].ink);
});
it('keeps the exact compilation spec and CSV unchanged after either view and palette operation',()=>{
 const included=[dataset('laicpms_session','laser',['g1','laser-only']),dataset('tims_date_revision','date',['g1'])];
 const spec=()=>JSON.stringify(buildSpec(included.map(d=>d.ref),['sample-id'],newSpec().display));
 const csv=()=>compilationCsv(included,'internal');const before={spec:spec(),csv:csv()};
 for(const on of [true,false,true]){const visible=timsDatedView(included,included,on);visibleGrainStyles(visible.flatMap(d=>d.rows));expect({spec:spec(),csv:csv()}).toEqual(before);}
});
it('restores presentation labels independently of list arrival and keeps stored values intact',()=>{
 const original=row('a','g1');original.mountLabel=null;
 const restored=labelCompileRows([original],{'sample-id':'Named sample'},{'invented-mount':'Named mount'},'sample-id')[0];
 expect(restored.sampleName).toBe('Named sample');expect(restored.mountLabel).toBe('Named mount');expect(restored.values).toBe(original.values);
 expect(original.sampleName).toBe('sample-id');expect(original.mountLabel).toBeNull();
});

it('shows all linked laser rows only in the focused view and marks exact source-filter reasons',()=>{
 const laser=dataset('laicpms_session','laser',['g1','g1','g1','g1']);
 laser.rows=laser.rows.map((r,i)=>({...r,values:{...r.values,accepted:i===0||i===3,'disc%':i===2?11:i===3?null:1}}));
 const before=JSON.stringify(laser),spec=JSON.stringify(buildSpec([laser.ref],['sample-id'],newSpec().display)),csv=compilationCsv([laser],'internal');
 expect(filteredRows(laser)).toHaveLength(1);
 const notes=linkedLaserFilterNotes([laser]);
 expect([...notes.values()]).toEqual(['Hidden by dataset filter: not accepted','Hidden by dataset filter: not accepted; |disc| > 10 %','Hidden by dataset filter: discordance not recorded']);
 expect(compileViewRows(laser,'internal',false)).toHaveLength(1);
 const rows=compileViewRows(laser,'internal',true);expect(rows).toHaveLength(4);
 const styles=visibleGrainStyles(rows);
 const marked=markLinkedLaserFilters(grainMarks(styleDatasetMarks(rows.map(spot=>({spot,point:[1,2]})),[laser]).map(m=>({...m,ink:undefined})),styles),notes);
 const rendered=grainMarks(marked,styles);
 expect(new Set(rendered.map(m=>m.ink)).size).toBe(1);
 expect(rendered[0].dash).toEqual([]);expect(rendered[0].filterNote).toBeUndefined();
 for(const m of rendered.slice(1)){expect(m.dash).toEqual([4,3]);expect(m.ellipseFillOpacity).toBe(.025);expect(m.markerFillOpacity).toBe(.2);expect(m.filterNote).toBe(notes.get(m.spot.key));}
 expect(JSON.stringify(laser)).toBe(before);expect(JSON.stringify(buildSpec([laser.ref],['sample-id'],newSpec().display))).toBe(spec);expect(compilationCsv([laser],'internal')).toBe(csv);
 const dated=dataset('tims_date_revision','date',['g1']);dated.rows[0].values.accepted=false;dated.ref.filters.show_rejected_grey=false;
 expect(compileViewRows(dated,'internal',true)).toEqual([]);expect(linkedLaserFilterNotes([dated]).size).toBe(0);
});
