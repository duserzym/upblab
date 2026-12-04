import { readCommonPb,formatCommonPb,commonPbIdentity } from './common-pb';
import { resultRead, resultPage } from './review-results-api';
import { viewerRead, viewerSave } from './viewer-settings.svelte';
import { onlineForm } from './tims-api';
import { parseSpec, type CompilationRecord, type CompilationSpec, type Dataset, datasetRef, styleDatasetGroups, basisValue } from './compilation';
import { normalise } from './review-data';
import { reduction, dateDetails } from './tims-reduction-api';
import { timsSpot, reductionUnavailable, resultObject, finiteCell, type DateRevision, type Acquisition } from './tims-review';
export function localCompilations():CompilationRecord[] {
  try {const values=JSON.parse(viewerRead('compilations')??'[]');return Array.isArray(values)?values.filter(r=>{try{parseSpec(r.spec);return typeof r.id==='string';}catch{return false;}}):[];}catch{return [];}
}
export async function saveLocal(row:CompilationRecord) {const rows=localCompilations();await viewerSave('compilations',JSON.stringify([...rows.filter(r=>r.id!==row.id),row]));}
export const listCompilations=(cursor?:string)=>resultPage<CompilationRecord>('/v1/compilations',{},cursor,'after');
export const getCompilation=(id:string)=>resultRead<CompilationRecord>(`/v1/compilations/${encodeURIComponent(id)}`).then(r=>({...r.body,spec:parseSpec(r.body.spec)}));
// Specs contain only validated JSON. Snapshot them at the write boundary:
// structuredClone inside onlineForm cannot clone Svelte's nested state proxies.
const jsonBody=<T>(body:T):T=>JSON.parse(JSON.stringify(body));
export const createCompilation=(body:{lab_id:string;name:string;description:string;visibility:'private'|'lab';spec:CompilationSpec})=>onlineForm<CompilationRecord>('/v1/compilations','POST',jsonBody(body));
export const editCompilation=(id:string,body:{expected_revision:number;name:string;description:string;visibility:'private'|'lab';spec:CompilationSpec})=>onlineForm<CompilationRecord>(`/v1/compilations/${encodeURIComponent(id)}`,'PATCH',jsonBody(body));
export const archiveCompilation=(id:string,revision:number)=>onlineForm<CompilationRecord>(`/v1/compilations/${encodeURIComponent(id)}/archive`,'POST',{expected_revision:revision});
export const readBasis=(r:Record<string,unknown>):Record<string,unknown>=>{
  const b=resultObject(r.basis??r.provenance);
  const uncertainty=b.uncertainty??r.uncertainty_level??'Stored 2σ; components not recorded';
  const common=readCommonPb({...b,...r});
  // Older result summaries contain a stored display label, without settings.
  // Preserve it for comparison rather than replacing every source with unknown.
  const legacy=b.common_pb??r.common_pb_model??r.common_pb;
  const useLegacy=common.source==='not recorded'&&typeof legacy==='string';
  const commonLabel=useLegacy?legacy:formatCommonPb(common);
  const commonIdentity=useLegacy?b.common_pb_identity??JSON.stringify([common.branch,legacy]):commonPbIdentity(common);
  return {...b,common_pb_identity:commonIdentity,uncertainty,primary_reference_material:b.primary_reference_material??r.primary_reference_material,secondary_reference_material:b.secondary_reference_material??r.secondary_reference_material,decay_constants:b.decay_constants??r.decay_constants,common_pb:commonLabel,correction_207:b.correction_207??r.correction_207,tracer:b.tracer??r.spike_version_id,blank_model:b.blank_model??r.blank_model,internal_available:b.internal_available??/^(internal|analytical)$/i.test(String(uncertainty)),with_systematics_available:b.with_systematics_available??false};
};
/** Typed TIMS columns explicitly carry stored 2σ, but do not identify its
 * analytical/systematic components. Keep that distinction in plots and exports. */
export function readTimsBasis(d: DateRevision): Record<string,unknown> {
  const basis=readBasis({...resultObject(d.settings_canonical_json),...resultObject(d.canonical_results),...d,decay_constants:d.constants_version});
  return {...basis,stored_2sigma_available:['68','75','76'].some(code=>finiteCell(d['date'+code+'_ma'])!==null&&finiteCell(d['date'+code+'_2s_ma'])!==null)};
}
const datedRuns=(runs:readonly Acquisition[])=>runs.filter(run=>!!run.acquired_at&&Number.isFinite(Date.parse(run.acquired_at))).sort((a,b)=>Date.parse(b.acquired_at!)-Date.parse(a.acquired_at!));
export async function sampleLaser(sample:string,cursor?:string):Promise<{datasets:Dataset[];next:string|null}> {
  const params=new URLSearchParams({limit:'200',...(cursor?{after:cursor}:{})});
  const path=`/v1/samples/${encodeURIComponent(sample)}/results`;
  const r=await resultRead<Record<string,unknown>|Record<string,unknown>[]>(`${path}?${params}`);
  const object=Array.isArray(r.body)?{}:resultObject(r.body);
  const raw=Array.isArray(r.body)?r.body:Array.isArray(object.rows)?object.rows as Record<string,unknown>[]:Array.isArray(object.spots)?object.spots as Record<string,unknown>[]:Array.isArray(object.items)?object.items as Record<string,unknown>[]:[];
  const groups=new Map<string,Dataset>();
  for(const row of raw){
    const id=String(row.session_id??object.session_id??'');if(!id)continue;
    const key=`laicpms_session:${id}`;
    const d=groups.get(key)??{ref:datasetRef('laicpms_session',id,String(row.session_key??id),[sample]),rows:[],mineral:String(row.session_mineral??row.mineral??object.session_mineral??object.mineral??'mineral not recorded'),basis:readBasis({...object,...row}),date:String(row.session_started_at??row.started_at??''),instrument:String(row.instrument??object.instrument??'not recorded'),revision:String(row.run_id??object.revision??''),referenceMaterials:basisValue(row.reference_materials??object.reference_materials)};
    const canonical:Record<string,unknown>={};
    for(const isotope of ['206Pb/238U','207Pb/235U','207Pb/206Pb']) {
      canonical[isotope+' date']=row[isotope+' date']??row[isotope+'_age']??null;
      canonical[isotope+' date ±']=row[isotope+' date ±']??row[isotope+'_age_2e']??null;
      for(const suffix of ['_no_calibration','_with_calibration']) {
        canonical[isotope+' date'+suffix]=row[isotope+' date'+suffix]??row[isotope+'_age'+suffix]??null;
        canonical[isotope+' date ±'+suffix]=row[isotope+' date ±'+suffix]??row[isotope+'_age_2e'+suffix]??null;
      }
    }
    const spot=normalise({...row,...canonical,session_id:id});
    const age=canonical['206Pb/238U date'],err=canonical['206Pb/238U date ±'];
    spot.date=typeof age==='number'?{value:age,two_sigma:typeof err==='number'?err:null,passes:spot.date?.passes??null,method:'206Pb/238U'}:spot.date?.method==='206Pb/238U'?spot.date:null;
    spot.key=`${key}:${spot.key}`;d.rows.push(spot);groups.set(key,d);
  }
  return {datasets:[...groups.values()],next:r.next};
}
export async function sampleTims(sample:string,cursor?:string):Promise<{datasets:Dataset[];next:string|null;runNext?:string|null;notes?:string[]}> {
  const page=await reduction.fractions({sample_id:sample},cursor),details=new Map<string,DateRevision>();
  await dateDetails(page.items.flatMap(f=>f.current_date?[f.current_date.id]:f.latest_date?[f.latest_date.id]:[]),items=>items.forEach(d=>details.set(d.id,d)));
  const groups=new Map<string,Dataset>();
  for(const f of page.items){
    const summary=f.current_date??f.latest_date;if(!summary)continue;const d=details.get(summary.id)??summary;
    // The contract has acquisitions, not a run entity. A pinned date revision is
    // therefore the resolvable compilation reference; do not invent a run ID.
    const runs=datedRuns(f.runs??[]);
    const ref=datasetRef('tims_date_revision',d.id,`${f.name} · ${runs[0]?.acquired_at?.slice(0,10)??'Unknown analysis date'}`,[sample]);
    const spot=timsSpot(d,undefined,f);spot.key=`tims_date_revision:${d.id}:${spot.key}`;
    groups.set(d.id,{ref,hasDateRevision:true,rows:[spot],group:runs[0]?.acquired_at?{id:JSON.stringify(['tims',runs[0].acquired_at.slice(0,10),runs[0].instrument??'']),label:`TIMS · ${runs[0].acquired_at.slice(0,10)}`} : undefined,fractionId:f.fraction_id,basis:readTimsBasis(d),acquisitionIds:(f.runs??[]).map(r=>r.id),date:runs[0]?.acquired_at??'',instrument:runs[0]?.instrument??'not recorded',revision:d.id});
  }
  let datasets=[...groups.values()],runNext:string|null|undefined;const notes:string[]=[];
  // Older cached/summary overviews may omit acquisition metadata. Reuse the
  // existing bounded acquisition list and join only explicit IDs/fraction IDs.
  // A revision creation timestamp is never an analysis date.
  if(datasets.some(d=>!d.date))try {
    const runs=await reduction.runs();runNext=runs.next;datasets=withTimsRuns(datasets,runs.items);
  }catch(error){notes.push(`TIMS analysis dates unavailable: ${String(error)}`);}
  return {datasets,next:page.next,runNext,notes};
}
export function withTimsRuns(datasets:readonly Dataset[],runs:readonly Acquisition[]):Dataset[] {
  const byFraction=new Map<string,Acquisition[]>(),byId=new Map(runs.map(run=>[run.id,run]));
  for(const run of runs)if(run.fraction_id){const list=byFraction.get(run.fraction_id)??[];list.push(run);byFraction.set(run.fraction_id,list);}
  return datasets.map(dataset=>{
    if(!dataset.ref.kind.startsWith('tims'))return dataset;
    const linked=[...(dataset.fractionId?byFraction.get(dataset.fractionId)??[]:[]),...(dataset.acquisitionIds??[]).flatMap(id=>byId.has(id)&&(!dataset.fractionId||byId.get(id)!.fraction_id===dataset.fractionId)?[byId.get(id)!]:[])];
    const latest=datedRuns(linked)[0];
    if(!latest || dataset.date&&Date.parse(dataset.date)>=Date.parse(latest.acquired_at!))return dataset;
    const day=latest.acquired_at!.slice(0,10),instrument=latest.instrument||dataset.instrument||'';
    return {...dataset,date:latest.acquired_at!,instrument,acquisitionIds:[...new Set([...(dataset.acquisitionIds??[]),...linked.map(run=>run.id)])],
      group:{id:JSON.stringify(['tims',day,instrument]),label:`TIMS · ${day}`},
      ref:{...dataset.ref,label:`${dataset.rows[0]?.label??'TIMS fraction'} · ${day}`}};
  });
}
export function mergeDatasets(existing:Dataset[],incoming:Dataset[]):Dataset[] {
  const map=new Map(existing.map(d=>[`${d.ref.kind}:${d.ref.ref_id}`,d]));
  for(const d of incoming){const key=`${d.ref.kind}:${d.ref.ref_id}`,old=map.get(key);map.set(key,old?{...old,...d,error:d.error,ref:{...old.ref,sample_ids:[...new Set([...(old.ref.sample_ids??[]),...(d.ref.sample_ids??[])])]},rows:[...new Map([...old.rows,...d.rows].map(r=>[r.key,r])).values()]}:d);}
  return styleDatasetGroups([...map.values()]);
}
export {reductionUnavailable};
