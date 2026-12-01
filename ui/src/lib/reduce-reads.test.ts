import {beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({get:vi.fn()}));
vi.mock('./identity.svelte',()=>({identity:{target:{server:'demo'},account:{id:'demo'},revision:1,get:mocks.get}}));
import {resultPage,requestMetrics} from './review-results-api';
import {filterReduction,emptyReduceFilters,type ReduceRecord} from './reduce-browser';
beforeEach(()=>{mocks.get.mockReset();requestMetrics.count=0;requestMetrics.milliseconds=0;});
it('measures the extra method read and keeps thousands of records independent of per-card calls',async()=>{
 const rows=Array.from({length:5000},(_,i)=>({id:`demo-${i}`}));
 mocks.get.mockImplementation(async(path:string)=>{const url=new URL(path,'https://demo.invalid');const start=Number(url.searchParams.get('after')??0);return {status:200,body:rows.slice(start,start+200),nextCursor:start+200<rows.length?String(start+200):undefined};});
 await resultPage('/v1/sessions');const before={count:requestMetrics.count,milliseconds:requestMetrics.milliseconds};expect(before.count).toBe(1);
 requestMetrics.count=0;requestMetrics.milliseconds=0;
 let page=await resultPage('/v1/sessions',{with_context:'true'});await resultPage('/v1/tims/reduction/runs',{with_context:'true'});expect(requestMetrics.count).toBe(2);expect(page.items).toHaveLength(200);const after={count:requestMetrics.count,milliseconds:requestMetrics.milliseconds};
 // Explicit paging, with local search/grouping having no transport effect.
 while(page.next)page=await resultPage('/v1/sessions',{with_context:'true'},page.next);
 const records=rows.map((row,i)=>({...row,method:'la' as const,sampleCount:1,reduced:'',countLabel:'spots',accepted:null,rejected:null,name:`Demo ${i}`,samples:['Invented'],projects:[],locations:[],instrument:'',reference:'',analyst:'',acquired:'',status:'raw only',count:0})) satisfies ReduceRecord[];
 const count=requestMetrics.count;expect(filterReduction(records,{...emptyReduceFilters(),q:'invented'})).toHaveLength(5000);expect(requestMetrics.count).toBe(count);expect(count).toBe(26);
 console.info('Round C mocked read metrics',JSON.stringify({before,after,allSessionPagesPlusTims:count,milliseconds:requestMetrics.milliseconds}));
});
