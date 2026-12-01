import {expect,it} from 'vitest';import {niceTicks,tickText} from './plot-ticks';
it('uses 1–2–5 increments and keeps TIMS ticks distinct at narrow zooms',()=>{for(const span of [1e-9,.001,3,30,7000]){const ticks=niceTicks(550,550+span,500);expect(ticks.length).toBeGreaterThan(1);const step=ticks[1]-ticks[0];const mantissa=step/10**Math.floor(Math.log10(step)+1e-7);expect([1,2,5,10].some(n=>Math.abs(mantissa-n)<.01)).toBe(true);expect(new Set(ticks.map(v=>tickText(v,step))).size).toBe(ticks.length);}expect(niceTicks(1,1,400)).toEqual([]);});

it('keeps at least three distinct 1–2–5 ticks on short axes',()=>{
  for(const pixels of [45,75,110,200,500])for(const [lo,hi] of [[.7189992,.7190108],[.08909976,.08910324],[0,10],[-.4,.1],[548.5,554]]){
    const ticks=niceTicks(lo,hi,pixels);expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks.every(t=>t>=lo&&t<=hi)).toBe(true);
    const step=ticks[1]-ticks[0];expect(new Set(ticks.map(v=>tickText(v,step))).size).toBe(ticks.length);
  }
});
