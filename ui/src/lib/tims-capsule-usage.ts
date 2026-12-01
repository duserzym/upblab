import type { BatchOut } from './tims-api';
import { addDays, daysBetween } from './tims-batch-list';
import { emptyBatchFilters } from './tims-model';
import { batchEvents, type BatchEvent } from './tims-schedule';

export type UsageDay = { events: BatchEvent[]; recorded: number; legacy: boolean };
export const usageWindow = (end: string, weeks: number) => ({
  start: addDays(end, -new Date(`${end}T00:00:00Z`).getUTCDay() - (weeks - 1) * 7), end,
});
export const usageDayIndex = (start: string, date: string) => daysBetween(start, date);
export function usageBySet(rows: BatchOut[], start: string, end: string) {
  const sets = new Map<string, Map<string, UsageDay>>();
  for (const event of batchEvents(rows, emptyBatchFilters(), { start, end })) {
    const set = event.batch.capsule_set_id;
    let days = sets.get(set);
    if (!days) { days = new Map(); sets.set(set, days); }
    let day = days.get(event.date);
    if (!day) { day = { events: [], recorded: 0, legacy: false }; days.set(event.date, day); }
    day.events.push(event);
    if (event.legacy) day.legacy = true;
    else day.recorded += event.capsule_count;
  }
  return sets;
}
export function usageLevel(day?: UsageDay) {
  if (!day) return 0;
  if (!day.recorded) return day.legacy ? 'legacy' : 1;
  return day.recorded < 5 ? 1 : day.recorded < 10 ? 2 : day.recorded < 15 ? 3 : 4;
}

export function usageSummary(days: Map<string, UsageDay> | undefined, loaded: boolean, partial: boolean) {
  const values = [...(days?.values() ?? [])];
  const active = values.filter(day => day.events.some(item => !item.legacy)).length;
  const starts = values.filter(day => day.legacy).length;
  return (loaded ? `${active} ${partial ? 'loaded ' : 'recorded '}active ${active === 1 ? 'day' : 'days'}` : 'Usage not loaded')
    + (starts ? ` · ${starts} batch-start ${starts === 1 ? 'day' : 'days'}` : '');
}
