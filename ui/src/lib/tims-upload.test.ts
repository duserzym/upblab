import {beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({identity:{target:{server:'demo'},account:{id:'demo'},revision:0,signedIn:true,write:vi.fn(),get:vi.fn(),uploadChunk:vi.fn()},canEdit:vi.fn(),guard:vi.fn()}));
vi.mock('./identity.svelte',()=>({identity:mocks.identity}));
vi.mock('./oversight.svelte',()=>({oversight:{assertWritable:mocks.guard}}));
vi.mock('./tims-rights.svelte',()=>({timsRights:{canEdit:mocks.canEdit}}));
vi.mock('./platform',()=>({desktopFiles:{scan:vi.fn()}}));
import {TimsUpload,CHUNK,type EvidenceSource} from './tims-upload.svelte';
import {Sha256} from './sha256';
const upload='00000000-0000-0000-0000-000000000001';
const bytes=new TextEncoder().encode('Invented TIMS evidence');
const hash=new Sha256().update(bytes).hex();
const source:EvidenceSource={name:'demo.raw',size:bytes.length,read:async(a,b)=>bytes.slice(a,b)};
const stored={blob_id:'demo-blob',sha256:hash,size_bytes:bytes.length};
beforeEach(()=>{mocks.canEdit.mockReturnValue(true);vi.clearAllMocks();mocks.identity.revision=0;mocks.identity.signedIn=true;const values=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)});});
it('constructing or browsing the queue performs no writes',()=>{const q=new TimsUpload();q.syncIdentity();expect(q.rows).toEqual([]);expect(mocks.identity.write).not.toHaveBeenCalled();expect(mocks.identity.uploadChunk).not.toHaveBeenCalled();});
it('hashes originals before dedupe and never sends duplicate bytes',async()=>{mocks.identity.write.mockResolvedValue({status:200,body:stored});const q=new TimsUpload();q.add([source],'lab');await vi.waitFor(()=>expect(q.rows[0].state).toBe('duplicate already stored'));expect(q.rows[0].hash).toBe(hash);expect(mocks.identity.write).toHaveBeenCalledWith('/v1/tims/reduction/uploads','POST',{lab_id:'lab',sha256:hash,size_bytes:bytes.length});expect(mocks.identity.uploadChunk).not.toHaveBeenCalled();});
it('retries failed chunks from the authoritative retained offset',async()=>{
 mocks.identity.write.mockResolvedValue({status:201,body:{id:upload,sha256:hash,size_bytes:bytes.length,received_bytes:0}});
 mocks.identity.uploadChunk.mockRejectedValueOnce(new Error('Server returned 503: Invented outage')).mockResolvedValueOnce({status:201,body:stored});
 mocks.identity.get.mockResolvedValue({status:200,body:{id:upload,sha256:hash,size_bytes:bytes.length,received_bytes:5}});
 const q=new TimsUpload();q.add([source],'lab');await vi.waitFor(()=>expect(q.rows[0].state).toBe('failed'));expect(q.rows[0].error).toContain('503');q.retry(q.rows[0]);await vi.waitFor(()=>expect(q.rows[0].state).toBe('stored'));
 expect(mocks.identity.write).toHaveBeenCalledTimes(1);expect(mocks.identity.uploadChunk.mock.calls[1]).toEqual([upload,bytes.slice(5),`bytes 5-${bytes.length-1}/${bytes.length}`]);
});
it('reselecting identical originals after reopening resumes without a new upload',async()=>{
 localStorage.setItem(`upblab:tims-upload:${JSON.stringify(['demo','demo'])}:lab:${hash}`,upload);
 mocks.identity.get.mockResolvedValue({status:200,body:{id:upload,sha256:hash,size_bytes:bytes.length,received_bytes:3}});mocks.identity.uploadChunk.mockResolvedValue({status:201,body:stored});
 const q=new TimsUpload();q.add([source],'lab');await vi.waitFor(()=>expect(q.rows[0].state).toBe('stored'));expect(mocks.identity.write).not.toHaveBeenCalled();expect(mocks.identity.uploadChunk.mock.calls[0][1]).toEqual(bytes.slice(3));
});
it('sends zero bytes without an invalid content range',async()=>{const emptyHash=new Sha256().hex();mocks.identity.write.mockResolvedValue({status:201,body:{id:upload,sha256:emptyHash,size_bytes:0}});mocks.identity.uploadChunk.mockResolvedValue({status:201,body:{blob_id:'empty',sha256:emptyHash,size_bytes:0}});const q=new TimsUpload();q.add([{...source,size:0,read:async()=>new Uint8Array()}],'lab');await vi.waitFor(()=>expect(q.rows[0].state).toBe('stored'));expect(mocks.identity.uploadChunk.mock.calls[0][2]).toBeUndefined();});
it('bounds memory and reports progress for a multi-chunk original',async()=>{const data=Uint8Array.from({length:CHUNK+4},(_,i)=>i%251),sha256=new Sha256().update(data).hex();mocks.identity.write.mockResolvedValue({status:201,body:{id:upload,sha256,size_bytes:data.length,received_bytes:0}});mocks.identity.uploadChunk.mockResolvedValueOnce({status:308,body:{received_bytes:CHUNK}}).mockResolvedValueOnce({status:201,body:{blob_id:'large',sha256,size_bytes:data.length}});const read=vi.fn(async(a:number,b:number)=>data.slice(a,b));const q=new TimsUpload();q.add([{...source,size:data.length,read}],'lab');await vi.waitFor(()=>expect(q.rows[0].state).toBe('stored'));expect(read.mock.calls.every(([a,b])=>b-a<=CHUNK)).toBe(true);expect(q.rows[0].sent).toBe(data.length);});
it('refuses missing destinations, oversight writes and wrong server identities',async()=>{const q=new TimsUpload();expect(()=>q.add([source],'')).toThrow('destination');mocks.guard.mockImplementationOnce(()=>{throw new Error('read only');});expect(()=>q.add([source],'lab')).toThrow('read only');mocks.identity.write.mockResolvedValue({status:200,body:{...stored,sha256:'wrong'}});q.add([source],'lab');await vi.waitFor(()=>expect(q.rows[0].state).toBe('failed'));expect(q.rows[0].error).toContain('different file identity');});

import {droppedEvidence} from './tims-upload.svelte';
it('walks dropped folders including hidden leaves and retains their relative names',async()=>{
 const leaves=[{name:'.raw',isFile:true,isDirectory:false,file:(done:(f:unknown)=>void)=>done({name:'.raw',size:3,slice:()=>({arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer})})}];let read=false;
 const entry={name:'demo-folder',isFile:false,isDirectory:true,createReader:()=>({readEntries:(done:(files:unknown[])=>void)=>{done(read?[]:leaves);read=true;}})};
 const files=await droppedEvidence({items:[{webkitGetAsEntry:()=>entry}]} as unknown as DataTransfer);expect(files.map(f=>f.name)).toEqual(['demo-folder/.raw']);expect(await files[0].read(0,3)).toEqual(new Uint8Array([1,2,3]));
});
it('reads top-level dropped File bytes without resolving a nonexistent WebKit entry path',async()=>{
 const file={name:'web-demo.raw',size:bytes.length,slice:(a:number,b:number)=>({arrayBuffer:async()=>bytes.slice(a,b).buffer})} as File;
 const resolveEntry=vi.fn((_done:unknown,fail:(error:Error)=>void)=>fail(new Error('NotFoundError: Path does not exist')));
 const entry={name:file.name,isFile:true,isDirectory:false,file:resolveEntry};
 for(const failsLookup of [false,true]){
  const files=await droppedEvidence({items:[{getAsFile:()=>file,webkitGetAsEntry:()=>{if(failsLookup)throw new Error('NotFoundError');return entry;}}]} as unknown as DataTransfer);
  expect(resolveEntry).not.toHaveBeenCalled();expect(files.map(f=>f.name)).toEqual(['web-demo.raw']);expect(await files[0].read(0,file.size)).toEqual(bytes);
 }
});
it('still rejects an unreadable folder instead of uploading an incomplete selection',async()=>{
 const entry={name:'demo-folder',isFile:false,isDirectory:true,createReader:()=>({readEntries:(_done:unknown,fail:(e:Error)=>void)=>fail(new Error('Invented folder access failure'))})};
 await expect(droppedEvidence({items:[{getAsFile:()=>null,webkitGetAsEntry:()=>entry}]} as unknown as DataTransfer)).rejects.toThrow('Invented folder access failure');
});
it('picks up files added during an in-flight transfer without stranding their queue',async()=>{
 let finish!:(v:unknown)=>void;const pending=new Promise(resolve=>finish=resolve);mocks.identity.write.mockReturnValueOnce(pending).mockResolvedValue({status:200,body:stored});
 const q=new TimsUpload();q.add([source],'lab');await vi.waitFor(()=>expect(mocks.identity.write).toHaveBeenCalledTimes(1));q.add([source],'lab');finish({status:200,body:stored});await vi.waitFor(()=>expect(q.rows.every(row=>row.state==='duplicate already stored')).toBe(true));expect(mocks.identity.write).toHaveBeenCalledTimes(2);
});
it('keeps disconnected originals retryable without sending metadata or bytes',async()=>{
 vi.stubGlobal('navigator',{onLine:false});
 try {const q=new TimsUpload();q.add([source],'lab');await vi.waitFor(()=>expect(q.rows[0].state).toBe('failed'));expect(q.rows[0].error).toContain('Offline');expect(mocks.identity.write).not.toHaveBeenCalled();expect(mocks.identity.uploadChunk).not.toHaveBeenCalled();}
 finally {vi.unstubAllGlobals();}
});
it('stops follow-up writes when the account changes during a metadata request',async()=>{
 let finish!:(v:unknown)=>void;mocks.identity.write.mockReturnValue(new Promise(resolve=>finish=resolve));
 const q=new TimsUpload();q.add([source],'lab');await vi.waitFor(()=>expect(mocks.identity.write).toHaveBeenCalledTimes(1));mocks.identity.revision++;q.syncIdentity();finish({status:201,body:{id:upload,sha256:hash,size_bytes:bytes.length,received_bytes:0}});await vi.waitFor(()=>expect(q.busy).toBe(false));await new Promise(resolve=>setTimeout(resolve,0));expect(q.rows).toEqual([]);expect(mocks.identity.uploadChunk).not.toHaveBeenCalled();
});
it('refuses a view-only upload destination before hashing or creating a queue',()=>{
 mocks.canEdit.mockReturnValue(false);const q=new TimsUpload();
 expect(()=>q.add([source],'view-lab')).toThrow('TIMS editing access');
 expect(q.rows).toEqual([]);expect(mocks.identity.write).not.toHaveBeenCalled();
});
it('stops a queued transfer and retry when a fresh answer revokes editing access',async()=>{
 let finish!:(v:unknown)=>void;mocks.identity.write.mockReturnValueOnce(new Promise(resolve=>finish=resolve));
 const q=new TimsUpload();q.add([source],'edit-lab');await vi.waitFor(()=>expect(mocks.identity.write).toHaveBeenCalledTimes(1));
 mocks.canEdit.mockReturnValue(false);finish({status:201,body:{id:upload,sha256:hash,size_bytes:bytes.length,received_bytes:0}});
 await vi.waitFor(()=>expect(q.rows[0].state).toBe('failed'));expect(q.rows[0].error).toContain('TIMS editing access');expect(mocks.identity.uploadChunk).not.toHaveBeenCalled();
 q.retry(q.rows[0]);await vi.waitFor(()=>expect(q.rows[0].state).toBe('failed'));expect(mocks.identity.write).toHaveBeenCalledTimes(1);
 mocks.canEdit.mockReturnValue(true);mocks.identity.write.mockResolvedValueOnce({status:200,body:stored});
 q.retry(q.rows[0]);await vi.waitFor(()=>expect(q.rows[0].state).toBe('duplicate already stored'));
});
