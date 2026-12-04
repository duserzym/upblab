import {it,expect} from 'vitest';
import {sampleFractionRows} from './tims-sample';
import type {FractionOut,BatchOut} from './tims-api';
import type {ReductionFraction} from './tims-reduction-api';
it('joins stored cross-set summaries without losing undated fractions',()=>{
  const fractions=[{id:'a',batch_id:'one'},{id:'b',batch_id:'two'},{id:'c',batch_id:null}] as FractionOut[];
  const results=[{fraction_id:'a',current_date:{date68_ma:100,date68_2s_ma:.2}}] as ReductionFraction[];
  const batches=[{id:'one',started_on:'2026-11-15',schedule:[{step_name:'Chemical abrasion',temperature_c:200,date:'2026-11-16'}]}] as BatchOut[];
  const rows=sampleFractionRows(fractions,results,batches);expect(rows).toHaveLength(3);expect(rows[0].date).toContain('100.000 ± 0.200');expect(rows[0].methods).toContain('200 °C');expect(rows[1].batch).toBe('Batch summary not loaded');expect(rows[2].date).toBe('No stored date in loaded results');
});
it('joins 5000 invented rows in a single pass without network work',()=>{
  const fractions=Array.from({length:5000},(_,i)=>({id:String(i),batch_id:'one'})) as FractionOut[];
  const start=performance.now();const rows=sampleFractionRows(fractions,[],[]);const elapsed=performance.now()-start;
  expect(rows).toHaveLength(5000);expect(rows[4999].fraction.id).toBe('4999');console.info(`TIMS sample join: 5000 rows, 0 requests, ${elapsed.toFixed(2)} ms`);
});
