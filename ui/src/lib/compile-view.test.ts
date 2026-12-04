import { expect, it } from 'vitest';
import { rememberedSourceRefs, compileFitKeys, readTimsGrains, writeTimsGrains, timsDatedView, timsViewCounts, visibleGrainStyles, labelCompileRows, compileViewRows, linkedLaserFilterNotes, markLinkedLaserFilters } from './compile-view';
import { datasetRef, buildSpec, newSpec, compilationCsv, filteredRows, styleDatasetMarks, type Dataset } from './compilation';
import { normalise } from './review-data';
import { readCompileRecall, restoreCompileSelection } from './grain-colour';
import { grainMarks } from './grain-colour';
import { seriesColors } from './chart-colors';
const row = (key:string, grain:string|null) => normalise({acquisition_id:key,spot_id:key,grain_id:grain,grain_label:grain,mount_id:'invented-mount',mount_label:'Invented mount',sample_name:'sample-id','206Pb/238U date':550});
const dataset = (kind:'tims_date_revision'|'tims_run'|'laicpms_session', id:string, grains:(string|null)[]):Dataset => ({ref:datasetRef(kind,id,id,['sample-id']),fractionId:kind.startsWith('tims')?id:undefined,rows:grains.map((grain,i)=>row(`${id}-${i}`,grain)),basis:{internal_available:true}});
it('parses only the current boolean viewer setting and round trips both choices',()=>{
 for(const value of [undefined,'','{','true','{"version":2,"on":true}','{"version":1,"on":"true"}','{"version":1,"on":1}','null'])expect(readTimsGrains(value)).toBe(false);
 expect(readTimsGrains(writeTimsGrains(true))).toBe(true);expect(readTimsGrains(writeTimsGrains(false))).toBe(false);
});
it('keeps linked included laser spots and date revision rows; omits undated runs and unlinked or laser-only spots while keeping TIMS rows',()=>{
 const laser=dataset('laicpms_session','laser',['g1','g1','g2','g2','laser-only',null]);
 const dated=dataset('tims_date_revision','dated',['g1','g2',null]);
 // A registered fraction with a ratio/run but no date revision must never qualify.
 const undated=dataset('tims_run','undated',['g1','undated-grain']);
 const excluded=dataset('tims_date_revision','excluded',['laser-only']);
 const included=[laser,dated,undated],snapshot=JSON.stringify(included);
 const view=timsDatedView(included,included,true,true);
 expect(view.map(d=>[d.ref.ref_id,d.rows.length])).toEqual([['laser',4],['dated',3]]);
 expect(timsViewCounts(view)).toEqual({grains:2,laser:4,fractions:1});
 expect(view.flatMap(d=>d.rows.map(r=>r.grainId))).not.toContain('laser-only');
 expect(timsDatedView([laser,excluded],[laser],true,true)[0].rows.map(r=>r.grainId)).toEqual(['laser-only']);
 expect(timsDatedView(included,included,false)).toEqual(included);
 expect(JSON.stringify(included)).toBe(snapshot);
});
it('date-row presence qualifies regardless of approval, numeric dates and source visibility',()=>{
 const laser=dataset('laicpms_session','laser',['g1']);
 const revision=dataset('tims_date_revision','draft',['g1']);revision.rows[0].date=null;revision.ref.visible=false;
 expect(timsDatedView([laser,revision],[laser],true,true)[0].rows).toHaveLength(1);
 expect(timsDatedView([laser],[laser],true,true)).toEqual([]);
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

it('never guesses a paired spot for a grain-only source; explicit other-spots remains available',()=>{
 const laser=dataset('laicpms_session','laser',['g1','g1']),dated=dataset('tims_date_revision','dated',['g1']);
 const included=[laser,dated];
 expect(timsDatedView(included,included,true).map(d=>d.ref.ref_id)).toEqual(['dated']);
 expect(timsDatedView(included,included,true,true).flatMap(d=>d.rows)).toHaveLength(3);
 dated.pairedSpots=[{spotId:laser.rows[1].spotId,atlasSpotId:null}];
 expect(timsDatedView(included,included,true).flatMap(d=>d.rows).map(r=>r.key)).toEqual([laser.rows[1].key,dated.rows[0].key]);
});

it('preserves original source references through signed-out, offline and partial source lists',()=>{
 const sources=[dataset('laicpms_session','first',['g1']),dataset('laicpms_session','later',['g1']),dataset('tims_date_revision','pinned',['g1'])];
 const refs=sources.map(d=>d.ref),included=refs.map(ref=>`${ref.kind}:${ref.ref_id}`);
 for(const available of [[],sources.slice(2),sources.slice(0,1),sources])expect(rememberedSourceRefs(included,available,refs)).toEqual(refs);
 expect(rememberedSourceRefs(included.slice(1),sources,refs)).toEqual(refs.slice(1));
 expect(rememberedSourceRefs(included,[],[]).map(ref=>`${ref.kind}:${ref.ref_id}`)).toEqual(included);
 expect(()=>rememberedSourceRefs(['bad'],[],[])).toThrow('unresolved');
});
it('falls back to all shown rows when no TIMS or passing laser rows remain',()=>{
 const laser=dataset('laicpms_session','laser',['g1','g1']),notes=new Map(laser.rows.map(row=>[row.key,'filter']));
 expect([...compileFitKeys([laser],notes)]).toEqual(laser.rows.map(row=>row.key));
});

it('serializes the complete version-1 selection through signed-out, offline, partial and signed-in restore transitions',()=>{
 const initial={version:1 as const,samples:['sample-id'],included:['laicpms_session:first','laicpms_session:later','tims_date_revision:pinned'],selected:'remembered-row'};
 let stored=JSON.stringify(initial);
 const transitions=[{state:'signed-out',available:[]},{state:'offline',available:[]},{state:'partial',available:['tims_date_revision:pinned']},{state:'signed-in',available:initial.included}];
 for(const transition of transitions){
   const saved=readCompileRecall(stored),restored=restoreCompileSelection(saved,transition.available);
   stored=JSON.stringify({version:1,samples:saved.samples,included:restored.included,selected:restored.selected});
   expect(JSON.parse(stored),transition.state).toEqual(initial);
   expect(restored.pending,transition.state).toEqual(initial.included.filter(key=>!transition.available.includes(key)));
 }
});
