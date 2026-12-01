import { expect, it } from 'vitest';
import type { BatchOut } from './tims-api';
import { usageBySet, usageDayIndex, usageLevel, usageWindow, usageSummary } from './tims-capsule-usage';

const date = '2026-11-25';
const use = (count: number, step = 'ca', day = date) => ({
  step_id: step, method_code: 'SP-TIMS-CA', step_name: 'Abrasion', date: day, capsule_count: count, minerals: ['zircon'],
});
const row = (id: string, set: string, schedule?: BatchOut['schedule']) =>
  ({ id, capsule_set_id: set, started_on: date, schedule, counts: { capsules: 99 } }) as BatchOut;

it('starts the 52-week grid on Sunday and leaves future cells outside the query', () => {
  const period = usageWindow(date, 52);
  expect(period).toEqual({ start: '2025-11-30', end: date });
  expect(usageDayIndex(period.start, date)).toBe(360);
  expect(usageWindow('2024-02-29', 13)).toEqual({ start: '2023-12-03', end: '2024-02-29' });
});
it('groups real step dates by set, sums stored counts, and excludes other dates', () => {
  const days = usageBySet([
    row('a', 'set1', [use(4), use(2), use(5, 'other'), use(100, 'future', '2026-11-26')]),
    row('b', 'set1', [use(3)]), row('c', 'set2', [use(1)]),
  ], '2026-11-01', date);
  expect([...days.get('set1')!.keys()]).toEqual([date]);
  expect(days.get('set1')!.get(date)).toMatchObject({ recorded: 14, legacy: false });
  expect(days.get('set1')!.get(date)!.events).toHaveLength(3);
  expect(days.get('set2')!.get(date)?.recorded).toBe(1);
});
it('never treats legacy batch starts as capsule counts', () => {
  const days = usageBySet([row('a', 'old'), row('b', 'mixed'), row('c', 'mixed', [use(9)]), row('d', 'empty', [])], date, date);
  expect(days.get('old')!.get(date)).toMatchObject({ legacy: true, recorded: 0 });
  expect(usageLevel(days.get('old')!.get(date))).toBe('legacy');
  expect(usageLevel(days.get('mixed')!.get(date))).toBe(2);
  expect(usageLevel(days.get('empty')?.get(date))).toBe(0);
});
it.each([[0, 1], [4, 1], [5, 2], [9, 2], [10, 3], [14, 3], [15, 4], [37, 4]])('keeps shared intensity buckets at count %i', (recorded, level) => {
  expect(usageLevel({ recorded, legacy: false, events: [] })).toBe(level);
});

it.each([13, 26, 52])('keeps %i-week periods contiguous across leap dates and year boundaries', weeks => {
  for (const end of ['2024-02-29', '2026-01-01', '2026-11-25', '2026-11-28']) {
    const period = usageWindow(end, weeks);
    const index = usageDayIndex(period.start, end);
    expect(new Date(`${period.start}T00:00:00Z`).getUTCDay()).toBe(0);
    expect(index).toBeGreaterThanOrEqual((weeks - 1) * 7);
    expect(index).toBeLessThan(weeks * 7);
    const previousEnd = new Date(Date.parse(period.start) - 86400000).toISOString().slice(0, 10);
    const previous = usageWindow(previousEnd, weeks);
    expect(usageDayIndex(previous.start, previous.end)).toBe(weeks * 7 - 1);
    expect(usageDayIndex(previousEnd, period.start)).toBe(1);
  }
});

it('groups 2400 invented batches once for every set and keeps paging distinguishable', () => {
  const rows = Array.from({ length: 2400 }, (_, i) => row(`invented-${i}`, `set-${i % 3}`, [use(2), use(1, 'diss')]));
  const period = usageWindow(date, 52);
  const before = performance.now();
  // Previous per-set UI grouped and requested each set separately. This timing
  // measures pure grouping only, not rendering or server/network latency.
  const separate = Array.from({ length: 3 }, (_, i) => usageBySet(rows.filter(row => row.capsule_set_id === `set-${i}`), period.start, period.end));
  const beforeMs = performance.now() - before;
  const begin = performance.now();
  const shared = usageBySet(rows, period.start, period.end);
  const sharedMs = performance.now() - begin;
  expect(shared.size).toBe(3);
  for (let i = 0; i < 3; i++) {
    expect(shared.get(`set-${i}`)).toEqual(separate[i].get(`set-${i}`));
    expect(shared.get(`set-${i}`)?.get(date)).toMatchObject({ recorded: 2400, legacy: false });
    expect(shared.get(`set-${i}`)?.get(date)?.events).toHaveLength(1600);
  }
  expect(usageBySet(rows.slice(0, 200), period.start, period.end).get('set-0')?.get(date)?.recorded).toBe(201);
  console.info(`Capsule usage grouping / 2400 invented batches, 3 sets: separate ${beforeMs.toFixed(2)} ms; shared ${sharedMs.toFixed(2)} ms. No network requests in this helper test.`);
});


it('keeps unloaded, partial, empty and legacy summary wording truthful', () => {
  expect(usageSummary(undefined, false, false)).toBe('Usage not loaded');
  expect(usageSummary(undefined, true, false)).toBe('0 recorded active days');
  expect(usageSummary(undefined, true, true)).toBe('0 loaded active days');
  const days = usageBySet([row('a', 'mixed'), row('b', 'mixed', [use(9)])], date, date).get('mixed');
  expect(usageSummary(days, true, true)).toBe('1 loaded active day · 1 batch-start day');
});
