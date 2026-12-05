import { expect, it, vi } from 'vitest';
import { addSampleKeys, sampleChipKeys, sampleGroups, SampleOverviewState } from './sample-overview';
import { normalise } from './review-data';
import type { ParentSample } from './sample-discovery-api';
const sample = (i: number, standard = false): ParentSample => ({id:String(i),name:`Sample ${i}`,material:'rock',spot_count:2,acquisition_count:3,standard_count:standard?3:0,unknown_count:standard?0:3,is_standard:standard,reference_material_names:standard?['Invented reference']:[]});
const parent = {kind:'session' as const,id:'invented',name:'Invented'};
it('progressively loads all 3,000 samples in ten pages with no per-sample reads', async () => {
  let state!: SampleOverviewState; const counts: number[] = [];
  const read = vi.fn(async (_p, cursor?: string) => {const start=Number(cursor??0);return {items:Array.from({length:300},(_,i)=>sample(start+i)),next:start<2700?String(start+300):null,notice:''};});
  state = new SampleOverviewState(read,v=>counts.push(v.items.length)); await state.open(parent);
  expect(state.value.items).toHaveLength(3000); expect(read).toHaveBeenCalledTimes(10); expect(counts).toContain(300); expect(counts).toContain(2700); expect(state.value.loading).toBe(false);
});
it('groups unknowns before standards and filters material, reference and name live', () => {
  const list=[sample(1,true),sample(2)];
  expect(sampleGroups(list,'').map(g=>g.items[0].id)).toEqual(['2','1']);
  expect(sampleGroups(list,'REFERENCE')[1].items).toHaveLength(1);
  expect(sampleGroups(list,'rock').flatMap(g=>g.items)).toHaveLength(2);
  expect(sampleGroups(list,'sample 2')[0].items).toHaveLength(1);
});
it('cancels on close/context change, keeping a late page out of the next sheet', async () => {
  let finish!: (p: {items:ParentSample[];next:null;notice:string})=>void;
  const read=vi.fn().mockImplementationOnce(()=>new Promise(r=>finish=r)).mockResolvedValue({items:[sample(2)],next:null,notice:''});
  const state=new SampleOverviewState(read,vi.fn());const old=state.open(parent);const signal=read.mock.calls[0][2] as AbortSignal;
  await state.open({...parent,id:'new'});expect(signal.aborted).toBe(true);finish({items:[sample(1)],next:null,notice:''});await old;
  expect(state.value.items).toEqual([sample(2)]);state.close();expect(state.value.items).toEqual([]);
});
it('retains the first usable page on failure and detects cursor cycles', async () => {
  const read=vi.fn().mockResolvedValueOnce({items:[sample(1)],next:'a',notice:''}).mockRejectedValueOnce(new Error('503: offline'));
  const state=new SampleOverviewState(read,vi.fn());await state.open(parent);expect(state.value.items).toHaveLength(1);expect(state.value.error).toContain('503');
  read.mockResolvedValue({items:[sample(1)],next:'a',notice:''});await state.open(parent);expect(state.value.error).toContain('repeated');
});
it('selects the exact registered identity, all its chip groups, and adds without toggling off', () => {
  const rows=[normalise({sample_id:'1',sample_name:'Same',acquisition_id:'a'}),normalise({sample_id:'2',sample_name:'Other',acquisition_id:'b'}),normalise({sample_id:'1',sample_name:'Ref',kind:'primary_standard',reference_material_name:'Ref',acquisition_id:'c'})];
  expect(sampleChipKeys({id:'1',name:'Registry spelling'},rows)).toEqual(['false:Same','true:Ref']);
  expect(addSampleKeys(['false:Other'],['false:Same'],false)).toEqual(['false:Same']);
  expect(addSampleKeys(['false:Other','false:Same'],['false:Same'],true)).toEqual(['false:Other','false:Same']);
  expect(sampleChipKeys({id:null,name:'Ref'},rows)).toEqual(['true:Ref']);
});

it('uses chip names only when older stored rows omit IDs, without selecting another registered sample', () => {
  const rows=[normalise({sample_name:'Cedar',acquisition_id:'old'}),normalise({sample_id:'other',sample_name:'Cedar',acquisition_id:'other'}),normalise({sample_name:'Cedar',reference_material_name:'Reference',kind:'primary_standard',acquisition_id:'ref'})];
  expect(sampleChipKeys({id:'cedar',name:'Cedar'},rows)).toEqual(['false:Cedar','true:Reference']);
});
