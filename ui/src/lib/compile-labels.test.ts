import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./review-results-api',()=>({resultRead:vi.fn()}));
import { resultRead } from './review-results-api';
import { CompileLabels, grainDisplayLabel } from './compile-labels';
import { normalise } from './review-data';
beforeEach(()=>{vi.mocked(resultRead).mockReset();});
it('uses picker names without a read, and resolves a recalled sample outside the first search page',async()=>{
 vi.mocked(resultRead).mockResolvedValue({body:{name:'Named recalled sample'},next:null});
 const labels=new CompileLabels();expect(await labels.sample('sample-id','Known sample')).toBe('Known sample');expect(resultRead).not.toHaveBeenCalled();
 expect(await labels.sample('sample-id')).toBe('Named recalled sample');expect(resultRead).toHaveBeenCalledExactlyOnceWith('/v1/samples/sample-id');
});
it('resolves 4000 analysis labels by distinct mount, bounds label actions to 20, and retains failures',async()=>{
 const rows=Array.from({length:4000},(_,i)=>normalise({acquisition_id:`a${i}`,mount_id:`mount-${i%40}`}));
 vi.mocked(resultRead).mockImplementation(async path=>({body:{label:`Label ${path.split('/').at(-1)}`},next:null}));
 const labels=new CompileLabels(),mounts:Record<string,string>={},notes:string[]=[];
 const beforeStart=performance.now();for(const row of rows)void row.mountLabel;const beforeMs=performance.now()-beforeStart;
 const start=performance.now();await labels.mounts(rows,(id,label)=>mounts[id]=label,note=>notes.push(note));const afterMs=performance.now()-start;
 expect(resultRead).toHaveBeenCalledTimes(20);expect(Object.keys(mounts)).toHaveLength(20);expect(notes).toEqual([]);
 await labels.mounts(rows,(id,label)=>mounts[id]=label,note=>notes.push(note));expect(resultRead).toHaveBeenCalledTimes(40);
 await labels.mounts(rows,()=>{},()=>{});expect(resultRead).toHaveBeenCalledTimes(40);
 console.info('Compile restore label metadata',JSON.stringify({rows:4000,mounts:40,before:{reads:0,ms:beforeMs,labels:0},afterFirstAction:{reads:20,ms:afterMs,labels:20},afterExplicitMore:{reads:40,labels:40},network:'none; immediate invented replies'}));
 vi.mocked(resultRead).mockRejectedValueOnce(new Error('HTTP 403: sample access changed'));
 await new CompileLabels().mounts([normalise({mount_id:'denied'})],()=>{},note=>notes.push(note));expect(notes[0]).toContain('HTTP 403');
});

it('shares in-flight mount work and stops queued label reads when the compilation scope changes',async()=>{
 let current=true;const release:((value:{body:{label:string};next:null})=>void)[]=[];
 vi.mocked(resultRead).mockImplementation(()=>new Promise(resolve=>release.push(resolve)));
 const labels=new CompileLabels(),rows=Array.from({length:30},(_,i)=>normalise({mount_id:`scope-${i}`}));
 const first=labels.mounts(rows,()=>{},()=>{},false,()=>current);
 const second=labels.mounts(rows,()=>{},()=>{},false,()=>current);
 expect(first).toBe(second);expect(resultRead).toHaveBeenCalledTimes(4);
 current=false;for(const resolve of release)resolve({body:{label:'Late name'},next:null});await first;
 expect(resultRead).toHaveBeenCalledTimes(4);
});

it('merges a second mount arriving during the first read without exceeding the same 20-read budget',async()=>{
 let release!:(value:{body:{label:string};next:null})=>void;
 vi.mocked(resultRead).mockImplementationOnce(()=>new Promise(resolve=>release=resolve));
 vi.mocked(resultRead).mockImplementation(async path=>({body:{label:`Label ${path.split('/').at(-1)}`},next:null}));
 const labels=new CompileLabels(),published:Record<string,string>={};
 const first=labels.mounts([normalise({mount_id:'first'})],(id,label)=>published[id]=label,()=>{});
 const arriving=[normalise({mount_id:'first'}),...Array.from({length:25},(_,i)=>normalise({mount_id:`arriving-${i}`}))];
 const second=labels.mounts(arriving,(id,label)=>published[id]=label,()=>{});
 expect(first).toBe(second);expect(resultRead).toHaveBeenCalledTimes(1);
 release({body:{label:'First mount'},next:null});await first;
 expect(published['arriving-0']).toBe('Label arriving-0');expect(published.first).toBe('First mount');
 expect(resultRead).toHaveBeenCalledTimes(20);expect(Object.keys(published)).toHaveLength(20);
 expect(published['arriving-19']).toBeUndefined();
});

it('uses shared human grain labels with explicit unloaded names and never UUID fallbacks',()=>{
 const id='11111111-2222-4333-8444-555555555555';
 expect(grainDisplayLabel({mountLabel:undefined,grainLabel:id})).toBe('mount not loaded / grain not loaded');
 expect(grainDisplayLabel({mountLabel:id,grainLabel:'G12'})).toBe('mount not loaded / G12');
 expect(grainDisplayLabel({mountLabel:'Named mount',grainLabel:'G12'})).toBe('Named mount / G12');
});
