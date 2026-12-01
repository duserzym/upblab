import { expect, it } from 'vitest';
import { sampleWeight, sampleWeightPatch, sampleWeightLabel } from './tims-sample-weight';
import { bulkPayload } from './tims-group';
import { batch } from '../../tests/fixtures/tims';
it.each(['0.01','0.000001','999.123456','1000','1000.000000','1.230000'])('retains exact supported decimal text %s',value=>expect(sampleWeight(value)).toBe(value));
it.each(['0','0.000000','-0.01','NaN','Infinity','1e-6','0.0000001','1000.000001','1001','01.00','.01'])('rejects invalid or unsupported weight %s',value=>expect(()=>sampleWeight(value)).toThrow());
it('leaves missing mass explicit and estimated by default, with independently edited metadata',()=>{
  expect(sampleWeight('')).toBeNull(); expect(sampleWeight('  ')).toBeNull();
  expect(sampleWeightPatch('0.010000',false)).toEqual({sample_weight_mg:'0.010000',sample_weight_estimated:false});
  expect(sampleWeightPatch('',true,true,false)).toEqual({sample_weight_mg:null});
  expect(sampleWeightPatch('0.010000',false,false,true)).toEqual({sample_weight_estimated:false});
  expect(sampleWeightLabel({sample_weight_mg:null})).toBe('Not recorded');
  expect(sampleWeightLabel({sample_weight_mg:'0.010000'})).toBe('0.010000 mg · estimated');
});
it('uses one exact group body with every selected expected revision and no value conversion',()=>{
  const body=bulkPayload(batch,batch.fractions,'fraction',undefined,sampleWeightPatch('0.010000',true));
  expect(body.set).toEqual({sample_weight_mg:'0.010000',sample_weight_estimated:true});
  expect(body.expected).toEqual(Object.fromEntries(batch.fractions.map(f=>[f.id,f.updated_at])));
  expect(body.fraction_ids).toEqual(batch.fractions.map(f=>f.id));
});
