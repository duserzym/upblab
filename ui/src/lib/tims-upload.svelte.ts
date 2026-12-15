import { timsRights } from './tims-rights.svelte';
import { identity } from './identity.svelte';
import { oversight } from './oversight.svelte';
import type { FileScan } from './platform';
import { Sha256 } from './sha256';
import { apiReplyMessage } from './server-error';
export interface EvidenceSource { name:string;size:number;read(start:number,end:number):Promise<Uint8Array> }
export interface EvidenceRow { key:number;source:EvidenceSource;state:'queued'|'hashing'|'uploading'|'stored'|'duplicate already stored'|'failed';hashed:number;sent:number;hash:string;error:string;upload?:string;blob?:string;lab:string }
export interface UploadRecord {id?:string;blob_id?:string;sha256:string;size_bytes:number;received_bytes?:number;state?:string}
const base='/v1/tims/reduction/uploads';
export const CHUNK=1024*1024;
const scope=()=>JSON.stringify([identity.target?.server,identity.account?.id ?? identity.account?.username,identity.revision]);
const filesScope=()=>JSON.stringify([identity.target?.server,identity.account?.id ?? identity.account?.username]);
export const browserEvidence=(file:File):EvidenceSource=>({name:file.webkitRelativePath||file.name,size:file.size,read:async(start,end)=>new Uint8Array(await file.slice(start,end).arrayBuffer())});
export async function nativeEvidence(paths:string[]):Promise<EvidenceSource[]> {
  const {invoke}=await import('@tauri-apps/api/core');
  const scan=await invoke<FileScan>('files_scan',{paths,evidence:true});
  if(scan.truncated||scan.missing.length)throw new Error('The folder could not be completely listed (20,000 files, depth 32; symbolic links are refused). Choose smaller complete folders.');
  return scan.entries.map((e,index)=>({name:scan.roots[e.root]?.dir?`${scan.roots[e.root].name}/${e.rel}`:e.rel,size:e.size,read:async(start,end)=>{
    const {invoke}=await import('@tauri-apps/api/core');const value=await invoke<ArrayBuffer|number[]>('files_read_chunk',{scan:scan.scan,index,start,length:end-start});return new Uint8Array(value);
  }}));
}
export class TimsUpload {
  rows=$state<EvidenceRow[]>([]); busy=$state(false); private key=0; private owner='';
  syncIdentity(){if(this.owner!==scope()){this.owner=scope();this.rows=[];this.busy=false;}}
  add(sources:EvidenceSource[],lab:string){oversight.assertWritable(base);if(!lab)throw new Error('Choose a destination lab.');if(!timsRights.canEdit(lab))throw new Error('TIMS editing access is required to upload to this lab.');if(!sources.length)throw new Error('The selection contains no regular files.');this.syncIdentity();this.rows=[...this.rows,...sources.map(source=>({key:++this.key,source,state:'queued' as const,hashed:0,sent:0,hash:'',error:'',lab}))];void this.run();}
  async run(){if(this.busy)return;this.busy=true;const owner=this.owner;try{while(owner===scope()){const row=this.rows.find(row=>row.state==='queued');if(!row)break;await this.send(row,owner);if(row.state==='failed')break;}}finally{if(owner===this.owner)this.busy=false;}}
  retry(row:EvidenceRow){if(this.busy||row.state!=='failed')return;row.state='queued';row.error='';void this.run();}
  private async send(row:EvidenceRow,owner:string){
    const valid=()=>{if(owner!==scope())throw new Error('Account or server changed.');oversight.assertWritable(base);if(!timsRights.canEdit(row.lab))throw new Error('TIMS editing access is required to upload to this lab.');};
    const resumeKey=()=>`upblab:tims-upload:${filesScope()}:${row.lab}:${row.hash}`;
    const remember=(upload?:string)=>{try{if(upload)localStorage.setItem(resumeKey(),upload);else localStorage.removeItem(resumeKey());}catch{/* Retry still works for this visit. */}};
    try{
      valid();if(typeof navigator!=='undefined'&&navigator.onLine===false)throw new Error('Offline. Connect and retry to resume.');if(!identity.signedIn)throw new Error('Sign in before uploading.');
      if(!row.hash){row.state='hashing';const hash=new Sha256();for(let offset=0;offset<row.source.size;offset+=CHUNK){const bytes=await row.source.read(offset,Math.min(row.source.size,offset+CHUNK));valid();if(bytes.length!==Math.min(CHUNK,row.source.size-offset))throw new Error('The original file changed. Choose it again.');hash.update(bytes);row.hashed=offset+bytes.length;await new Promise(resolve=>setTimeout(resolve,0));}row.hash=hash.hex();}
      valid();row.state='uploading';let record:UploadRecord|undefined;
      if(!row.upload){try{row.upload=localStorage.getItem(resumeKey())??undefined;}catch{/* no persistence */}}
      if(row.upload){const reply=await identity.get<UploadRecord>(`${base}/${row.upload}`);valid();if([404,410].includes(reply.status)||reply.body?.state==='expired'){row.upload=undefined;remember();}else if(reply.status===200){record=reply.body;}else throw new Error(apiReplyMessage(reply));}
      if(!record){const reply=await identity.write<UploadRecord>(base,'POST',{lab_id:row.lab,sha256:row.hash,size_bytes:row.source.size});valid();record=reply.body;if(record.blob_id){if(record.sha256!==row.hash||record.size_bytes!==row.source.size)throw new Error('The server returned a different file identity.');row.blob=record.blob_id;row.sent=row.source.size;row.state='duplicate already stored';remember();return;}row.upload=record.id;}
      if(record.sha256!==row.hash||record.size_bytes!==row.source.size)throw new Error('The retained upload has a different file identity.');
      if(record.blob_id){row.blob=record.blob_id;row.sent=row.source.size;row.state='stored';remember();return;}
      if(!row.upload)throw new Error('Server did not return an upload id.');remember(row.upload);
      let offset=record.received_bytes??0;
      if(!Number.isSafeInteger(offset)||offset<0||offset>row.source.size)throw new Error('Invalid retained upload offset.');
      // A zero-byte file and a fully retained final chunk still need publication.
      do {
        valid();const start=offset===row.source.size&&offset>0?Math.max(0,offset-CHUNK):offset,end=Math.min(row.source.size,start+CHUNK);
        const bytes=await row.source.read(start,end);valid();if(bytes.length!==end-start)throw new Error('The original file changed. Choose it again.');
        const reply=await identity.uploadChunk(row.upload,bytes,row.source.size?`bytes ${start}-${end-1}/${row.source.size}`:undefined);valid();
        if(reply.body.blob_id){if(reply.body.sha256!==row.hash||reply.body.size_bytes!==row.source.size)throw new Error('Server verification returned a different digest or size.');row.blob=reply.body.blob_id;row.sent=row.source.size;row.state='stored';remember();return;}
        const next=reply.body.received_bytes;if(reply.status!==308||!Number.isSafeInteger(next)||next!<=offset||next!>row.source.size)throw new Error('Server did not advance the retained upload offset.');offset=next!;row.sent=offset;
      }while(offset<=row.source.size);
    }catch(e){if(owner===scope()){row.state='failed';row.error=e instanceof Error?e.message:String(e);}}
  }
}
export const timsUpload=new TimsUpload();

/** Unlike generic module drops, evidence folders must never be silently truncated. */
export async function droppedEvidence(dt:DataTransfer):Promise<EvidenceSource[]> {
  const sources:EvidenceSource[]=[];
  function add(file:File,name=file.webkitRelativePath||file.name){
    if(sources.length>=20_000)throw new Error('Choose at most 20,000 TIMS files at a time.');
    sources.push({...browserEvidence(file),name});
  }
  async function walk(entry:FileSystemEntry,path:string,depth:number):Promise<void>{
    if(depth>32)throw new Error('TIMS folder nesting exceeds 32 levels. Choose a shallower folder.');
    if(entry.isFile){const file=await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject));add(file,path);return;}
    const reader=(entry as FileSystemDirectoryEntry).createReader();
    for(;;){const batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));if(!batch.length)return;for(const child of batch)await walk(child,`${path}/${child.name}`,depth+1);}
  }
  for(const item of Array.from(dt.items??[])){
    const file=item.getAsFile?.();
    let entry:FileSystemEntry|null=null;
    try {entry=item.webkitGetAsEntry?.()??null;}
    catch(error){if(!file)throw error;}
    // Top-level File objects already contain the original bytes. In WebKit a
    // browser-created File may also expose an entry whose native path is absent.
    if(entry?.isDirectory)await walk(entry,entry.name,0);
    else if(file)add(file);
    else if(entry)await walk(entry,entry.name,0);
  }
  if(!sources.length)for(const file of Array.from(dt.files??[]))add(file);
  return sources;
}
