// Small, entirely invented cross-method sample: eight registered grains and one unlinked row.
import { workbenchFixtures, reviewBatch, sampleId, dates, acquisitions, overview } from './review5b';
import { rows, session, table, mount } from './review';
export const grainLaser=Array.from({length:9},(_,i)=>({...rows[i%8],
  acquisition_id:`colour-la-${i}`,spot_id:`colour-spot-${i}`,label:`Invented LA ${i+1}`,
  sample_id:sampleId,sample_name:'Colour demo (invented)',session_id:session.id,session_key:session.session_key,
  grain_id:i<8?`colour-grain-${i}`:null,grain_label:i<8?`G${i+1}`:null,mount_label:'Invented mount',
  kind:'sample',is_reference:false,preferred_date_pass:true,
  basis:{uncertainty:'internal',internal_available:true},
}));
export const grainFractions=reviewBatch.fractions.slice(0,9).map((f,i)=>({...f,
 sample:{id:sampleId,name:'Colour demo (invented)'},sources:i===8?[]:[{...reviewBatch.fractions[0].sources[0],
 id:`colour-source-${i}`,grain_id:i===3?null:`colour-grain-${i}`,grain_label:i===3?null:`G${i+1}`,
 mount_id:mount.id,mount_label:'Invented mount',spot_id:i===3?null:`colour-spot-${i}`,
 loose_grain_id:i===3?'colour-loose':null,retired_at:null,
 }],
}));
export const grainDates=dates.slice(0,9);
const grainAcquisitions=acquisitions.slice(0,9);
export const grainFixtures:Record<string,unknown>={...workbenchFixtures,
 '/v1/samples?limit=200&q=':[{id:sampleId,name:'Colour demo (invented)'}],
 [`/v1/sessions/${session.id}/results?run=preferred`]:{...table,rows:grainLaser},
 [`/v1/sessions/${session.id}/results?run=run-preferred`]:{...table,rows:grainLaser},
 [`/v1/samples/${sampleId}/results?limit=200`]:{rows:grainLaser},
 [`/v1/fractions?limit=200&sample=${sampleId}`]:grainFractions,
 [`/v1/fractions?limit=500&mount=${mount.id}`]:grainFractions,
 [`/v1/samples/${sampleId}/loose-grains?limit=200`]:[{id:'colour-loose',grain:{id:'colour-grain-3',label:'G4',mount_id:mount.id,mount_label:'Invented mount'}}],
 '/v1/tims/reduction/acquisitions?limit=200':grainAcquisitions,
 [`/v1/tims/reduction/fractions?${new URLSearchParams({limit:'200',fraction_ids:grainAcquisitions.map(a=>a.fraction_id).join(',')})}`]:overview.slice(0,9),
 [`/v1/tims/reduction/fractions?limit=200&sample_id=${sampleId}`]:overview.slice(0,9),
 '/v1/tims/reduction/date-revisions/details':{items:grainDates,missing_ids:[],remaining_ids:[],too_large_ids:[],partial:false},
 [`/v1/tims/batches/${reviewBatch.id}`]:{...reviewBatch,fractions:grainFractions},
};
