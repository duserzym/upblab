import { displayDate } from './display-date';
import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./viewer-settings.svelte', () => ({viewerRead:vi.fn(),viewerSave:vi.fn()}));
vi.mock('./tims-api', () => ({onlineForm:vi.fn()}));
vi.mock('./review-results-api',()=>({resultRead:vi.fn()}));
vi.mock('./tims-reduction-api',()=>({reduction:{fractions:vi.fn()},dateDetails:vi.fn()}));
import { onlineForm } from './tims-api';
import { createCompilation, editCompilation, sampleLaser, sampleTims, mergeDatasets } from './compilation-api';
import { buildSpec, datasetRef, newSpec, levelRows, groupDatasets, styleDatasetMarks, styleDatasetGroups, basisDifferences, basisWarnings } from './compilation';

import {resultRead} from './review-results-api';
import {reduction,dateDetails} from './tims-reduction-api';
import {sampleId,compileLaserRows,overview,dates,acquisitions} from '../../tests/fixtures/review5b';
import {grainFixtures,grainLaser,grainDates} from '../../tests/fixtures/grain-colour';

// Use the actual Svelte client proxy: a plain-object fixture would miss the
// DataCloneError that prevented every online compilation save in the browser.
const runtimePath = new URL('../../node_modules/svelte/src/internal/client/index.js', import.meta.url).href;
const client = await import(/* @vite-ignore */ runtimePath);
beforeEach(() => vi.mocked(onlineForm).mockReset());

it.each(['create','edit'])('snapshots reactive %s input before onlineForm clones it', action => {
  const spec = client.proxy(buildSpec([datasetRef('laicpms_session','invented','Synthetic session')],['sample'],newSpec().display));
  const body = {name:'Synthetic compilation',description:'',visibility:'private' as const,spec};
  expect(() => structuredClone(spec.datasets[0].filters)).toThrow();
  vi.mocked(onlineForm).mockImplementation((_path,_method,payload) => ({body:structuredClone(payload),send:vi.fn()}) as never);
  if (action === 'create') createCompilation({...body,lab_id:'synthetic-lab'});
  else editCompilation('synthetic-id',{...body,expected_revision:3});
  const [path,method,payload] = vi.mocked(onlineForm).mock.calls[0];
  expect(path).toBe(action==='create'?'/v1/compilations':'/v1/compilations/synthetic-id');
  expect(method).toBe(action==='create'?'POST':'PATCH');
  expect(payload).toMatchObject({spec:JSON.parse(JSON.stringify(spec)),...(action==='create'?{lab_id:'synthetic-lab'}:{expected_revision:3})});
  spec.datasets[0].filters.disc_max_pct=0;
  expect((payload as typeof body).spec.datasets[0].filters.disc_max_pct).toBe(10);
});

it('maps the screenshot sample to three LA campaigns and one ten-fraction TIMS set with bulk reads',async()=>{
  vi.mocked(resultRead).mockResolvedValue({body:{rows:compileLaserRows},next:null});
  vi.mocked(reduction.fractions).mockResolvedValue({items:overview,next:null});
  vi.mocked(dateDetails).mockImplementation(async(ids,publish)=>{publish(dates.filter(d=>ids.includes(d.id)));return [];});
  const laser=await sampleLaser(sampleId),tims=await sampleTims(sampleId);
  expect(laser.datasets.map(d=>d.rows.length)).toEqual([30,28,32]);
  expect(tims.datasets).toHaveLength(10);
  expect(basisDifferences([laser.datasets[0],...tims.datasets])).toContain('Common Pb');
  expect(basisWarnings([laser.datasets[0],...tims.datasets],'internal')).toContain('Common Pb differs between datasets.');
  expect(laser.datasets[0].basis.common_pb).toBe('Invented LA model');
  expect(tims.datasets[0].basis.common_pb).toBe('Invented TIMS blank');
  const merged=mergeDatasets([], [...laser.datasets,...tims.datasets]),groups=groupDatasets(merged);
  expect(groups).toHaveLength(4);
  const run=groups.find(d=>d.ref.kind.startsWith('tims'))!;
  expect(run.ref.label).toBe(`Method: TIMS. Date: ${displayDate(acquisitions[0].acquired_at)}. Fractions: 10`);
  expect(run.members).toHaveLength(10);expect(run.rows).toHaveLength(10);
  expect(new Set(run.members.map(d=>JSON.stringify(d.ref.style))).size).toBe(1);
  expect(new Set(groups.map(d=>d.ref.style!.marker)).size).toBe(4);
  expect(buildSpec(run.members.map(d=>d.ref),[sampleId],newSpec().display).datasets.map(d=>d.ref_id)).toEqual(dates.map(d=>d.id));
  const restored=mergeDatasets(merged,[{ref:run.members[0].ref,rows:[],basis:{},revision:'pinned'}]);
  expect(groupDatasets(restored)).toHaveLength(4);
  expect(restored.find(d=>d.ref.ref_id===dates[0].id)?.group).toEqual(run.group);
  const paged=mergeDatasets(mergeDatasets([],tims.datasets.slice(0,4)),tims.datasets.slice(4));
  expect(groupDatasets(paged)).toHaveLength(1);
  expect(new Set(paged.map(d=>JSON.stringify(d.ref.style))).size).toBe(1);
  const legacy=structuredClone(paged);legacy[1].ref.style={color_index:7,marker:'diamond',dash:'2 2'};
  expect(styleDatasetGroups(legacy,[legacy[1]]).every(d=>d.ref.style?.color_index===7)).toBe(true);
  const styled=styleDatasetMarks(merged.flatMap(d=>d.rows.map(spot=>({spot,point:[1,2] as [number,number]}))),merged);
  expect(styleDatasetMarks([{spot:run.rows[0],point:[1,550],path:[[1,549],[1,551]]}],merged,null,false,true)[0].polygon).toBeUndefined();
  expect(styled[0].strokeWidth).toBeLessThan(styled.at(-1)!.strokeWidth!);
  expect(styled[0].ellipseFillOpacity).toBeGreaterThan(0);
  expect(styled[0].layer).toBeLessThan(styled.at(-1)!.layer!);
  expect(new Set(laser.datasets.map(d=>d.basis.primary_reference_material)).size).toBe(2);
  expect([...laser.datasets,...tims.datasets].flatMap(d=>levelRows(d,'internal'))).toHaveLength(100);
  const limited={...laser.datasets[0],ref:{...laser.datasets[0].ref,filters:{...laser.datasets[0].ref.filters,disc_max_pct:0}}};
  expect(levelRows(limited,'internal')).toEqual([]);
  expect(resultRead).toHaveBeenCalledExactlyOnceWith(`/v1/samples/${sampleId}/results?limit=200`);
  expect(reduction.fractions).toHaveBeenCalledExactlyOnceWith({sample_id:sampleId},undefined);
  expect(dateDetails).toHaveBeenCalledTimes(1);
  expect(vi.mocked(dateDetails).mock.calls[0][0]).toEqual(dates.map(d=>d.id));
});
it('includes nine LA and nine TIMS grain-demo results at the stored internal uncertainty level',async()=>{
  const path=`/v1/tims/reduction/fractions?limit=200&sample_id=${sampleId}`;
  vi.mocked(resultRead).mockReset().mockResolvedValue({body:{rows:grainLaser},next:null});
  vi.mocked(reduction.fractions).mockReset().mockResolvedValue({items:grainFixtures[path] as typeof overview,next:null});
  vi.mocked(dateDetails).mockReset().mockImplementation(async(ids,publish)=>{publish(grainDates.filter(d=>ids.includes(d.id)));return [];});
  const laser=await sampleLaser(sampleId),tims=await sampleTims(sampleId);
  const laserRows=laser.datasets.flatMap(d=>levelRows(d,'internal'));
  const timsRows=tims.datasets.flatMap(d=>levelRows(d,'internal'));
  expect(laserRows).toHaveLength(9);expect(timsRows).toHaveLength(9);
  expect(new Set([...laserRows,...timsRows].map(r=>r.key)).size).toBe(18);
  expect(laserRows.every(r=>r.label.startsWith('Invented LA '))).toBe(true);
  // Missing basis must still exclude results; do not weaken the production guard.
  expect(levelRows({...laser.datasets[0],basis:{}},'internal')).toEqual([]);
  expect(resultRead).toHaveBeenCalledExactlyOnceWith(`/v1/samples/${sampleId}/results?limit=200`);
  expect(reduction.fractions).toHaveBeenCalledExactlyOnceWith({sample_id:sampleId},undefined);
  expect(dateDetails).toHaveBeenCalledTimes(1);
});
it('compares structured measured records and sources from result rows without extra reads',async()=>{
 const measured=(revision:string)=>({decision:{common_pb_method:'207'},common_pb_options:{common_pb_model:'measured',measured:{records:[{revision_id:revision,content_hash:'invented-hash',label:'Same display label'}],combine:'single',resolved:{r76:.84}}}});
 const stored=[measured('invented-r1'),measured('invented-r2'),{decision:{common_pb_method:'207'},common_pb_options:{common_pb_model:'stacey_kramers'}}];
 vi.mocked(resultRead).mockReset().mockResolvedValue({body:{rows:stored.map((parameter_document,i)=>({session_id:`invented-session-${i}`,acquisition_id:`invented-acquisition-${i}`,parameter_document}))},next:null});
 const {datasets}=await sampleLaser('invented-common-pb');
 expect(basisDifferences(datasets.slice(0,2))).toContain('Common Pb');
 expect(basisDifferences([datasets[0],datasets[2]])).toContain('Common Pb');
 expect(resultRead).toHaveBeenCalledTimes(1);
});
it('preserves structured provenance nested in basis and compares hashes without mutable labels',async()=>{
 const {readBasis}=await import('./compilation-api');
 expect(readBasis({basis:{common_pb:'Invented stored model'},decision:{common_pb_method:'207'}}).common_pb).toBe('Invented stored model');
 const stored=(hash:string,label:string)=>({basis:{common_pb:{model:'measured',records:[{revision_id:'invented-r1',content_hash:hash,label}],combine:'single'}}});
 const dataset=(hash:string,label:string)=>({ref:datasetRef('tims_date_revision',hash,hash),rows:[],basis:readBasis(stored(hash,label))});
 expect(basisDifferences([dataset('invented-h1','First label'),dataset('invented-h1','Renamed label')])).not.toContain('Common Pb');
 expect(basisDifferences([dataset('invented-h1','Same label'),dataset('invented-h2','Same label')])).toContain('Common Pb');
});

it('uses the shared common Pb identity for Compile basis differences without mutable label mismatches',async()=>{
 const {readBasis}=await import('./compilation-api');const {basisWarnings}=await import('./compilation');
 const stored=(id:string,label:string)=>({common_pb:{model:'measured',source:'measured',records:[{revision_id:id,content_hash:'invented',label}],combine:'single',resolved:{r76:.84,r76_1s:.002,mswd:null}}});
 const dataset=(id:string,label:string)=>({ref:datasetRef('tims_date_revision',id,id),rows:[],basis:readBasis(stored(id,label))});
 const a=dataset('r1','Old display label'),b=dataset('r1','Renamed display label'),c=dataset('r2','Old display label');
 expect(basisWarnings([a,b],'internal')).not.toContain('Common Pb differs between datasets.');
 expect(basisWarnings([a,c],'internal')).toContain('Common Pb differs between datasets.');
});
