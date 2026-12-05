// Generated invented registry and stored-result rows only; no lab data.
import { rows, runs, session, table } from './review';
import type { ParentSample, SampleSearchHit } from '../../src/lib/sample-discovery-api';
export const olderSession = { ...session, id:'search-older-session',session_key:'Invented older session',started_at:'2025-01-01T10:00:00Z',acquisition_count:1 };
export const olderSample = { ...rows[0], acquisition_id:'older-acquisition',sample_id:'search-cedar',sample_name:'Invented Cedar',label:'Invented_Cedar_1',session_id:olderSession.id };
export const searchHit: SampleSearchHit = {
  id:'search-cedar',name:'Invented Cedar',material:'rock',minerals:['zircon','apatite'],
  is_standard:false,reference_materials:[],
  sessions:[{id:olderSession.id,name:olderSession.session_key,date:olderSession.started_at,spot_count:1,acquisition_count:1,material:'zircon',preferred_run_id:'run-old'}],
  session_count:1,sessions_remaining:0,mounts:[{id:'mount-demo',label:'Invented mount'}],mount_count:1,mounts_remaining:0,tims_fraction_count:0,
};
// This standard is outside the loaded result rows: classification must come from search.
export const standardSearchHit: SampleSearchHit = {
  ...searchHit,id:'search-standard',name:'Invented standard',is_standard:true,reference_materials:['Invented reference'],
};
export const overviewSamples: ParentSample[] = Array.from({length:300},(_,i)=>({
  id:`overview-${i}`,name:`Sample ${String(i+1).padStart(3,'0')}`,material:'rock',spot_count:1,acquisition_count:1,
  standard_count:i>=290?1:0,unknown_count:i<290?1:0,is_standard:i>=290,reference_material_names:i>=290?['Invented reference']:[],
}));
export const overviewRows = overviewSamples.map((sample,i)=>({...rows[0], acquisition_id:`overview-acq-${i}`,spot_id:`overview-spot-${i}`,atlas_spot_id:`overview-atlas-${i}`,sample_id:sample.id,sample_name:sample.name,label:`${sample.name}_1`,kind:sample.is_standard?'primary_standard':'sample',reference_material_name:sample.is_standard?sample.name:''}));
export const searchFixtures:Record<string,unknown> = {
  // The older occurrence is deliberately outside the loaded picker page.
  '/v1/sessions': [session],
  '/v1/samples/search?q=cEd&limit=100':[searchHit],
  '/v1/samples/search?q=archive-alias&limit=100':[searchHit],
  '/v1/samples/search?q=standard&limit=100':[standardSearchHit],
  '/v1/samples/search?q=ced&limit=100':[searchHit,{...searchHit,id:'second',name:'Invented Cedar Two'}],
  ...Object.fromEntries(['Inv','ar','e'].map(q=>[`/v1/samples/search?q=${q}&limit=100`,[searchHit]])),
  // Older/partial replies may omit a preview field. Zero is a stored value.
  '/v1/samples/search?q=previews&limit=100':[
    {...searchHit,sessions:[
      ...searchHit.sessions,
      {id:'missing-count',date:'2025-01-01',name:'Invented older session'},
      {id:'missing-name',date:null,name:'',spot_count:0},
    ]},
    {...searchHit,id:'minerals-only',material:'',minerals:['', 'zircon', ' ', 'apatite'],sessions:[{id:'missing-fields',name:''}]},
    {...searchHit,id:'material-only',minerals:[''],sessions:[]},
  ],
  [`/v1/sessions/${olderSession.id}/reductions`]:[{...runs[0],id:'run-old',session_id:olderSession.id}],
  [`/v1/sessions/${olderSession.id}/results?run=preferred`]:{...table,session_id:olderSession.id,session_key:olderSession.session_key,rows:[olderSample],run:{...table.run,run_id:'run-old'}},
};
