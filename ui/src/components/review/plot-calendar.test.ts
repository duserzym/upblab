import { expect, it } from 'vitest';
import { calendarTicks } from './plot-calendar';

const day = (s:string) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
const measure = (text:string) => text.length * 7;
it('fits distinct calendar labels at inspector and full-workspace widths, with years at changes', () => {
  for (const pixels of [95, 115, 240, 650, 1100, 1950]) for (const [lo,hi] of [
    [day('2025-11-25'),day('2026-02-06')], [day('2024-02-26'),day('2024-03-03')],
    [day('2010-01-01'),day('2035-12-31')], [day('2026-11-25')-.01,day('2026-11-25')+.01],
  ]) {
    const ticks = calendarTicks(lo,hi,pixels,measure);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks[0].label).toMatch(/\d{4}$/);
    let previousRight = -Infinity;
    for (const tick of ticks) {
      expect(tick.value).toBeGreaterThanOrEqual(lo); expect(tick.value).toBeLessThanOrEqual(hi);
      const center = (tick.value-lo)/(hi-lo)*pixels;
      expect(center-tick.width/2).toBeGreaterThanOrEqual(0);
      expect(center+tick.width/2).toBeLessThanOrEqual(pixels);
      expect(center-tick.width/2-previousRight).toBeGreaterThanOrEqual(8);
      previousRight=center+tick.width/2;
    }
    expect(new Set(ticks.map(t=>t.label)).size).toBe(ticks.length);
  }
  const ticks = calendarTicks(day('2025-11-25'),day('2026-02-06'),1100,measure);
  expect(ticks.filter(t=>t.label.endsWith('2025'))).toHaveLength(1);
  expect(ticks.filter(t=>t.label.endsWith('2026'))).toHaveLength(1);
  expect(ticks.slice(1).some(t=>!t.label.match(/\d{4}$/))).toBe(true);
});
it('chooses coarser steps for wide text and handles empty or invalid views', () => {
  const range = [day('2026-01-01'),day('2026-05-31')] as const;
  const ordinary = calendarTicks(...range,650,measure);
  const wider = calendarTicks(...range,650,s=>measure(s)*3);
  expect(wider.length).toBeLessThan(ordinary.length);
  expect(calendarTicks(1,1,300,measure)).toEqual([]);
  expect(calendarTicks(NaN,2,300,measure)).toEqual([]);
  expect(calendarTicks(0,10,0,measure)).toEqual([]);
});
