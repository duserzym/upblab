// Invented values and identities only. No real lab or registry records.
import {batch} from './tims';
import {blankFixtures} from './tims-blanks';
import type {BatchDetail} from '../../src/lib/tims-api';
import {rows as laserRows,session} from './review';
import {concordia,U238_U235} from '../../src/lib/concordia';
import {datasetRef,buildSpec,newSpec} from '../../src/lib/compilation';
export const sampleId=batch.fractions[0].sample.id;
export const sampleName='SF (invented)';
// Ten fractions in one invented run; the first two retain their original IDs.
export const reviewBatch:BatchDetail={...batch,
  fractions:Array.from({length:10},(_,i)=>i<2?{...batch.fractions[i],sample_weight_mg:i===0?'0.010000':null,sample_weight_estimated:true,sample:{...batch.fractions[0].sample,name:sampleName},status:'measured'}:{...batch.fractions[0],sample:{...batch.fractions[0].sample,name:sampleName},id:`invented-fraction-${i+1}`,name:`z${i+1}`,capsule_number:i+1,capsule_label:`K${i+1}`,status:'measured',sources:[]}),
  fraction_step_records:batch.fraction_step_records.map(r=>({...r,outcome:'survived'})),
  capsule_map:Object.fromEntries(Array.from({length:10},(_,i)=>[String(i+1),i<2?batch.fractions[i].id:`invented-fraction-${i+1}`])),
  steps:batch.steps.map((step,i)=>({...step,performed_on:`2026-11-${String(24+i).padStart(2,'0')}`})),
};
export const fractionAges=[550.12,550.14,550.115,550.125,550.13,550.135,550.11,550.12,553.8,548.6];
export const dates=reviewBatch.fractions.map((f,i)=>{
  const age=fractionAges[i],[ratio75,ratio68]=concordia(age*1e6),ratio76=ratio75/ratio68/U238_U235;
  return {lab_id:batch.lab_id,created_by_id:'invented-analyst',parent_id:null,author_id:'invented-analyst',engine_version:'Synthetic/1',revision_hash:'a'.repeat(64),warnings:[],id:`invented-date-${i+1}`,fraction_id:f.id,created_at:'2026-11-30T12:00:00Z',created_by_name:'Invented analyst',is_current:true,ever_approved:true,is_stale:false,date68_ma:age,date68_2s_ma:.03,date75_ma:age,date75_2s_ma:.18,date76_ma:age,date76_2s_ma:2.1,ratio68,ratio68_2s_pct:.006,ratio75,ratio75_2s_pct:.04,ratio76,ratio76_2s_pct:.04,rho75_68:.7,pbc_pg:.25,spike_version_id:'synthetic-version',constants_version:'Jaffey / Hiess',canonical_results:JSON.stringify({'disc%':.1,'basis':{common_pb:'Invented TIMS blank',internal_available:true},'206Pb/238U date':age,outlier:i>=8,interpretation:i===8?'Inheritance':i===9?'Pb loss':'Cluster'}),settings_canonical_json:'{"common_pb":"Invented TIMS blank"}'};
});
export const laserSessions=[session,{...session,id:'invented-la-session-2',session_key:'Invented_SF_LA_2'},{...session,id:'invented-la-session-3',session_key:'Invented_SF_LA_3'}];
export const compileLaserRows=laserSessions.flatMap((s,j)=>Array.from({length:[30,28,32][j]},(_,i)=>{
  // Deterministic invented clouds; RM B is offset by 1%. Last two spots
  // in each session have stored discordance, rather than ordered curve centres.
  const centre=550*(j===2?1.01:1),age=centre+Math.sin(i*2.399+j)*2.4;
  const [cx,cy]=concordia(age*1e6),discordant=i>=[30,28,32][j]-2;
  const x=cx*(1+.004*Math.cos(i*1.73+j)),y=cy*(1+.005*Math.sin(i*2.13+j)- (discordant ? .05 : 0));
  const e75=x*(.014+(i%6)*.001),e68=y*(.011+(i%6)*.001),rho=.3+(i%9)*.05;
  const age68=age*(discordant ? .95 : 1)+Math.sin(i*2.13+j)*2.6,template=laserRows[i%8];
  return {...template,acquisition_id:`invented-la-${j}-${i}`,label:`SF-${j+1}-${i+1}`,sample_id:sampleId,sample_name:sampleName,session_id:s.id,session_key:s.session_key,session_started_at:`2026-11-${24+j}T10:00:00Z`,instrument:'Invented laser',reference_materials:j===2?'Invented RM B':'Invented RM A',preferred_date_pass:true,run_id:`invented-la-run-${j}`,preferred_date:age68,preferred_date_2e:8,'206Pb/238U_age':age68,'206Pb/238U_age_2e':8,'207Pb/206Pb_age':age,'207Pb/235U_age':age,'207Pb/235U_age_2e':9,'207Pb/235U':x,'207Pb/235U_2e':e75,'206Pb/238U':y,'206Pb/238U_2e':e68,err_corr:rho,err_corr_no_calibration:rho,'disc%':discordant?5:1.5,automatic_flags:discordant?'discordant':'',outlier:discordant,'238U/206Pb':1/y,'238U/206Pb_2e':e68/y**2,'207Pb/206Pb':x/y/U238_U235,'207Pb/206Pb_2e':x/y/U238_U235*.014,tw_rho:-.45,basis:{common_pb:'Invented LA model',primary_reference_material:j===2?'Invented RM B':'Invented RM A',internal_available:true}};
}));
export const acquisitions=reviewBatch.fractions.map((f,i)=>({lab_id:batch.lab_id,created_at:'2026-11-30T12:00:00Z',created_by_id:null,created_by_name:null,element:'Pb' as const,state:'usable' as const,note:'',files:[],id:`invented-acquisition-${i}`,fraction_id:f.id,run_name:'Invented Pb run',instrument:'Invented TIMS',acquired_at:'2026-11-30T12:00:00Z'}));
export const overview=reviewBatch.fractions.map((f,i)=>({sample_weight_mg:f.sample_weight_mg??null,sample_weight_estimated:f.sample_weight_estimated??true,fraction_id:f.id,sample_id:sampleId,batch_id:batch.id,name:f.name,runs:[acquisitions[i]],runs_truncated:false,current_ratio:null,latest_ratio:null,ratio_revision_count:0,current_date:dates[i],latest_date:dates[i],date_revision_count:1,date_stale:false}));
export const savedSpec=buildSpec([datasetRef('laicpms_session',session.id,session.session_key,[sampleId]),datasetRef('tims_date_revision',dates[0].id,`${batch.fractions[0].name} · 2026-11-30`,[sampleId])],[sampleId],newSpec().display);
export const saved={id:'invented-compilation',lab_id:batch.lab_id,name:'Invented mixed compilation',description:'',visibility:'private',revision:2,spec:savedSpec,archived_at:null};
export const workbenchFixtures:Record<string,unknown>={
  ...blankFixtures,
  '/v1/labs?limit=200':[{id:batch.lab_id,name:'Invented lab',my_role:'member'}],
  '/v1/samples?limit=200&q=':[{id:sampleId,name:sampleName}],
  '/v1/compilations?limit=200':[{...saved,spec:undefined}],
  [`/v1/compilations/${saved.id}`]:{...saved,resolution:[{kind:'laicpms_session',ref_id:session.id,changed_since_saved:true,reason:'Session was re-reduced since saved.'}]},
  [`/v1/tims/reduction/acquisitions?limit=200`]:acquisitions,
  [`/v1/tims/reduction/fractions?${new URLSearchParams({limit:'200',fraction_ids:acquisitions.map(a=>a.fraction_id).join(',')})}`]:overview,
  [`/v1/tims/reduction/fractions?limit=200&sample_id=${sampleId}`]:overview,
  '/v1/tims/reduction/date-revisions/details':{items:dates,missing_ids:[],remaining_ids:[],too_large_ids:[],partial:false},
  [`/v1/tims/batches/${batch.id}`]:reviewBatch,
  [`/v1/samples/${sampleId}/results?limit=200`]:{rows:compileLaserRows},
  ...Object.fromEntries(reviewBatch.fractions.flatMap((f,i)=>[[`/v1/history/fraction/${f.id}?limit=200`,[{id:'invented-history',at:'2026-11-30',actor:'Invented analyst',action:'fraction.update'}]],[`/v1/tims/reduction/date-revisions?limit=200&fraction_id=${f.id}`,[dates[i]]]])),
};
