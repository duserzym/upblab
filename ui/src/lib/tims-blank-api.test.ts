import {beforeEach,expect,it,vi} from 'vitest';
vi.mock('./identity.svelte',()=>({identity:{get:vi.fn(),target:{server:'https://invented.example'},account:{id:'invented'},revision:1}}));
vi.mock('./outbox.svelte',()=>({outbox:{enqueue:vi.fn()}}));
vi.mock('./tims-rights.svelte',()=>({timsRights:{canEdit:vi.fn(()=>true)}}));
vi.mock('./oversight.svelte',()=>({oversight:{assertWritable:vi.fn()}}));
import {identity} from './identity.svelte';
import {outbox} from './outbox.svelte';
import {timsRights} from './tims-rights.svelte';
import {blanks,blankNumber,parseBlankStat,parseBlankUse,type BlankObservationInput} from './tims-blank-api';
import {requestMetrics} from './review-results-api';
import {blankUse,blankStat} from '../../tests/fixtures/tims-blanks';
beforeEach(()=>{vi.clearAllMocks();vi.mocked(timsRights.canEdit).mockReturnValue(true);vi.mocked(identity.get).mockResolvedValue({status:200,body:{items:[]}});});
it('parses decimal text and preserves provenance, unknown classification, stale and zero uncertainty',()=>{
  const row=blankUse({uncertainty_pg:'0',uncertainty_sigma:2,stale:true,eligibility:'unknown',mineral:null});
  expect(parseBlankUse(row)).toEqual(row);expect(blankNumber('0')).toBe(0);
  for(const value of ['', 'NaN','Infinity',-2,null,0,'-1','0x10',' 0.2'])expect(blankNumber(value)).toBeNull();
  for(const patch of [{pb_blank_pg:0},{uncertainty_sigma:null},{stale:undefined},{eligibility:'guessed'},{used_on:'nonsense'},{used_on:'2026-02-31'}])expect(()=>parseBlankUse({...row,...patch})).toThrow();
  const stat=blankStat({sd_pg:null,weighted_mean_pg:null,weighted_uncertainty_pg:null,weighted_uncertainty_sigma:null});expect(parseBlankStat(stat)).toEqual(stat);
  expect(()=>parseBlankStat({...stat,n:-1})).toThrow();expect(()=>parseBlankStat({...stat,weighted_uncertainty_sigma:1})).toThrow();expect(()=>parseBlankStat({...stat,excluded_reasons:{invented:-1}})).toThrow();
});
it('uses the identity ETag read path and opaque bounded cursors on all three routes',async()=>{
  vi.mocked(identity.get).mockResolvedValue({status:200,body:{items:[blankUse()]},nextCursor:'signed/one?x=y'});
  const first=await blanks.history('set/one',3,'zircon',true);expect(first.items).toHaveLength(1);
  vi.mocked(identity.get).mockResolvedValue({status:200,body:{items:[]}});
  await blanks.history('set/one',3,'zircon',true,first.next!);await blanks.setSeries('set/one','batch','blank');await blanks.allSeries('month','both',true);
  const urls=vi.mocked(identity.get).mock.calls.map(([p])=>new URL(p,'https://invented.example'));
  expect(urls[0].pathname).toContain('set%2Fone/positions/3/blank-history');expect(urls[1].searchParams.get('after')).toBe('signed/one?x=y');
  expect(urls[1].searchParams.get('eligibility')).toBe('all');expect(urls[2].searchParams.get('kind')).toBe('blank');expect(urls[3].searchParams.get('group')).toBe('set');expect(urls.every(u=>u.searchParams.get('limit')==='200')).toBe(true);expect(outbox.enqueue).not.toHaveBeenCalled();
});
it.each([404,405])('treats older-server %s reads as optional',async status=>{vi.mocked(identity.get).mockResolvedValue({status,body:{detail:'Invented older server'}});for(const request of [()=>blanks.history('s',1),()=>blanks.setSeries('s','month'),()=>blanks.allSeries('month')])expect(await request()).toEqual({available:false,items:[],next:null});});
it('retains status and server reasons, rejects malformed pages and repeated cursors',async()=>{
  vi.mocked(identity.get).mockResolvedValueOnce({status:403,body:{detail:'Invented permission refusal'}});await expect(blanks.allSeries('month')).rejects.toThrow('403: Invented permission refusal');
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:[]});await expect(blanks.allSeries('month')).rejects.toThrow();
  vi.mocked(identity.get).mockResolvedValueOnce({status:200,body:{items:[]},nextCursor:'same'});await expect(blanks.history('s',1,'both',false,'same')).rejects.toThrow('repeated');
});
it('discards replies from the previous account or server',async()=>{
  const original=identity.revision;
  vi.mocked(identity.get).mockImplementationOnce(async()=>{identity.revision++;return{status:200,body:{items:[]}} as never;});
  await expect(blanks.allSeries('month')).rejects.toThrow('account or server changed');identity.revision=original;
});
it('pages 4000 synthetic assertions on demand with one request per page and records timing',async()=>{
  const before={...requestMetrics},start=performance.now();
  vi.mocked(identity.get).mockImplementation(async path=>{const n=Number(new URL(path,'https://invented.example').searchParams.get('after')??0);return{status:200,body:{items:Array.from({length:200},(_,i)=>blankUse({row_id:`invented-${n+i}`}))},nextCursor:n+200<4000?String(n+200):undefined} as never;});
  let p=await blanks.history('invented',1),count=p.items.length;expect(identity.get).toHaveBeenCalledTimes(1);
  while(p.next){p=await blanks.history('invented',1,'both',false,p.next);count+=p.items.length;}
  expect(count).toBe(4000);expect(identity.get).toHaveBeenCalledTimes(20);expect(requestMetrics.count-before.count).toBe(20);
  console.info(`Capsule blank history: baseline 0 reads; first page 1 read; requested 4000 assertions in 20 bounded reads, ${(performance.now()-start).toFixed(1)} ms mock elapsed; ${(requestMetrics.milliseconds-before.milliseconds).toFixed(1)} ms measured read time.`);
});
it('queues exact decimal text and correction identity through the durable idempotent outbox, refuses viewers',async()=>{
  const body:BlankObservationInput={lab_id:'invented-lab',capsule_set_id:'invented-set',position:1,batch_id:'invented-batch',fraction_id:'invented-fraction',source:'measured_lab_blank',pb_blank_pg:'0.250000000000000000000001',uncertainty_pg:'0.02',uncertainty_sigma:2,publisher:'UPb Lab',supersedes_id:'invented-earlier',note:'Invented correction'};
  await blanks.add(body);expect(outbox.enqueue).toHaveBeenCalledWith({method:'POST',path:'/v1/tims/capsule-blank-observations',objectKey:'capsule_blank:invented-set:1',body});
  vi.mocked(timsRights.canEdit).mockReturnValue(false);expect(()=>blanks.add(body)).toThrow('TIMS editing access');expect(outbox.enqueue).toHaveBeenCalledTimes(1);
});
