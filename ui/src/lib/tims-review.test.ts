import {expect,it} from 'vitest';
import {run as acquisition} from '../../tests/fixtures/tims-reduction';
import {timsSpot,runGroups,reductionUnavailable,timsTwPolygon,type DateRevision} from './tims-review';
const d:DateRevision={lab_id:'lab',created_by_id:null,created_by_name:null,ever_approved:false,parent_id:null,author_id:'invented',engine_version:'Synthetic/1',revision_hash:'a'.repeat(64),warnings:[],id:'r',fraction_id:'f',created_at:'2026-11-30',is_current:true,is_stale:false,date68_ma:550.15,date68_2s_ma:.03,ratio68:.0891,ratio68_2s_pct:.01,ratio75:.719,ratio75_2s_pct:.02,ratio76:.0585,ratio76_2s_pct:.01,rho75_68:.7,canonical_results:'{"206Pb/238U date":999,"disc%":0.1}'};
it('reads summaries before canonical fields, retains draft/stale state and never derives ages or disc',()=>{
  const spot=timsSpot(d);expect(spot.date?.value).toBe(550.15);expect(spot.values['disc%']).toBe(.1);expect(spot.values['206Pb/238U_2e']).toBeCloseTo(.0891*.01/100,15);expect(timsTwPolygon(spot)).toBeTruthy();
  const missing=timsSpot({...d,is_current:false,is_stale:true,canonical_results:'bad json',date68_ma:null});expect(missing.date).toBeNull();expect(missing.values['disc%']).toBeNull();expect(missing.flags).toContain('Draft');expect(missing.flags).toContain('Stale date');
});
it('lists analysis dates most recent first and deduplicates Pb/U fraction links',()=>{
  const runs=runGroups([{...acquisition,id:'1',fraction_id:'f',run_name:'Pb',instrument:'Invented',acquired_at:'2026-11-30T00:00Z'},{...acquisition,id:'2',fraction_id:'f',run_name:'U',instrument:'Invented',acquired_at:'2026-11-30T01:00Z'},{...acquisition,id:'3',fraction_id:null,run_name:'Pb',instrument:'Invented',acquired_at:'2026-11-29T01:00Z'}]);expect(runs[0].date).toBe('2026-11-30');expect(runs[0].fractionIds).toEqual(['f']);
});
it('falls back only on unsupported optional reads, preserving authentication and server errors',()=>{for(const status of [404,405])expect(reductionUnavailable({status})).toBe(true);for(const status of [401,403,500])expect(reductionUnavailable({status})).toBe(false);});
it('never treats current-pointer approval as an acceptance flag',()=>{expect(timsSpot(d).date?.passes).toBeNull();expect(timsSpot({...d,canonical_results:'{"accepted":false}'}).date?.passes).toBe(false);});
