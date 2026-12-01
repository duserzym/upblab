// Entirely invented capsule evidence. No lab data or calibration values.
import type { BlankUse, BlankStat } from '../../src/lib/tims-blank-api';
import { batch } from './tims';
export const blankUse = (patch: Partial<BlankUse> = {}): BlankUse => ({
  row_id:'invented-blank-observation',observation_id:'invented-blank-observation',fraction_id:batch.fractions[0].id,
  lab_id:batch.lab_id,batch_id:batch.id,capsule_set_id:batch.capsule_set_id,position:1,
  fraction_name:'Invented zircon',batch_label:'K · 2026-01-15',chemistry_date:'2026-01-15',mineral:'zircon',run_kind:'sample',
  eligibility:'eligible',eligibility_reason:'zircon: common Pb is attributed to capsule blank',used_on:'2026-01-20',date_basis:'measurement',
  source:'reduction_pbc',pb_blank_pg:'0.25',uncertainty_pg:null,uncertainty_sigma:null,
  current_date_id:'invented-date',current_ratio_id:'invented-ratio',date_revision_id:'invented-date',supersedes_id:null,
  publisher:'IDTIMS',engine_version:'invented',publication_key:'invented-date',source_hash:'invented-hash',note:'',
  created_at:'2026-01-21T00:00:00Z',created_by_id:'invented-account',snapshot_eligibility:'eligible',snapshot_reason:'zircon: common Pb is attributed to capsule blank',snapshot_mineral:'zircon',snapshot_run_kind:'sample',
  superseded:false,is_current:true,stale:false,eligibility_mismatch:false,...patch,
});
export const blankHistory: BlankUse[] = [
  blankUse(),
  blankUse({row_id:'invented-measured',observation_id:'invented-measured',fraction_id:'invented-lab-blank',fraction_name:'Invented blank run',run_kind:'lab_blank',mineral:null,source:'measured_lab_blank',pb_blank_pg:'0.20',uncertainty_pg:'0.02',uncertainty_sigma:2,used_on:'2026-02-01',eligibility_reason:'registered lab blank',date_revision_id:null,is_current:false}),
  blankUse({row_id:'invented-assumption',observation_id:'invented-assumption',source:'entered_assumption',pb_blank_pg:'0.30',uncertainty_pg:'0',uncertainty_sigma:1,date_revision_id:null,is_current:false}),
  blankUse({row_id:'invented-stale',observation_id:'invented-stale',pb_blank_pg:'0.45',stale:true,superseded:true,is_current:false,used_on:'2025-12-01'}),
  blankUse({row_id:'invented-apatite',fraction_id:'invented-apatite',fraction_name:'Invented apatite',mineral:'apatite',eligibility:'not_eligible',eligibility_reason:'apatite: common Pb would inflate the apparent blank',pb_blank_pg:'9'}),
  blankUse({row_id:'invented-unknown',fraction_id:'invented-unknown',fraction_name:'Invented unknown mineral',mineral:null,eligibility:'unknown',eligibility_reason:'mineral not recorded',source:'not_recorded',observation_id:null,pb_blank_pg:null}),
  blankUse({row_id:'invented-missing',fraction_id:'invented-missing',fraction_name:'Invented missing blank',source:'not_recorded',observation_id:null,pb_blank_pg:null}),
];
export const blankStat = (patch:Partial<BlankStat>={}):BlankStat=>({
  bin_key:'2026-01',set_key:'',batch_label:null,bin_date:'2026-01-01',n:3,n_uses:5,
  mean_pg:'0.30',median_pg:'0.30',sd_pg:'0.10',min_pg:'0.20',max_pg:'0.40',n_with_uncertainty:2,n_weighted:1,n_without_uncertainty:1,n_zero_uncertainty:1,
  weighted_mean_pg:'0.20',weighted_uncertainty_pg:'0.01',weighted_uncertainty_sigma:1,
  excluded_uses:2,not_recorded_uses:2,stale_observations:1,eligibility_mismatches:0,n_reduction_pbc:1,n_measured_lab_blank:1,n_entered_assumption:1,
  excluded_reasons:{'apatite: common Pb would inflate the apparent blank':1,'mineral not recorded':1},
  not_recorded_reasons:{'no observation recorded for current capsule use':2},...patch,
});
export const blankStatistics=[blankStat(),blankStat({bin_key:'2026-02',bin_date:'2026-02-01',mean_pg:'0.40',sd_pg:'0.12',weighted_mean_pg:'0.35'})];
export const historyPath=(set=batch.capsule_set_id,position=1,kind='both',all=false,after?:string)=>`/v1/tims/capsule-sets/${encodeURIComponent(set)}/positions/${position}/blank-history?${new URLSearchParams({limit:'200',kind,eligibility:all?'all':'eligible',...(after?{after}:{})})}`;
export const seriesPath=(level:'set'|'all',bin='batch',kind='both',group=false)=>`${level==='set'?`/v1/tims/capsule-sets/${batch.capsule_set_id}/blank-series`:'/v1/tims/capsule-blank-series'}?${new URLSearchParams({limit:'200',bin,kind,...(group?{group:'set'}:{})})}`;
export const blankFixtures:Record<string,unknown>={
  ...Object.fromEntries(['both','blank','zircon'].flatMap(kind=>[false,true].map(all=>[historyPath(undefined,1,kind,all),{capsule_set_id:batch.capsule_set_id,position:1,items:blankHistory.filter(r=>(all||r.eligibility==='eligible')&&(kind==='both'||kind==='blank'&&r.run_kind==='lab_blank'||kind==='zircon'&&r.run_kind==='sample'&&r.mineral==='zircon'))}]))),
  ...Object.fromEntries((['set','all'] as const).flatMap(level=>['batch','month'].flatMap(bin=>['both','blank','zircon'].flatMap(kind=>[false,true].map(group=>[seriesPath(level,bin,kind,group),{bin,group:group?'set':null,uncertainty_formula:'Server-supplied uncertainty formula',items:group?blankStatistics.flatMap(r=>[blankStat({...r,set_key:batch.capsule_set_id}),blankStat({...r,set_key:'invented-other-set',mean_pg:'0.50'})]):blankStatistics}]))))),
};
