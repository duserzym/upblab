import { displayDate } from './display-date';
import type { ReviewSpot, Value } from './review-data';
import type { Mark } from '../components/review/plot-data';
import { timsTwPolygon } from './tims-review';
export const okabeIto = ['#0072B2','#D55E00','#009E73','#CC79A7','#E69F00','#56B4E9','#000000','#F0E442'];
const markers = ['circle','square','triangle','diamond','cross'];
const dashes=['','5 3','2 2','7 2 2 2','9 3','1 3','5 2 1 2','9 2 2 2','3 5','12 3','2 5','7 3 1 3','12 2 2 2','5 4 1 4','9 2 1 2 1 2','3 2 3 5'];
export const discDefinition = '100 × (1 − t206/238 ÷ t207/206); stored % disc only';
export type DatasetKind = 'laicpms_session' | 'tims_run' | 'tims_date_revision' | 'sample_results';
export interface DatasetRef {kind: DatasetKind; ref_id: string; sample_ids?:string[]; label?:string; style?:{color_index:number;marker:string;dash:string};filters:{accepted_only:boolean;show_rejected_grey:boolean;disc_max_pct:number|null;disc_definition:string};visible:boolean;[key:string]:unknown}
export interface CompilationSpec {spec_version:1;datasets:DatasetRef[];samples:string[];display:{diagram:'wetherill'|'tera_wasserburg';uncertainty_level:'internal'|'with_systematics';decay_band:boolean;panels:Record<string,unknown>;[key:string]:unknown};[key:string]:unknown}
export interface CompilationRecord {id:string;name:string;description:string;visibility:'private'|'lab';spec:CompilationSpec;revision:number;lab_id?:string;owner_id?:string;archived_at?:string|null;resolution?:{datasets?:Resolution[]}|Resolution[];[key:string]:unknown}
export interface Resolution {changed_since_saved?:boolean;reason?:string;exists?:boolean;visible?:boolean;[key:string]:unknown}
export interface Dataset {mineral?:string;pairedSpots?:{spotId:string|null;atlasSpotId:string|null}[];hasDateRevision?:boolean;ref:DatasetRef;rows:ReviewSpot[];basis:Record<string,unknown>;fractionId?:string;acquisitionIds?:string[];date?:string;instrument?:string;revision?:string;accepted?:number;total?:number;referenceMaterials?:string;error?:string;group?:{id:string;label:string};next?:string|null;resultPath?:string;loading?:boolean}
export function newSpec(): CompilationSpec {return {spec_version:1,datasets:[],samples:[],display:{diagram:'wetherill',uncertainty_level:'internal',decay_band:false,panels:{}}};}
export function datasetRef(kind:DatasetKind,ref_id:string,label:string,sample_ids:string[]=[]):DatasetRef {return {kind,ref_id,label,sample_ids,filters:{accepted_only:!kind.startsWith('tims'),show_rejected_grey:kind.startsWith('tims'),disc_max_pct:kind.startsWith('tims')?null:10,disc_definition:discDefinition},visible:true};}
/** Assigned once in sorted reference order, serialized with the reference. */
export function assignDatasetStyles(refs: DatasetRef[]): DatasetRef[] {
  const signature=(s:NonNullable<DatasetRef['style']>)=>`${s.color_index%8}:${s.marker}:${s.dash}`;
  const style=(i:number)=>({color_index:i%256,marker:markers[(i+Math.floor(i/8))%markers.length],dash:i<640?dashes[Math.floor(i/40)%dashes.length]:`${100+Math.floor(i/640)} 1 ${dashes[Math.floor(i/40)%dashes.length]||'1 1'}`});
  const used = new Set(refs.flatMap(r => r.style ? [signature(r.style)] : []));
  const indices = new Map<string,number>();
  for (const r of [...refs].sort((a,b)=>`${a.kind}:${a.ref_id}`.localeCompare(`${b.kind}:${b.ref_id}`))) {
    if (r.style) continue;
    let i=0;while(used.has(signature(style(i)))) i++;used.add(signature(style(i)));indices.set(`${r.kind}:${r.ref_id}`,i);
  }
  return refs.map(r=> ({...r,style:r.style??style(indices.get(`${r.kind}:${r.ref_id}`)??0)}));
}
export const datasetColor = (r: DatasetRef) => okabeIto[(r.style?.color_index ?? 0)%okabeIto.length];
export function accepted(row:ReviewSpot): boolean | null {
  const v=row.values.accepted ?? row.values.is_accepted ?? row.values.preferred_date_pass ?? row.date?.passes;
  return typeof v==='boolean'?v:null;
}
export function filteredRows(dataset: Dataset) {
  const f=dataset.ref.filters;
  return dataset.rows.filter(row=> {
    const decision=accepted(row);
    // TIMS commonly has no acceptance flag: absence is not a rejection.
    if (f.accepted_only && (dataset.ref.kind.startsWith('tims')?decision===false:decision!==true) || decision===false && !f.show_rejected_grey) return false;
    const disc = row.values['disc%'];
    return f.disc_max_pct===null || typeof disc==='number' && Math.abs(disc)<=f.disc_max_pct;
  });
}
export const basisFields = [ ['uncertainty','Uncertainty'],['primary_reference_material','Primary RM'],['secondary_reference_material','Secondary RM'],['decay_constants','Decay constants'],['common_pb','Common Pb'],['correction_207','207 correction'],['tracer','TIMS tracer'],['blank_model','Blank model'] ] as const;
export const basisValue = (value:unknown):string => value===undefined||value===null||value===''?'not recorded':typeof value==='object'?JSON.stringify(value):String(value);
export function basisWarnings(datasets:Dataset[],level:string):string[] {
  const warnings:string[]=[];
  for (const [key,label] of basisFields) {
    const values=new Set(datasets.map(d=>basisValue(key==='common_pb'?d.basis.common_pb_identity??d.basis[key]:d.basis[key])));
    if(values.size>1) warnings.push(`${label} differs between datasets.`);
  }
  for(const d of datasets) {
    if(d.rows.some(r=>accepted(r)===null))warnings.push(`${d.ref.label}: acceptance not recorded for some results${d.ref.kind.startsWith('tims')?'; retained for TIMS when no rejection is recorded':d.ref.filters.accepted_only?'; excluded by Accepted only':''}.`);
    if(basisValue(d.basis.uncertainty).includes('not recorded'))warnings.push(`${d.ref.label}: uncertainty components not recorded.`);
    if(usesStoredUncertainty(d,level))warnings.push(`${d.ref.label}: showing stored 2σ; internal/systematic components are not recorded.`);
    if(!supportsLevel(d,level)) warnings.push(`${d.ref.label}: ${level==='internal'?'internal uncertainties':'uncertainties with systematics'} not recorded; excluded from plots.`);
    if(d.ref.filters.disc_max_pct!==null && d.rows.some(r=>typeof r.values['disc%']!=='number')) warnings.push(`${d.ref.label}: results without stored discordance are excluded by the filter.`);
  }
  return warnings;
}
/** The default view may show explicitly stored TIMS 2σ as recorded. This is
 * never an internal or systematic uncertainty claim, including in CSV. */
export const storedUncertaintyLabel='Stored 2σ; components not recorded';
export function usesStoredUncertainty(d:Dataset,level:string):boolean {
  return level==='internal'&&d.ref.kind.startsWith('tims')&&d.basis.stored_2sigma_available===true&&d.basis.uncertainty===storedUncertaintyLabel;
}
export const uncertaintyLabel=(d:Dataset,level:string)=>usesStoredUncertainty(d,level)?storedUncertaintyLabel:level;
const isotopeKeys=['206Pb/238U','207Pb/235U','207Pb/206Pb'];
/** A level must cover every displayed error, not just the ranked 206/238 date. */
export function supportsLevel(d:Dataset,level:string) {
  if(usesStoredUncertainty(d,level))return true;
  const suffix=level==='internal'?'_no_calibration':'_with_calibration';
  const explicit=d.basis.uncertainty===level;
  if(explicit || level==='internal'&&d.basis.internal_available===true&&d.basis.uncertainty!=='with_systematics')return true;
  if(level!=='internal'&&d.basis.with_systematics_available!==true)return false;
  const displayed=filteredRows(d);
  return displayed.length>0&&displayed.every(r=>{
    const v=r.values,required=[...isotopeKeys.flatMap(k=>[...(typeof v[k+' date ±']==='number'?[k+' date ±']:[]),...(typeof v[k+'_2e']==='number'?[k+'_2e']:[])]),...(typeof v['238U/206Pb_2e']==='number'?['238U/206Pb_2e']:[]),...['err_corr','tw_rho'].filter(k=>typeof v[k]==='number')];
    return required.length>0&&required.every(k=>typeof v[k+suffix]==='number');
  });
}
export function levelRows(d:Dataset,level:string):ReviewSpot[] {
  if(!supportsLevel(d,level))return [];
  if(usesStoredUncertainty(d,level))return filteredRows(d);
  return filteredRows(d).map(row=> {
    const suffix=level==='internal'?'_no_calibration':'_with_calibration';
    const values={...row.values};
    for(const k of ['206Pb/238U','207Pb/235U','207Pb/206Pb','238U/206Pb']) {
      if(typeof values[k+'_2e'+suffix]==='number')values[k+'_2e']=values[k+'_2e'+suffix];
    }
    if(typeof values['err_corr'+suffix]==='number')values.err_corr=values['err_corr'+suffix];
    if(typeof values['tw_rho'+suffix]==='number')values.tw_rho=values['tw_rho'+suffix];
    for(const k of isotopeKeys)for(const part of [' date',' date ±'])if(typeof values[k+part+suffix]==='number')values[k+part]=values[k+part+suffix];
    const v=values['206Pb/238U date'], e=values['206Pb/238U date ±'];
    return {...row,values,date:typeof v==='number'?{value:v,two_sigma:typeof e==='number'?e:null,passes:row.date?.passes??null,method:'206Pb/238U'}:row.date};
  });
}
export function styleDatasetMarks(marks:Mark[],datasets:Dataset[],highlight:string|null=null,fadeLaser=false,tw=false):Mark[] {
  const byKey=new Map(datasets.flatMap(d=>d.rows.map(r=>[r.key,d] as const)));
  return marks.map(m=> {
    const d=byKey.get(m.spot.key);if(!d)return m;
    const tims=d.ref.kind.startsWith('tims'), polygon=tims&&tw&&(m.ellipse||m.polygon)?timsTwPolygon(m.spot):undefined;
    return {...m,...(polygon?{ellipse:undefined,polygon}:tims&&(tw?m.spot.values.tw_rho==null:m.spot.values.err_corr==null)?{ellipse:undefined,polygon:undefined}:{}),ink:accepted(m.spot)===false?'#888888':datasetColor(d.ref),marker:d.ref.style?.marker,dash:d.ref.style?.dash.split(' ').filter(Boolean).map(Number),strokeWidth:tims?2:.75,ellipseFillOpacity:tims?0:.08,layer:tims?1:0,opacity:(highlight&&highlight!==(d.group?.id??d.ref.ref_id)||fadeLaser&&!tims)?.25:tims?1:.5};
  });
}
export function parseSpec(value:unknown):CompilationSpec {
  const v=typeof value==='string'?JSON.parse(value):value;
  const known=(object:Record<string,unknown>,keys:string[])=>{if(Object.keys(object).some(k=>!keys.includes(k)))throw new Error('Unknown compilation spec field.');};
  if(!v||typeof v!=='object'||v.spec_version!==1)throw new Error('Unsupported compilation spec version.');
  known(v,['spec_version','datasets','samples','display']);
  if(!Array.isArray(v.datasets)||!Array.isArray(v.samples)||!v.samples.every((s:unknown)=>typeof s==='string'))throw new Error('Invalid compilation references.');
  if(v.datasets.length>500||v.samples.length>500)throw new Error('A compilation supports at most 500 references.');
  for(const r of v.datasets){
  if(!r||!['laicpms_session','tims_run','tims_date_revision','sample_results'].includes(r.kind)||typeof r.ref_id!=='string'||!r.filters||typeof r.visible!=='boolean'||typeof r.filters.accepted_only!=='boolean'||typeof r.filters.show_rejected_grey!=='boolean'||r.filters.disc_max_pct!==null&&(!Number.isFinite(r.filters.disc_max_pct)||r.filters.disc_max_pct<0||r.filters.disc_max_pct>100))throw new Error('Invalid dataset reference or filters.');
  known(r,['kind','ref_id','sample_ids','label','style','filters','visible']);known(r.filters,['accepted_only','show_rejected_grey','disc_max_pct','disc_definition']);
  if(typeof r.filters.disc_definition!=='string'||!r.filters.disc_definition.length||r.filters.disc_definition.length>200||r.sample_ids!==undefined&&(!Array.isArray(r.sample_ids)||!r.sample_ids.every((id:unknown)=>typeof id==='string'))||r.label!=null&&typeof r.label!=='string')throw new Error('Invalid dataset labels or filter definition.');
  if(r.style){known(r.style,['color_index','marker','dash']);if(!Number.isInteger(r.style.color_index)||r.style.color_index<0||r.style.color_index>255||typeof r.style.marker!=='string'||!r.style.marker.length||r.style.marker.length>40||typeof r.style.dash!=='string'||r.style.dash.length>40)throw new Error('Invalid dataset style.');}
  }
  if(new Set([...v.samples,...v.datasets.flatMap((r:DatasetRef)=>r.sample_ids??[])]).size>500)throw new Error('A compilation supports at most 500 sample references.');
  if(new Set(v.datasets.map((r:DatasetRef)=>`${r.kind}:${r.ref_id}`)).size!==v.datasets.length)throw new Error('Duplicate dataset reference.');
  if(!v.display||!['wetherill','tera_wasserburg'].includes(v.display.diagram)||!['internal','with_systematics'].includes(v.display.uncertainty_level))throw new Error('Invalid compilation display.');
  known(v.display,['diagram','uncertainty_level','decay_band','panels']);
  function finiteJson(o:unknown):boolean {
    if(typeof o==='number')return Number.isFinite(o);
    if(o===null||typeof o==='string'||typeof o==='boolean')return true;
    if(Array.isArray(o))return o.every(finiteJson);
    return typeof o==='object'&&Object.values(o as Record<string,unknown>).every(finiteJson);
  }
  if(typeof v.display.decay_band!=='boolean'||v.display.panels!==undefined&&(!v.display.panels||typeof v.display.panels!=='object'||Array.isArray(v.display.panels)||!finiteJson(v.display.panels)))throw new Error('Invalid compilation layout.');
  if(new TextEncoder().encode(JSON.stringify(v.display.panels??{})).length>4096)throw new Error('Compilation layout exceeds 4096 bytes.');
  return {...v,display:{...v.display,decay_band:v.display.decay_band===true,panels:v.display.panels??{}}};
}
export function buildSpec(refs:DatasetRef[],samples:string[],display:CompilationSpec['display'],original:CompilationSpec=newSpec()):CompilationSpec { return parseSpec({...original,spec_version:1,datasets:assignDatasetStyles(refs),samples,display}); }
const csvCell=(v:unknown)=>`"${String(v??'').replaceAll('"','""')}"`;
export function compilationCsv(datasets:Dataset[],level:string) {
  const keys=['206Pb/238U date','206Pb/238U date ±','207Pb/235U date','207Pb/235U date ±','207Pb/206Pb date','207Pb/206Pb date ±','disc%'];
  const lines=[['Dataset','Result','Sample','Uncertainty level','Accepted',...keys].map(csvCell).join(',')];
  for(const d of datasets)for(const r of levelRows(d,level))lines.push([d.ref.label,r.label,r.sampleName,uncertaintyLabel(d,level),accepted(r),...keys.map(k=>r.values[k] as Value)].map(csvCell).join(','));
  lines.push('',csvCell(`Dates in Ma; errors absolute 2σ. Discordance: ${discDefinition}. No fits.`));
  for(const d of datasets)lines.push(csvCell(`${d.ref.label}: ${basisFields.map(([key,label])=>`${label}: ${basisValue(d.basis[key])}`).join('; ')}; filters: ${JSON.stringify(d.ref.filters)}; revision: ${d.revision??'not recorded'}`));
  return lines.join('\r\n');
}

/** UI groups retain every pinned revision and its individual filters/provenance. */
export interface DatasetGroup extends Dataset { members: Dataset[]; id: string }
export const datasetGroupId = (d:Dataset) => d.group?.id ?? `${d.ref.kind}:${d.ref.ref_id}`;
export function styleDatasetGroups(datasets:Dataset[], preferred:Dataset[]=[]):Dataset[] {
  const representatives=new Map<string,DatasetRef>();
  for(const d of [...preferred,...datasets]){const id=datasetGroupId(d);if(!representatives.has(id))representatives.set(id,{...d.ref,ref_id:id});}
  const refs=assignDatasetStyles([...representatives.values()]);
  const styles=new Map([...representatives.keys()].map((id,i)=>[id,refs[i].style]));
  return datasets.map(d=>({...d,ref:{...d.ref,style:styles.get(datasetGroupId(d))}}));
}
export function groupDatasets(datasets:Dataset[]):DatasetGroup[] {
  const groups = new Map<string,Dataset[]>();
  for(const d of datasets){const id=datasetGroupId(d),members=groups.get(id)??[];members.push(d);groups.set(id,members);}
  return [...groups].map(([id,members])=>{
    const first=members[0],rows=members.flatMap(d=>d.rows),basis:Record<string,unknown>={};
    for(const field of new Set(members.flatMap(d=>Object.keys(d.basis)))) {
      const values=[...new Set(members.map(d=>basisValue(field==='common_pb'?d.basis.common_pb_identity??d.basis[field]:d.basis[field])))];
      basis[field]=values.length===1?first.basis[field]:[...new Set(members.map(d=>basisValue(d.basis[field])))].join(' / ');
    }
    return {...first,id,members,rows,basis,mineral:[...new Set(members.map(d=>d.mineral||'mineral not recorded'))].join(' / '),
      ref:{...first.ref,label:first.group?`Method: TIMS. Date: ${displayDate(first.date)}. Fractions: ${new Set(members.flatMap(d=>d.fractionId?[d.fractionId]:d.rows.map(r=>r.key))).size}`:first.ref.label},
      error:[...new Set(members.flatMap(d=>d.error?[d.error]:[]))].join(' ')||undefined,
      fractionId:members.length===1?first.fractionId:undefined};
  });
}
export function basisDifferences(datasets:Dataset[]):string[] {
  return basisFields.filter(([field])=>new Set(datasets.map(d=>basisValue(field==='common_pb'?d.basis.common_pb_identity??d.basis[field]:d.basis[field]))).size>1).map(([,label])=>label);
}
