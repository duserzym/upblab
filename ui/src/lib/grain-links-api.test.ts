import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./review-results-api',()=>({resultPage:vi.fn()}));
import { resultPage } from './review-results-api';
import { sampleGrainLinks, grainLinkIndex, linkedRows, needsSampleGrainLinks } from './grain-links-api';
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
it('reuses the sample registry while independently paging loose links for 4000 fractions',async()=>{
 const fractions=Array.from({length:4000},(_,i)=>({...timsFraction,id:`f${i}`}));
 const registry={items:fractions,next:null};
 const loose={id:'loose',grain:{id:'grain-1',label:'G1',mount_id:'mount'}};
 vi.mocked(resultPage).mockResolvedValueOnce({items:[loose],next:'next'}).mockResolvedValueOnce({items:[],next:null});
 const start=performance.now();
 const first=await sampleGrainLinks('synthetic',undefined,registry);
 const firstMs=performance.now()-start;
 expect(first.fractions).toBe(fractions);expect(first.fractionNext).toBeNull();
 expect(vi.mocked(resultPage).mock.calls).toEqual([['/v1/samples/synthetic/loose-grains',{},undefined]]);
 const next=await sampleGrainLinks('synthetic',first,registry);
 expect(next.loose).toEqual([loose]);expect(next.looseNext).toBeNull();
 expect(vi.mocked(resultPage).mock.calls[1]).toEqual(['/v1/samples/synthetic/loose-grains',{},'next']);
 await sampleGrainLinks('synthetic',next,registry);expect(resultPage).toHaveBeenCalledTimes(2);
 expect(grainLinkIndex([next],[]).size).toBe(4000);
 console.info(`Merged sample links: before 3 sample summary reads; after 3 summary reads + 1 initial loose read/${firstMs.toFixed(2)} ms; registry reused for 4000 fractions; two explicit loose pages/2 extra requests/${(performance.now()-start).toFixed(2)} ms (no network)`);
});

it('reads sample grain links only for Grain colour or a trace of a loose source',()=>{
 const direct=timsFraction.sources;
 expect(needsSampleGrainLinks('default',false,direct)).toBe(false);
 expect(needsSampleGrainLinks('default',true,direct)).toBe(false);
 expect(needsSampleGrainLinks('grain',false,direct)).toBe(true);
 const loose=[{...direct[0],grain_id:null,loose_grain_id:'invented-loose'}];
 expect(needsSampleGrainLinks('default',false,loose)).toBe(false);
 expect(needsSampleGrainLinks('default',true,loose)).toBe(true);
 expect(needsSampleGrainLinks('default',true,[{...loose[0],retired_at:'2026-12-04'}])).toBe(false);
});
it('measures run, trace Back and sample registry sharing for a 4000-row server list',async()=>{
 const fractions=Array.from({length:4000},(_,i)=>({...timsFraction,id:`invented-${i}`}));
 vi.mocked(resultPage).mockImplementation(async(path,_filters,cursor)=>path==='/v1/fractions'
  ?{items:fractions.slice(Number(cursor??0),Number(cursor??0)+200),next:Number(cursor??0)+200<fractions.length?String(Number(cursor??0)+200):null}
  :{items:[],next:null});
 const count=()=>vi.mocked(resultPage).mock.calls.filter(([path])=>path==='/v1/fractions').length;
 const beforeStart=performance.now();
 // Baseline Merge fix 1 eagerly read links for both run entries, then the sample registry.
 await sampleGrainLinks('synthetic');await sampleGrainLinks('synthetic');
 await resultPage('/v1/fractions',{sample:'synthetic'});
 const before={requests:count(),ms:performance.now()-beforeStart};
 vi.mocked(resultPage).mockClear();const afterStart=performance.now();
 for(const tracing of [false,true])if(needsSampleGrainLinks('default',tracing,timsFraction.sources))await sampleGrainLinks('synthetic');
 const registry=await resultPage<typeof timsFraction>('/v1/fractions',{sample:'synthetic'});
 const first=await sampleGrainLinks('synthetic',undefined,registry);
 const after={requests:count(),ms:performance.now()-afterStart};
 expect(after.requests).toBe(1);
 // The sample view pages the registry; trace and colour reuse its accumulated rows.
 const page=await resultPage<typeof timsFraction>('/v1/fractions',{sample:'synthetic'},registry.next!);
 const accumulated={items:[...registry.items,...page.items],next:page.next};
 const next=await sampleGrainLinks('synthetic',first,accumulated);
 const afterExplicitPage={requests:count(),ms:performance.now()-afterStart};
 expect(before.requests).toBe(3);expect(afterExplicitPage.requests).toBe(2);
 expect(first.fractions).toHaveLength(200);expect(first.fractionNext).toBe('200');
 expect(next.fractions).toHaveLength(400);expect(next.fractionNext).toBe('400');
 expect(vi.mocked(resultPage).mock.calls.filter(([path])=>path==='/v1/fractions').map(([,filters,cursor])=>[filters,cursor])).toEqual([[{sample:'synthetic'},undefined],[{sample:'synthetic'},'200']]);
 console.info('Merge fix 2 modeled run/trace Back/sample sequence',JSON.stringify({rows:4000,before,after,afterExplicitPage,network:'none; immediate synthetic replies'}));
});
