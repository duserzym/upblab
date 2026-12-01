import { expect, it } from 'vitest';
import { sampleWeight, sampleWeightPatch, sampleWeightLabel, sampleWeightKey, sampleWeightChanges } from './tims-sample-weight';
import { bulkPayload } from './tims-group';
import { batch } from '../../tests/fixtures/tims';
it.each([['0.01','0.01'],['0.000001','0.000001'],['999.123456','999.123456'],['1000','1000'],['1000.000000','1000'],['1.230000','1.23'],['0.010000','0.01'],['10.000010','10.00001']])('canonicalizes exact supported decimal %s without binary conversion', (value,canonical)=>expect(sampleWeight(value)).toBe(canonical));
it.each(['0','0.000000','-0.01','+1','NaN','Infinity','1e-6','0.0000001','1.0000000','1000.000001','1001','01.00','.01',' 0.01','0.01 ',' ','\n','0.01\n'])('rejects invalid or unsupported weight %j',value=>expect(()=>sampleWeight(value)).toThrow());
it('leaves missing mass explicit and estimated by default, with independently edited metadata',()=>{
  expect(sampleWeight('')).toBeNull();
  expect(sampleWeightPatch('0.010000',false)).toEqual({sample_weight_mg:'0.01',sample_weight_estimated:false});
  expect(sampleWeightPatch('',true,true,false)).toEqual({sample_weight_mg:null});
  expect(sampleWeightPatch('invalid but untouched',false,false,true)).toEqual({sample_weight_estimated:false});
  expect(sampleWeightLabel({sample_weight_mg:null,sample_weight_estimated:false})).toBe('Not recorded');
  expect(sampleWeightLabel({sample_weight_mg:'0.010000'})).toBe('0.01 mg (estimated)');
  expect(sampleWeightLabel({sample_weight_mg:'0.000001',sample_weight_estimated:false})).toBe('0.000001 mg (measured)');
});
it('compares equivalent stored and audit spellings without mixed groups or no-op writes',()=>{
  const fractions=[{sample_weight_mg:'0.010000',sample_weight_estimated:true},{sample_weight_mg:'0.01'}];
  expect(new Set(fractions.map(sampleWeightKey)).size).toBe(1);
  expect(sampleWeightChanges(fractions,'0.0100',true,true,true)).toEqual({});
  expect(sampleWeightChanges(fractions,'0.0100',false,true,true)).toEqual({sample_weight_estimated:false});
  expect(sampleWeightChanges([{sample_weight_mg:null}], '',true,true,false)).toEqual({});
  expect(sampleWeightChanges(fractions,'',true,true,false)).toEqual({sample_weight_mg:null});
  expect(sampleWeightChanges([...fractions,{sample_weight_mg:'0.02'}],'0.010000',true,true,false)).toEqual({sample_weight_mg:'0.01'});
});
it('uses only weight fields and expected revisions for completed-batch groups, without chemistry sections',()=>{
  const completed={...batch,completed_at:'2026-11-30T12:00:00Z'};
  const body=bulkPayload(completed,batch.fractions,'fraction',undefined,sampleWeightChanges(batch.fractions,'0.010000',false,true,true));
  expect(body).toEqual({target:'fraction',fraction_ids:batch.fractions.map(f=>f.id),set:{sample_weight_mg:'0.01',sample_weight_estimated:false},expected:Object.fromEntries(batch.fractions.map(f=>[f.id,f.updated_at]))});
  expect(body).not.toHaveProperty('step_id');expect(body).not.toHaveProperty('operations');
  expect(batch.completed_at).toBeUndefined();
});
