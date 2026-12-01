import {afterEach,expect,it,vi} from 'vitest';
vi.mock('./platform',()=>({isDesktop:false,desktopAuth:{},logInfo:vi.fn(),logWarn:vi.fn()}));
vi.mock('./outbox.svelte',()=>({outbox:{enqueue:vi.fn()}}));
vi.mock('./tims-rights.svelte',()=>({timsRights:{canEdit:()=>false}}));
import {identity} from './identity.svelte';
import {connectivity} from './connectivity.svelte';
import {oversight} from './oversight.svelte';
import {blanks} from './tims-blank-api';
import {blankUse,blankStat} from '../../tests/fixtures/tims-blanks';
afterEach(()=>{oversight.reset();connectivity.reset();vi.unstubAllGlobals();});
it('revalidates every capsule-blank GET with private ETags and reuses 304 data without cross-viewer cache reuse',async()=>{
  oversight.reset();vi.stubGlobal('sessionStorage',{getItem:()=> 'invented-token'});
  identity.target={server:'https://capsule-cache.invalid',key:'invented'};identity.state={signedIn:true,account:{id:'invented',username:'invented'},offline:false};
  const fetch=vi.fn(async(url:string,init:RequestInit)=>{
    const history=url.includes('blank-history'),tag=history?'"invented-history"':url.includes('capsule-blank-series')?'"invented-all"':'"invented-set"';
    if(new Headers(init.headers).get('If-None-Match')===tag)return new Response(null,{status:304});
    return new Response(JSON.stringify({items:[history?blankUse():blankStat()]}),{headers:{ETag:tag,'Cache-Control':'private, no-cache'}});
  });vi.stubGlobal('fetch',fetch);
  const reads=[()=>blanks.history('invented-set',1),()=>blanks.setSeries('invented-set','month'),()=>blanks.allSeries('month')];
  const first=await Promise.all(reads.map(read=>read()));expect(fetch).toHaveBeenCalledTimes(3);
  const second=await Promise.all(reads.map(read=>read()));expect(second).toEqual(first);expect(fetch).toHaveBeenCalledTimes(6);
  expect(fetch.mock.calls.slice(3).every(([,init])=>new Headers(init.headers).has('If-None-Match'))).toBe(true);
  oversight.select({username:'invented-viewer',name:'Invented viewer'});await blanks.history('invented-set',1);
  const last=fetch.mock.calls.at(-1)!;expect(last[0]).toContain('as=invented-viewer');expect(new Headers(last[1].headers).has('If-None-Match')).toBe(false);
});

it.each([401,403,404,405,503])('an optional %s read preserves offline edits and read-only copy state on every history route',async status=>{
  vi.stubGlobal('sessionStorage',{getItem:()=> 'invented-token'});
  identity.target={server:`https://capsule-offline-${status}.invalid`,key:'invented'};
  identity.state={signedIn:true,account:{id:'invented',username:'invented'},offline:false};
  const recovered=vi.fn(),copy='Invented offline copy, read-only',asOf='2026-11-06T10:00:00Z';
  connectivity.start(vi.fn(),recovered);
  const fetch=vi.fn(async()=>new Response(JSON.stringify({detail:'Invented optional history refusal'}),{status}));
  vi.stubGlobal('fetch',fetch);
  try {
    for(const read of [()=>blanks.history('invented-set',1),()=>blanks.setSeries('invented-set','month'),()=>blanks.allSeries('month')]){
      connectivity.report({status:200,body:[],offlineCopy:copy,cached:{asOf,reason:'unreachable'}});
      if(status===404||status===405)expect((await read()).available).toBe(false);
      else await expect(read()).rejects.toThrow(String(status));
      expect(connectivity.state).toBe('offline');expect(connectivity.asOf).toBe(asOf);
      expect(connectivity.offlineCopy).toBe(copy);expect(recovered).not.toHaveBeenCalled();
    }
    expect(fetch).toHaveBeenCalledTimes(3);
  } finally {connectivity.stop();}
});

it('a successful optional history read still establishes a live recovery',async()=>{
  vi.stubGlobal('sessionStorage',{getItem:()=> 'invented-token'});
  identity.target={server:'https://capsule-recovered.invalid',key:'invented'};
  identity.state={signedIn:true,account:{id:'invented',username:'invented'},offline:false};
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({items:[blankUse()]}))));
  connectivity.report({status:200,body:[],cached:{asOf:'2026-11-06T10:00:00Z',reason:'unreachable'}});
  expect((await blanks.history('invented-set',1)).items).toHaveLength(1);
  expect(connectivity.state).toBe('online');expect(connectivity.asOf).toBeNull();
});
