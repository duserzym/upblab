import {it,expect,vi,beforeEach} from 'vitest';
vi.mock('./review-results-api',()=>({resultRead:vi.fn(async()=>({body:{id:'target',sample:{id:'sample'}}}))}));
vi.mock('./tims-reduction-api',()=>({reduction:{fractions:vi.fn(async()=>({items:[{fraction_id:'target',sample_id:'sample'}],next:'kept'}))}}));
import {traceFractionTarget} from './tims-trace-target';
import {resultRead} from './review-results-api';
import {reduction} from './tims-reduction-api';
import type {FractionOut} from './tims-api';
import type {ReductionFraction} from './tims-reduction-api';
beforeEach(()=>vi.clearAllMocks());
it('resolves a selected identity beyond the first 200 without walking thousands of pages',async()=>{
  const fractions=Array.from({length:200},(_,i)=>({id:`f-${i}`,sample:{id:'sample'}})) as FractionOut[];
  const target=await traceFractionTarget('target','sample',fractions,[]);
  expect(target.fraction!.id).toBe('target');expect(resultRead).toHaveBeenCalledExactlyOnceWith('/v1/fractions/target');expect(reduction.fractions).toHaveBeenCalledExactlyOnceWith({fraction_ids:'target'});
});
it('does not refetch known records and reads only a missing selected summary',async()=>{
  const fraction={id:'target',sample:{id:'sample'}} as FractionOut,row={fraction_id:'target',sample_id:'sample'} as ReductionFraction;
  await traceFractionTarget('target','sample',[fraction],[row]);expect(resultRead).not.toHaveBeenCalled();expect(reduction.fractions).not.toHaveBeenCalled();
  await traceFractionTarget('target','sample',[fraction],[]);expect(resultRead).not.toHaveBeenCalled();expect(reduction.fractions).toHaveBeenCalledTimes(1);
});
it('refuses a mismatched registered sample',async()=>{await expect(traceFractionTarget('target','other',[],[])).rejects.toThrow('registered sample');});
it.each([false,true])('restores a batch-backed overview identity regardless of batch arrival (arrived: %s)',async arrived=>{
  const fraction={id:'target',sample:{id:'sample'}} as FractionOut;
  const row={fraction_id:'target',sample_id:'sample',batch_id:'batch'} as ReductionFraction;
  await vi.mocked(resultRead).withImplementation(async()=>{throw new Error('401: identity endpoint unavailable');},async()=>{
    const result=await traceFractionTarget('target','sample',arrived?[fraction]:[],[row],true);
    expect(result.row).toBe(row);expect(result.row!.fraction_id).toBe('target');
    expect(result.fraction).toBe(arrived?fraction:undefined);
    expect(resultRead).not.toHaveBeenCalled();expect(reduction.fractions).not.toHaveBeenCalled();
  });
});
it('rejects a mismatched loaded overview before the batch arrives without any fallback reads',async()=>{
  const row={fraction_id:'target',sample_id:'other',batch_id:'batch'} as ReductionFraction;
  await expect(traceFractionTarget('target','sample',[],[row],true)).rejects.toThrow('registered sample');
  expect(resultRead).not.toHaveBeenCalled();expect(reduction.fractions).not.toHaveBeenCalled();
});
it('still resolves registry details when a loaded overview has no batch to supply them',async()=>{
  const row={fraction_id:'target',sample_id:'sample',batch_id:null} as ReductionFraction;
  const result=await traceFractionTarget('target','sample',[],[row],true);
  expect(result.fraction!.id).toBe('target');expect(result.row).toBe(row);
  expect(resultRead).toHaveBeenCalledExactlyOnceWith('/v1/fractions/target');expect(reduction.fractions).not.toHaveBeenCalled();
});
it('rejects conflicting registry identity even when the loaded overview matches',async()=>{
  const fraction={id:'target',sample:{id:'other'}} as FractionOut;
  const row={fraction_id:'target',sample_id:'sample',batch_id:'batch'} as ReductionFraction;
  await expect(traceFractionTarget('target','sample',[fraction],[row],true)).rejects.toThrow('registered sample');
  expect(resultRead).not.toHaveBeenCalled();expect(reduction.fractions).not.toHaveBeenCalled();
});
it('retains registry lookup for an off-page by-sample target even when its overview is loaded',async()=>{
  const row={fraction_id:'target',sample_id:'sample',batch_id:'batch'} as ReductionFraction;
  const result=await traceFractionTarget('target','sample',[],[row]);
  expect(result.fraction!.id).toBe('target');expect(result.row).toBe(row);
  expect(resultRead).toHaveBeenCalledExactlyOnceWith('/v1/fractions/target');expect(reduction.fractions).not.toHaveBeenCalled();
});
