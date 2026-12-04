// Wholly invented records. Keys/nulls follow the response contract; no captured
// identifiers, names, dates, numbers or canonical JSON are copied from a sample.
import { workbenchFixtures } from './review5b';
import { concordia, U238_U235 } from '../../src/lib/concordia';
import { datasetRef, buildSpec, newSpec } from '../../src/lib/compilation';
import type { FractionOut,SourceOut } from '../../src/lib/tims-api';
import type { Acquisition, ReductionFraction, Revision } from '../../src/lib/tims-reduction-api';
export const realSample='invented-structure-sample',realName='Invented response structure';
export const realMount='invented-structure-mount';
export const realGrains=['invented-structure-A','invented-structure-B','invented-structure-C'];
const memberships=[0,0,0,1,1,2,2,2,2];
export const realLaser=Array.from({length:314},(_,i)=>{
 const grain=i<9?memberships[i]:i===9?3:i<276?i:10+(i-276),age=i<9?[592.4,831.2,595.8,581.3,624.2,590.6,642.8,2743.6,612.4][i]:1800+i;
 const [x,y]=concordia(age*1e6),r76=x/y/U238_U235;
 const row:Record<string,unknown>={session_id:`invented-structure-session-${i>=292?4:i<3?1:i<5?0:i<9?2:3}`,session_key:`Invented laser campaign ${i>=292?5:i<3?2:i<5?1:i<9?3:4}`,
  run_id:`invented-structure-reduction-${i>=292?4:i<3?1:i<5?0:i<9?2:3}`,is_preferred:true,acquisition_id:`invented-structure-acquisition-${i}`,spot_id:`invented-structure-spot-${i}`,
  session_mineral:i>=292?'rutile':'zircon',atlas_spot_id:`invented-structure-atlas-spot-${i}`,atlas_project_id:'invented-structure-atlas',label:`Invented laser ${i+1}`,kind:'sample',sample_id:realSample,sample_name:realName,
  grain_id:i<9?realGrains[grain]:i===9?'invented-structure-D':`invented-structure-laser-only-${grain}`,grain_label:i<9?String.fromCharCode(65+grain):`Laser ${i}`,
  mount_id:realMount,'207Pb/235U':x,'206Pb/238U':y,'207Pb/206Pb':r76,'238U/206Pb':1/y,
  '207Pb/235U_age':age,'206Pb/238U_age':age,'207Pb/206Pb_age':age,
  'disc%':1,preferred_date:age,preferred_date_2e:1,preferred_date_method:'206Pb/238U',preferred_date_pass:i<292,
  automatic_flags:'',err_corr:.6,err_corr_no_calibration:.6,err_corr_with_calibration:.6,tw_rho:-.5,tw_rho_no_calibration:-.5,tw_rho_with_calibration:-.5};
 for(const [isotope,ratio] of [['207Pb/235U',x],['206Pb/238U',y],['207Pb/206Pb',r76],['238U/206Pb',1/y]] as const){
  for(const suffix of ['','_no_calibration','_with_calibration'])row[isotope+'_2e'+suffix]=ratio*.002;
 }
 for(const isotope of ['207Pb/235U','206Pb/238U','207Pb/206Pb'])for(const suffix of ['','_no_calibration','_with_calibration']){
  row[isotope+'_age_2e'+suffix]=1;
 }
 if(i%5===1||i%5===2){row['208Pb/232Th']=.03;row['208Pb/232Th_age']=age;for(const suffix of ['','_no_calibration','_with_calibration']){row['208Pb/232Th_2e'+suffix]=.0001;row['208Pb/232Th_2e'+suffix+'%']=.3;row['208Pb/232Th_age_2e'+suffix]=1;row['208Pb/232Th_age_2e'+suffix+'%']=.2;}}
 if(i%5===3){row['208Pb/232Th']='Not recorded';row['208Pb/232Th_age']='Not recorded';row['206Pb/204Pb']=1000;row['206Pb/204Pb_2e']=10;}
 for(const isotope of ['207Pb/235U','206Pb/238U','207Pb/206Pb','238U/206Pb'])for(const suffix of ['','_no_calibration','_with_calibration'])row[isotope+'_2e'+suffix+'%']=.2;
 for(const isotope of ['207Pb/235U','206Pb/238U','207Pb/206Pb'])for(const suffix of ['','_no_calibration','_with_calibration'])if(typeof row[isotope+'_age_2e'+suffix]==='number')row[isotope+'_age_2e'+suffix+'%']=.2;
 for(const isotope of ['207Pb/206Pb','206Pb/238U','208Pb/232Th']){row[isotope+'_session_correction_1s']=.001;row[isotope+'_session_correction_extrapolated']=false;}
 for(const element of ['Si','Mn','Fe','Pb','Th','U','Zr','Nb','Hf','Ta','V','Cr']){row[element]=10+i;row[element+'_95CI']=.1;}
 Object.assign(row,{'Th/U':.2,'206Pb/208Pb':12,'206Pb/208Pb_2e':.1,'disc_2e%':.2,ratio_aggregation:'Invented aggregation','206Pb/204Pb_aggregation':'Invented aggregation'});
 return row;
});
// Explicit optional-column variant used to isolate the old whole-dataset guard.
// This is not asserted to describe the redacted/unshown real laser rows.
export const optionalUncertaintyLaser=realLaser.map((row,i)=>{
 const copy={...row};if(i<3||i>=5&&i<9)for(const suffix of ['','_no_calibration','_with_calibration']){delete copy['207Pb/206Pb_age_2e'+suffix];delete copy['207Pb/206Pb_age_2e'+suffix+'%'];}return copy;
});
const structureSource=(i:number):SourceOut=>({id:`invented-structure-source-${i}`,atlas_grain_id:`invented-structure-atlas-grain-${i}`,grain_id:i===3?'invented-structure-D':realGrains[i]??'invented-retired-grain',grain_label:i===3?'D':String.fromCharCode(65+i),
 mount_id:realMount,mount_label:'Invented structure mount',spot_id:`invented-structure-spot-${[0,3,5,9][i]??99}`,atlas_spot_id:`invented-structure-atlas-spot-${[0,3,5,9][i]??99}`,
 loose_grain_id:null,retired_at:null,created_at:'2026-10-01',updated_at:'2026-10-01',created_by_id:'invented-analyst',loose_grain_label:null,spot_label:`Invented source ${i}`,is_fragment:false,fragment_note:'',note:'',retired_by_id:null,retired_by_name:null,replaced_by_id:null});
const predecessor={sample_weight_mg:null,sample_weight_estimated:true,id:'invented-structure-retired-fraction',name:'Invented retired fraction',sample_name:realName,retired_at:'2026-09-30',retired_by_name:'Invented analyst',sources:[{...structureSource(9),retired_at:'2026-09-30',retired_by_id:'invented-analyst',retired_by_name:'Invented analyst',replaced_by_id:'invented-replacement-source'}]};
export const realFractions:FractionOut[]=Array.from({length:5},(_,i):FractionOut=>({lab_id:'invented-lab',mineral:'zircon',status:'measured',batch_id:'invented-batch',capsule_number:i+1,capsule_label:`Invented capsule ${i+1}`,capsule_set_name:'Invented capsule set',notes:'',created_at:'2026-10-01',updated_at:'2026-10-01',created_by_id:'invented-analyst',retired_at:null,retired_by_id:null,replaced_by_id:null,id:`invented-structure-fraction-${i}`,name:i===3?'z5':i===4?'z4':`z${i+1}`,run_kind:'sample',sample_weight_mg:i===4?null:'0.012',sample_weight_estimated:true,sample:{id:realSample,name:realName},sources:i===4?[]:[structureSource(i)],replaced_sources:[],replaces:i===4?predecessor:null}));
export const realDates:Revision[]=realFractions.slice(0,3).map((f,i)=>{
 const age=[619.8,608.2,614.6][i],[ratio75,ratio68]=concordia(age*1e6);
 return {id:`invented-structure-date-${i}`,lab_id:'invented-lab',created_at:'2026-11-20T12:00:00Z',created_by_id:'invented-analyst',created_by_name:'Invented analyst',fraction_id:f.id,parent_id:null,engine_version:'Invented/1',revision_hash:'invented-hash',row_hash:'invented-row-hash',ratio_revision_id:`invented-ratio-${i}`,spike_version_id:'invented-spike',spike_hash:'invented-spike-hash',constants_hash:'invented-constants-hash',settings_hash:'invented-settings-hash',diagnostic_substitutions:[{message:'Invented diagnostic'}],warnings:Array.from({length:i===2?11:10},()=> 'Invented warning'),is_current:true,ever_approved:true,is_stale:false,
 date68_ma:age,date68_2s_ma:.05,date75_ma:age,date75_2s_ma:.2,date76_ma:age,date76_2s_ma:2,
 ratio68,ratio68_2s_pct:.01,ratio75,ratio75_2s_pct:.02,ratio76:ratio75/ratio68/U238_U235,ratio76_2s_pct:.02,rho75_68:.7,
 th_u:.2,pb206_star_1e13_mol:.8,pbc_pg:.2,pb_star_pbc:20,constants_version:'Invented constants',canonical_payload:'{}',canonical_results:'{}',settings_canonical_json:'{}'};
});
const fileKinds=[[ [false,false,false,true],[false,false,true] ],[[false,true,false],[true,false,false]],[[false,true],[true,false,false],[false,false,true],[false,false,true]],[[false,false,true],[true,false],[false,true]]];
const runRecord=(fraction:string,index:number,bundles:boolean[])=>({id:`invented-structure-tims-run-${fraction}-${index}`,lab_id:'invented-lab',created_at:'2026-11-01T00:00:00Z',created_by_id:'invented-analyst',created_by_name:'Invented analyst',
 files:bundles.map((bundle,j)=>({id:`invented-file-${fraction}-${index}-${j}`,lab_id:'invented-lab',created_at:'2026-11-01T00:00:00Z',created_by_id:'invented-analyst',created_by_name:'Invented analyst',acquisition_id:`invented-structure-tims-run-${fraction}-${index}`,kind:bundle?'trip' as const:'raw' as const,original_name:`invented-file-${j}`,blob_id:bundle?null:`invented-blob-${fraction}-${index}-${j}`,bundle_id:bundle?`invented-bundle-${fraction}-${index}-${j}`:null,sha256:'invented-file-hash',size_bytes:32,file_count:1})),
 content_key:`invented-content-${fraction}-${index}`,fraction_id:fraction,role:null,element:index%2?'U' as const:'Pb' as const,barrel:'Invented barrel',position:'Invented position',run_name:`Invented acquisition ${index}`,instrument:'Invented TIMS',acquired_at:null,state:'usable' as const,note:''});
export const realRuns:Acquisition[]=realFractions.slice(0,4).flatMap((f,i)=>fileKinds[i].map((bundles,j)=>runRecord(f.id,j,bundles)));
// The independent acquisition page has 75 rows; most belong to other samples.
export const realAcquisitions:Acquisition[]=[...Array.from({length:64},(_,i)=>runRecord(`invented-unrelated-fraction-${i}`,i,[[true,false],[false,true,false],[true,false,false],[false,true,false],[true,false,false]][i%5])),...realRuns];
const ratioSummary=(i:number)=>{
 const values:Record<string,number|null>={rho_pb:.6};
 for(const ratio of ['206_204','206_207','206_205','207_205','204_205','208_205','202_205','238_235','233_235','238_233']){values['r'+ratio]=ratio==='202_205'?null:1.2;values['r'+ratio+'_se_pct']=ratio==='202_205'?null:.1;}
 return {id:`invented-ratio-${i}`,lab_id:'invented-lab',created_at:'2026-11-20T12:00:00Z',created_by_id:'invented-analyst',created_by_name:'Invented analyst',fraction_id:realFractions[i].id,revision_hash:'invented-ratio-hash',row_hash:'invented-ratio-row-hash',parent_id:null,is_current:true,ever_approved:true,parameters_id:'invented-parameters',session_blob_id:'invented-session-blob',app_version:'Invented/1',engine_version:'Invented/1',warnings:Array(4).fill('Invented warning'),measured_correlations:{...Object.fromEntries(Array.from({length:17},(_,j)=>[`Invented correlation ${j+1}`,.2])),'rho 206Pb/205Pb|207Pb/205Pb':.6},...values};
};
const dateSummary=(detail:Revision)=>{const {canonical_payload,canonical_results,settings_canonical_json,...summary}=detail;return summary;};
export const realOverview:ReductionFraction[]=realFractions.map((f,i)=>{
 const detail=realDates[i];
 const summary=detail?dateSummary(detail):null;
 return {sample_weight_mg:f.sample_weight_mg,sample_weight_estimated:true,fraction_id:f.id,sample_id:realSample,batch_id:'invented-batch',name:f.name,runs:realRuns.filter(r=>r.fraction_id===f.id),runs_truncated:false,current_ratio:i<3?ratioSummary(i):null,latest_ratio:i<3?ratioSummary(i):null,current_date:summary,latest_date:summary,ratio_revision_count:i<3?1:0,date_revision_count:i<3?1:0,date_stale:false};
});
export const availableAnalysisOverview=realOverview.map(f=>({...f,runs:f.runs.map((r,i)=>({...r,acquired_at:i===1?'2026-10-12T10:00:00Z':null}))}));
export const realSaved={id:'invented-structure-compilation',lab_id:'invented-lab',name:'Invented stored selection',description:'',visibility:'private',revision:1,
 spec:buildSpec([...Array.from({length:5},(_,i)=>datasetRef('laicpms_session',`invented-structure-session-${i}`,`Invented laser campaign ${i+1}`,[realSample])),...realDates.map((d,i)=>datasetRef('tims_date_revision',d.id,`z${i+1} · Unknown analysis date`,[realSample]))],[realSample],newSpec().display)};
export const realFixtures:Record<string,unknown>={...workbenchFixtures,
 '/v1/samples?limit=200&q=':[{id:realSample,name:realName}],
 [`/v1/samples/${realSample}`]:{id:realSample,name:realName},[`/v1/mounts/${realMount}`]:{id:realMount,label:'Invented structure mount'},
 [`/v1/samples/${realSample}/results?limit=200`]:{columns:Array.from({length:162},(_,i)=>Object.keys(realLaser[0])[i]??`Invented extra column ${i}`),rows:realLaser},
 [`/v1/fractions?limit=200&sample=${realSample}`]:realFractions,[`/v1/samples/${realSample}/loose-grains?limit=200`]:[],
 [`/v1/tims/reduction/fractions?limit=200&sample_id=${realSample}`]:realOverview,
 '/v1/tims/reduction/date-revisions/details':{items:realDates,missing_ids:[],remaining_ids:[],too_large_ids:[],partial:false,max_response_bytes:1000000},
 '/v1/tims/reduction/acquisitions?limit=200':realAcquisitions,
 '/v1/compilations?limit=200':[{...realSaved,spec:undefined}],[`/v1/compilations/${realSaved.id}`]:realSaved,
};

export const availableAnalysisFixtures={...realFixtures,[`/v1/tims/reduction/fractions?limit=200&sample_id=${realSample}`]:availableAnalysisOverview};
