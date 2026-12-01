import { expect,it } from 'vitest';
import { Sha256 } from './sha256';
it('matches standard SHA-256 across empty, padding, block and chunk boundaries',async()=>{for(const size of [0,1,3,55,56,63,64,65,127,1024,1048593]){const bytes=Uint8Array.from({length:size},(_,i)=>i%251);const hash=new Sha256();for(let i=0;i<size;i+=37)hash.update(bytes.subarray(i,i+37));expect(hash.hex()).toBe(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join(''));}});
