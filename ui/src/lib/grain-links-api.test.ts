import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./review-results-api',()=>({resultPage:vi.fn()}));
import { resultPage } from './review-results-api';
import { sampleGrainLinks, grainLinkIndex, linkedRows } from './grain-links-api';
import { normalise } from './review-data';
import { timsFraction } from '../../tests/fixtures/review';
beforeEach(()=>{vi.mocked(resultPage).mockReset();});
it('pages fraction and loose lists independently and performs no row reads for 4000 links',async()=>{
 const fractions=Array.from({length:4000},(_,i)=>({...timsFraction,id:`f${i}`,sources:[{...timsFraction.sources[0],grain_id:`g${i}`}]}));
 let calls=0;
 vi.mocked(resultPage).mockImplementation(async(path,_filters,cursor)=>{calls++;return path==='/v1/fractions'?{items:fractions.slice(Number(cursor??0),Number(cursor??0)+200),next:Number(cursor??0)+200<4000?String(Number(cursor??0)+200):null}:{items:[],next:null};});
 const start=performance.now();const first=await sampleGrainLinks('synthetic');const firstMs=performance.now()-start;
 expect(calls).toBe(2);expect(first.fractions).toHaveLength(200);expect(first.fractionNext).toBe('200');
 let second=first;while(second.fractionNext)second=await sampleGrainLinks('synthetic',second);expect(calls).toBe(21);
 const index=grainLinkIndex([second],[]);expect(index.size).toBe(4000);
 expect(linkedRows([normalise({})],'f3999',index)[0].grainId).toBe('g3999');
 expect(vi.mocked(resultPage).mock.calls.slice(0,3)).toEqual([['/v1/fractions',{sample:'synthetic'},undefined],['/v1/samples/synthetic/loose-grains',{},undefined],['/v1/fractions',{sample:'synthetic'},'200']]);
 console.info(`AH22 link reads: before 0 requests/0 ms; first page 2 requests/${firstMs.toFixed(2)} ms; full mocked 4000 links 21 requests/${(performance.now()-start).toFixed(2)} ms (no network)`);
});
it('keeps available sources when the loose list is unavailable and names the failure',async()=>{
 vi.mocked(resultPage).mockImplementation((path)=>{if(path==='/v1/fractions')return Promise.resolve({items:[timsFraction],next:null});throw new Error('HTTP 404: not found');});
 const links=await sampleGrainLinks('synthetic');expect(grainLinkIndex([links],[]).get(timsFraction.id)?.id).toBe('grain-1');expect(links.notes[0]).toContain('HTTP 404');
});
