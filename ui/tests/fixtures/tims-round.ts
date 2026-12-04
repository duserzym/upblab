// Invented review records, deliberately spanning two sets and batches.
import {workbenchFixtures,reviewBatch,overview,dates,sampleId,sampleName,acquisitions} from './review5b';
import {mountResults,mount} from './review';
export {sampleId,sampleName};
export const roundBatch=structuredClone(reviewBatch);
roundBatch.recipe_snapshot=[{method_code:'SP-TIMS-CA',parameters:{temperature_c:190,duration_h:12,acid:'29 M HF'}}];
const ca=roundBatch.steps.find(step=>step.method_code==='SP-TIMS-CA')!;
roundBatch.fraction_step_records=[{...roundBatch.fraction_step_records[0],fraction_id:roundBatch.fractions[0].id,step_id:ca.id,parameters:{temperature_c:200},performed_on:'2026-11-28',operator_name:'Invented analyst with a long recorded display name'}];
export const otherBatch={...roundBatch,id:'invented-round-batch-two',started_on:'2026-12-01',capsule_set:{...roundBatch.capsule_set,id:'invented-round-set-two',name:'Invented second set'},fractions:roundBatch.fractions.slice(7).map((fraction,index)=>({...fraction,batch_id:'invented-round-batch-two',capsule_set_name:'Invented second set',capsule_number:index+1,capsule_label:`B${index+1}`}))};
export const roundFractions=[...roundBatch.fractions.slice(0,7),...otherBatch.fractions];
export const engineMean={date_type:'206Pb/238U',sample_id:sampleId,value:550.125,two_sigma:.012,n:8,mswd:1.1,included_fraction_ids:roundFractions.slice(0,8).map(f=>f.id)};
export const roundDates=dates.map((date,index)=>({...date,canonical_results:JSON.stringify({...JSON.parse(date.canonical_results),
  '206Pb/238U (Th-corrected) date':Number(date.date68_ma)+.1,'206Pb/238U (Th-corrected) date ±':.04,
  '207Pb/235U (Pa-corrected) date':Number(date.date75_ma)+.2,'207Pb/235U (Pa-corrected) date ±':.2,
  '206Pb/238U date (DS74 common-Pb-corrected)':Number(date.date68_ma)+.05,'206Pb/238U date (DS74 common-Pb-corrected) ±':.05,
  ...(index===0?{weighted_mean:engineMean}:{})})}));
export const roundOverview=overview.map((row,index)=>({...row,batch_id:roundFractions[index].batch_id,current_date:roundDates[index],latest_date:roundDates[index]}));
const summary=(batch:typeof roundBatch)=>({...batch,schedule:batch.steps.map(step=>({step_id:step.id,method_code:step.method_code,step_name:step.method_name,date:step.performed_on??'2026-11-28',capsule_count:10,minerals:['zircon'],temperature_c:step.parameters.temperature_c as number,parameters:step.parameters}))});
export const roundFixtures={...workbenchFixtures,
  [`/v1/tims/batches/${roundBatch.id}`]:roundBatch,
  [`/v1/tims/batches/${otherBatch.id}`]:otherBatch,
  [`/v1/tims/reduction/fractions?${new URLSearchParams({limit:'200',fraction_ids:acquisitions.map(a=>a.fraction_id).join(',')})}`]:roundOverview,
  '/v1/tims/reduction/date-revisions/details':{items:roundDates,missing_ids:[],remaining_ids:[],too_large_ids:[],partial:false},
  [`/v1/tims/reduction/fractions?limit=200&sample_id=${sampleId}`]:roundOverview,
  [`/v1/fractions?limit=200&sample=${sampleId}`]:roundFractions,
  [`/v1/tims/batches?limit=200&sample=${sampleId}`]:[summary(roundBatch),summary(otherBatch)],
  [`/v1/mounts/${mount.id}/results?limit=200`]:mountResults,
  '/v1/grains/grain-1/fractions?limit=500':roundFractions.filter(fraction=>fraction.sources.some(source=>source.grain_id==='grain-1')),
  '/v1/samples?limit=200&q=':[{id:sampleId,name:sampleName}],
};
