import { beforeEach, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
vi.mock('./identity.svelte',()=>({identity:{target:{server:'https://invented.invalid'},account:{id:'invented'},revision:0}}));
vi.mock('./tims-api',()=>({tims:{patchFraction:vi.fn(),queueBulk:vi.fn()}}));
vi.mock('./outbox.svelte',()=>({outbox:{entries:[],discard:vi.fn()}}));
import { outbox } from './outbox.svelte';
import SampleWeight from '../components/tims/SampleWeight.svelte';
import { batch } from '../../tests/fixtures/tims';
beforeEach(()=>{outbox.entries=[];});
it('uses separate weight permission, while equivalent historical spellings display consistently',()=>{
  const fractions=batch.fractions.map((f,i)=>({...f,sample_weight_mg:i?'0.01':'0.010000'}));
  const html=render(SampleWeight,{props:{fractions,editable:true,group:true,batch:{...batch,completed_at:'2026-11-30T12:00:00Z'}}}).body;
  expect(html).not.toContain('mixed weights');expect(html).toContain('Save selected sample weights');
  expect(html).toMatch(/input type="text"[^>]*placeholder="Not recorded"/);
  const readonly=render(SampleWeight,{props:{fractions,editable:false}}).body;
  expect(readonly).toContain('0.01 mg (estimated)');expect(readonly).toMatch(/input type="text"[^>]*disabled/);expect(readonly).not.toContain('Save sample weight');
});
it('explains a stopped completed-batch refusal and provides explicit discard instead of claiming server success',()=>{
  outbox.entries=[{id:'invented',objectKey:`fraction:${batch.fractions[0].id}`,stopped:true,lastStatus:409,errorCode:'batch_completed',lastError:'Server returned 409'} as typeof outbox.entries[number]];
  const html=render(SampleWeight,{props:{fractions:[batch.fractions[0]],editable:true}}).body;
  for(const text of ['Needs reconciliation','Requests mixing weight with chemistry','no changes were saved','Discard saved request','409'])expect(html).toContain(text);
});
