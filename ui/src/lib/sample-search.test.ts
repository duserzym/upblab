import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { matchParts, sampleIsStandard, SampleSearchState, sampleDestination, searchShortcut } from './sample-search';
import type { SampleSearchHit, SamplePage } from './sample-discovery-api';
export const hit = (id = 'old'): SampleSearchHit => ({ id, name: 'Invented Cedar', material: 'rock', minerals: ['zircon'], sessions: [{id:'older-session',name:'Older',date:'2025-01-01',acquisition_count:3,spot_count:2,material:'zircon',preferred_run_id:null}], session_count:1, sessions_remaining:0, mounts:[{id:'mount',label:'Invented mount'}], mount_count:1, mounts_remaining:0, tims_fraction_count:0 });
const page = (id = 'old'): SamplePage<SampleSearchHit> => ({items:[hit(id)],next:null,notice:''});
beforeEach(() => vi.useFakeTimers()); afterEach(() => vi.useRealTimers());
it('debounces for 150 ms, cancels pending queries and rejects stale responses', async () => {
  let resolve!: (p: SamplePage<SampleSearchHit>) => void;
  const read = vi.fn().mockImplementationOnce(() => new Promise(r => resolve = r)).mockResolvedValue(page('new'));
  const state = new SampleSearchState(read, vi.fn(), vi.fn());
  state.query('ce'); await vi.advanceTimersByTimeAsync(149); expect(read).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1); const signal = read.mock.calls[0][2] as AbortSignal;
  state.query('alias'); expect(signal.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(150); expect(state.value.items[0].id).toBe('new');
  resolve(page('stale')); await Promise.resolve(); expect(state.value.items[0].id).toBe('new');
  state.query('discard'); state.close(); await vi.advanceTimersByTimeAsync(200); expect(read).toHaveBeenCalledTimes(2); expect(state.value.query).toBe('');
});
it('moves the highlight, opens the chosen session, and clears/closes with Escape', async () => {
  const open = vi.fn(async () => {}), read = vi.fn().mockResolvedValue({...page(),items:[hit('a'),hit('b')]});
  const state = new SampleSearchState(read, open, vi.fn());
  state.query('ced'); await vi.advanceTimersByTimeAsync(150);
  expect(state.key('ArrowDown')).toBe(true); expect(state.value.index).toBe(1);
  state.key('ArrowUp'); expect(state.value.index).toBe(0);
  state.key('ArrowUp'); expect(state.value.index).toBe(1);
  state.key('Enter'); await Promise.resolve(); await Promise.resolve();
  expect(open).toHaveBeenCalledWith(hit('b'),{kind:'session',id:'older-session'});
  expect(state.value.open).toBe(false);
  state.focus(); state.query('x'); state.key('Escape'); expect(state.value).toMatchObject({query:'',open:false,items:[]});
});
it('opens a clicked session preview or mount-only hit and reports a missing destination', () => {
  const sample = hit();
  expect(sampleDestination(sample,{...sample.sessions[0],id:'clicked'})).toEqual({kind:'session',id:'clicked'});
  expect(sampleDestination({...sample,sessions:[]})).toEqual({kind:'mount',id:'mount'});
  expect(() => sampleDestination({...sample,sessions:[],mounts:[]})).toThrow('no visible');
});
it('keeps failures visible and pages search only on demand', async () => {
  const read = vi.fn().mockResolvedValueOnce({...page(),next:'opaque'}).mockRejectedValueOnce(new Error('503: Offline'));
  const state = new SampleSearchState(read, vi.fn(), vi.fn()); state.query('ced'); await vi.advanceTimersByTimeAsync(150);
  expect(read).toHaveBeenCalledTimes(1); await state.loadMore(); expect(state.value.items).toHaveLength(1); expect(state.value.error).toContain('503');
});
it('preserves opening errors without dismissing the list', async () => {
  const state = new SampleSearchState(vi.fn().mockResolvedValue(page()),vi.fn().mockRejectedValue(new Error('403: unavailable')),vi.fn());
  state.query('ced'); await vi.advanceTimersByTimeAsync(150); await state.choose();
  expect(state.value.open).toBe(true); expect(state.value.error).toContain('403'); expect(state.value.opening).toBe(false);
});
it.each([['f',true,false,true],['F',false,true,true],['/',false,false,true],['x',false,false,false]])('shortcut %s', (key,metaKey,ctrlKey,yes) => {
  const e = {key,metaKey,ctrlKey,altKey:false,defaultPrevented:false};
  expect(searchShortcut(e,false)).toBe(yes);
  expect(searchShortcut(e,true)).toBe(yes && key !== '/');
  expect(searchShortcut({...e,defaultPrevented:true},false)).toBe(false);
});
it('highlights literal case-insensitive matches and leaves aliases without invented highlights', () => {
  expect(matchParts('Cedar CEDAR','ced')).toEqual([{text:'Ced',match:true},{text:'ar ',match:false},{text:'CED',match:true},{text:'AR',match:false}]);
  expect(matchParts('Cedar','alias')).toEqual([{text:'Cedar',match:false}]);
});
it.each([true, false])('uses server standard classification (%s) without consulting loaded rows', standard => {
  const loadedRows = vi.fn(() => !standard);
  expect(sampleIsStandard({...hit(),is_standard:standard,reference_materials:standard?['Invented reference']:[]}, loadedRows)).toBe(standard);
  expect(loadedRows).not.toHaveBeenCalled();
});
it('infers standards from loaded rows only on older servers, with no inference by default', () => {
  const loadedRows = vi.fn(() => true);
  expect(sampleIsStandard(hit(), loadedRows)).toBe(true);
  expect(loadedRows).toHaveBeenCalledExactlyOnceWith(hit());
  expect(sampleIsStandard(hit(), () => false)).toBe(false);
  expect(sampleIsStandard(hit())).toBe(false);
});
it('preserves server reference metadata and replaces it when a later search page updates a hit', async () => {
  const standard = {...hit(),is_standard:true,reference_materials:['Invented A','Invented B']};
  const unknown = {...hit(),is_standard:false,reference_materials:[]};
  const read = vi.fn().mockResolvedValueOnce({...page(),items:[standard],next:'next'})
    .mockResolvedValueOnce({...page(),items:[unknown,hit('older-server')]});
  const state = new SampleSearchState(read, vi.fn(), vi.fn());
  state.query('ced'); await vi.advanceTimersByTimeAsync(150);
  expect(state.value.items).toEqual([standard]);
  await state.loadMore();
  expect(state.value.items).toEqual([unknown,hit('older-server')]);
  expect(sampleIsStandard(state.value.items[0], () => true)).toBe(false);
  expect(read).toHaveBeenCalledTimes(2);
});
