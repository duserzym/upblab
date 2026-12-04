import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./viewer-settings.svelte',()=>({viewerRead:vi.fn(),viewerSave:vi.fn()}));
vi.mock('./tims-api',()=>({onlineForm:vi.fn()}));
vi.mock('./review-results-api',()=>({resultRead:vi.fn()}));
vi.mock('./tims-reduction-api',()=>({reduction:{fractions:vi.fn(),runs:vi.fn()},dateDetails:vi.fn()}));
import type { ReviewSpot } from './review-data';
import { resultRead } from './review-results-api';
import { reduction, dateDetails } from './tims-reduction-api';
import { sampleLaser,sampleTims } from './compilation-api';
import { grainLinkIndex,linkedRows } from './grain-links-api';
import { timsDatedView,timsViewCounts,hiddenLinkedLaserCount,visibleGrainStyles,compileViewRows,linkedLaserFilterNotes,markLinkedLaserFilters } from './compile-view';
import { levelRows,filteredRows,styleDatasetMarks,compilationCsv,basisWarnings,accepted } from './compilation';
import { grainMarks } from './grain-colour';
import { ratioMarks } from '../components/review/plot-data';
import { markBounds } from '../components/review/plot-bounds';
import { realSample,realLaser,optionalUncertaintyLaser,realOverview,realDates,realRuns,realAcquisitions,availableAnalysisOverview,realFractions,realGrains } from '../../tests/fixtures/compile-real-shape';
beforeEach(()=>{
 vi.mocked(resultRead).mockReset().mockResolvedValue({body:{rows:realLaser},next:null});
 vi.mocked(reduction.fractions).mockReset().mockResolvedValue({items:realOverview,next:null});
 vi.mocked(reduction.runs).mockReset().mockResolvedValue({items:realAcquisitions,next:null});
 vi.mocked(dateDetails).mockReset().mockImplementation(async(ids,publish)=>{publish(realDates.filter(d=>ids.includes(d.id)));return [];});
});
async function focused(){
 const la=await sampleLaser(realSample),tims=await sampleTims(realSample),all=[...la.datasets,...tims.datasets];
 const index=grainLinkIndex([{fractions:realFractions,loose:[],fractionNext:null,looseNext:null,notes:[]}],all.flatMap(d=>d.rows));
 const linked=all.map(d=>({...d,rows:linkedRows(d.rows,d.fractionId,index)}));
 return timsDatedView(linked,linked,true);
}
it('maps real response keys to 3 dated grains / 9 laser spots / 3 TIMS fractions',async()=>{
 const view=await focused(),plotted=view.map(d=>({...d,rows:levelRows(d,'internal')}));
 console.info('Invented response structure visible counts',timsViewCounts(plotted));
 expect(timsViewCounts(plotted)).toEqual({grains:3,laser:9,fractions:3});
 expect(resultRead).toHaveBeenCalledTimes(1);expect(reduction.fractions).toHaveBeenCalledTimes(1);expect(dateDetails).toHaveBeenCalledTimes(1);expect(reduction.runs).toHaveBeenCalledTimes(1);
 expect(view.flatMap(d=>d.rows).some(r=>r.grainId==='invented-structure-D'||r.grainId?.includes('laser-only'))).toBe(false);
 expect(view.filter(d=>d.ref.kind==='laicpms_session').every(d=>d.ref.filters.accepted_only&&d.ref.filters.disc_max_pct===10)).toBe(true);
 vi.mocked(resultRead).mockResolvedValue({body:{rows:optionalUncertaintyLaser},next:null});
 const optional=await focused();expect(timsViewCounts(optional.map(d=>({...d,rows:levelRows(d,'internal')})))).toEqual({grains:3,laser:9,fractions:3});
});
it('draws all TIMS ellipses with their laser grain colour and fits the visible 600–625 Ma cluster',async()=>{
 const view=await focused(),plotted=view.map(d=>({...d,rows:levelRows(d,'internal')})),rows=plotted.flatMap(d=>d.rows);
 const marks=grainMarks(styleDatasetMarks(ratioMarks(rows,'wetherill'),plotted),visibleGrainStyles(rows));
 expect(marks).toHaveLength(12);
 for(const grain of realGrains){const shared=marks.filter(m=>m.spot.grainId===grain);expect(new Set(shared.map(m=>m.ink)).size).toBe(1);expect(shared.some(m=>m.layer===1&&!!m.ellipse)).toBe(true);}
 expect(new Set(marks.map(m=>m.ink)).size).toBe(3);
 const bounds=markBounds(marks,[],false,false);expect(bounds.x[0]).toBeGreaterThan(.7);expect(bounds.x[1]).toBeLessThan(.9);
 expect(Math.min(...rows.map(r=>r.date!.value))).toBeGreaterThan(600);expect(Math.max(...rows.map(r=>r.date!.value))).toBeLessThan(625);
});
it('uses a valid stored acquisition analysis date when a sibling acquired_at is null',async()=>{
 vi.mocked(reduction.fractions).mockResolvedValue({items:availableAnalysisOverview,next:null});
 const {datasets}=await sampleTims(realSample);
 expect(datasets.every(d=>d.date==='2026-10-12T10:00:00Z')).toBe(true);
 expect(datasets.every(d=>d.ref.label?.endsWith('2026-10-12'))).toBe(true);
 expect(reduction.runs).not.toHaveBeenCalled();
});
it('does not invent an analysis date from record creation when every acquired_at is null',async()=>{
 vi.mocked(reduction.fractions).mockResolvedValue({items:realOverview.map(f=>({...f,runs:f.runs.map(r=>({...r,acquired_at:null}))})),next:null});
 vi.mocked(reduction.runs).mockResolvedValue({items:realRuns.map(r=>({...r,acquired_at:null})),next:null});
 const {datasets}=await sampleTims(realSample);expect(datasets.every(d=>!d.date&&d.ref.label?.includes('Unknown analysis date'))).toBe(true);
});
it('preserves Accepted only and |disc| filters, with unknown TIMS acceptance visible and explicit rejection respected',async()=>{
 const view=await focused(),laser=view.filter(d=>d.ref.kind==='laicpms_session');
 laser[0].rows[0].values.preferred_date_pass=false;laser[1].rows[0].values['disc%']=11;
 const hidden=laser.reduce((n,d)=>n+d.rows.length-filteredRows(d).length,0);expect(hidden).toBe(2);expect(hiddenLinkedLaserCount(view)).toBe(2);
 const tims=view.find(d=>d.ref.kind==='tims_date_revision')!;
 expect(accepted(tims.rows[0])).toBeNull();expect(levelRows(tims,'internal')).toHaveLength(1);
 tims.rows[0].values.accepted=false;expect(filteredRows(tims)).toHaveLength(1);
 tims.ref.filters.show_rejected_grey=false;expect(filteredRows(tims)).toEqual([]);
});
it('labels stored TIMS 2σ honestly and never supplies missing systematic uncertainties',async()=>{
 const tims=(await focused()).filter(d=>d.ref.kind==='tims_date_revision');
 expect(tims.every(d=>levelRows(d,'internal').length===1)).toBe(true);
 expect(tims.every(d=>levelRows(d,'with_systematics').length===0)).toBe(true);
 expect(compilationCsv(tims,'internal')).toContain('Stored 2σ; components not recorded');
 expect(basisWarnings(tims,'internal').join(' ')).toContain('stored 2σ');
});

it('uses registered spot and loose-grain links without changing the stored result values',async()=>{
 const view=await focused(),rows=view.flatMap(d=>d.rows),spot=view.find(d=>d.ref.kind==='laicpms_session')!.rows[0];
 const spotSource={...realFractions[0].sources[0],grain_id:null,spot_id:spot.spotId};
 const looseSource={...realFractions[1].sources[0],grain_id:null,spot_id:null,loose_grain_id:'invented-loose'};
 const index=grainLinkIndex([{fractions:[{...realFractions[0],sources:[spotSource]},{...realFractions[1],sources:[looseSource]}],loose:[{id:'invented-loose',grain:{id:realGrains[1],label:'B',mount_id:'invented-mount'}}],fractionNext:null,looseNext:null,notes:[]}],rows);
 expect(index.get(realFractions[0].id)?.id).toBe(spot.grainId);expect(index.get(realFractions[1].id)?.id).toBe(realGrains[1]);
 const tims=view.find(d=>d.ref.kind==='tims_date_revision')!;expect(linkedRows(tims.rows,tims.fractionId,index)[0].values).toBe(tims.rows[0].values);
});
it('ignores an invalid acquisition timestamp while keeping its registered acquisition id',async()=>{
 const invalid={...realRuns[0],acquired_at:'not-a-date'};
 vi.mocked(reduction.fractions).mockResolvedValue({items:availableAnalysisOverview.map(f=>({...f,runs:[invalid,...f.runs]})),next:null});
 const {datasets}=await sampleTims(realSample);expect(datasets.every(d=>d.date==='2026-10-12T10:00:00Z')).toBe(true);
 expect(datasets[0].acquisitionIds).toContain(invalid.id);expect(reduction.runs).not.toHaveBeenCalled();
});

it('ignores filter-hidden rows when validating requested uncertainty coverage',async()=>{
 const laser=(await focused()).find(d=>d.ref.kind==='laicpms_session'&&d.rows.length===2)!;
 const excluded:ReviewSpot={...laser.rows[0],key:'invented-excluded',values:{...laser.rows[0].values,accepted:false}};
 delete excluded.values['206Pb/238U_2e_no_calibration'];laser.rows.push(excluded);
 expect(levelRows(laser,'internal')).toHaveLength(2);expect(hiddenLinkedLaserCount([laser])).toBe(1);
 excluded.values.accepted=true;expect(levelRows(laser,'internal')).toEqual([]);
});

it('retains response list lengths, null timestamps, file/blob nesting and retired predecessor source',()=>{
 expect(realLaser).toHaveLength(314);expect(realFractions).toHaveLength(5);expect(realDates).toHaveLength(3);expect(realAcquisitions).toHaveLength(75);
 expect(realOverview.map(f=>f.runs.length)).toEqual([2,2,4,3,0]);
 expect(realOverview.map(f=>f.runs.map(r=>r.files.length))).toEqual([[4,3],[3,3],[2,3,3,3],[3,2,2],[]]);
 expect(realRuns.every(r=>r.acquired_at===null)).toBe(true);expect(realAcquisitions.every(r=>r.acquired_at===null)).toBe(true);
 expect(realFractions.map(f=>f.sources.length)).toEqual([1,1,1,1,0]);expect(realFractions[4].replaces?.sources).toHaveLength(1);
 expect(realFractions[4].replaces?.sources?.[0].retired_at).not.toBeNull();
 expect(realDates.map(d=>d.warnings.length)).toEqual([10,10,11]);
 expect(realOverview.map(f=>f.current_ratio===null)).toEqual([false,false,false,true,true]);
 expect(realOverview.map(f=>f.current_date===null)).toEqual([false,false,false,true,true]);
 expect(new Set(realLaser.slice(10).map(r=>r.grain_id)).size).toBe(266);
});

it('retains non-rejected TIMS rows under Accepted only while LA still requires explicit acceptance',async()=>{
 const tims=(await focused()).find(d=>d.ref.kind==='tims_date_revision')!;
 tims.rows=[true,null,false].map((decision,i)=>({...tims.rows[0],key:`invented-acceptance-${i}`,values:{...tims.rows[0].values,accepted:decision}}));
 tims.ref.filters.accepted_only=true;
 expect(filteredRows(tims).map(row=>accepted(row))).toEqual([true,null]);
 expect(basisWarnings([tims],'internal').join(' ')).toContain('retained for TIMS');
 expect(basisWarnings([tims],'internal').join(' ')).not.toContain('excluded by Accepted only');
 const laser={...tims,ref:{...tims.ref,kind:'laicpms_session' as const}};
 expect(filteredRows(laser).map(row=>accepted(row))).toEqual([true]);
 expect(basisWarnings([laser],'internal').join(' ')).toContain('excluded by Accepted only');
 tims.ref.filters.accepted_only=false;tims.ref.filters.show_rejected_grey=true;
 expect(filteredRows(tims).map(row=>accepted(row))).toEqual([true,null,false]);
 tims.ref.filters.show_rejected_grey=false;
 expect(filteredRows(tims).map(row=>accepted(row))).toEqual([true,null]);
});

it('keeps nine linked spots including seven outside filters, without changing saved specs or CSV',async()=>{
 const view=await focused(),laser=view.filter(d=>d.ref.kind==='laicpms_session');
 let index=0;
 for(const d of laser)for(const row of d.rows){row.values.preferred_date_pass=index++<2;}
 const before=JSON.stringify(view),csv=compilationCsv(view,'internal');
 const plotted=view.map(d=>({...d,rows:compileViewRows(d,'internal',true)})),rows=plotted.flatMap(d=>d.rows),notes=linkedLaserFilterNotes(view);
 expect(timsViewCounts(plotted)).toEqual({grains:3,laser:9,fractions:3});expect(notes.size).toBe(7);
 const marks=markLinkedLaserFilters(grainMarks(styleDatasetMarks(ratioMarks(rows,'wetherill'),plotted).map(m=>({...m,ink:undefined})),visibleGrainStyles(rows)),notes);
 expect(marks.filter(m=>m.filterNote)).toHaveLength(7);expect(marks.filter(m=>!m.filterNote).every(m=>m.dash?.length===0)).toBe(true);
 expect(JSON.stringify(view)).toBe(before);expect(compilationCsv(view,'internal')).toBe(csv);
 expect(timsViewCounts(view.map(d=>({...d,rows:compileViewRows(d,'internal',false)})))).toEqual({grains:3,laser:2,fractions:3});
});
