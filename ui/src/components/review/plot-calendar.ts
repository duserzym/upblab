import { displayDate } from '../../lib/display-date';

const dayMs = 86_400_000;
export interface CalendarTick { value: number; label: string; width: number }

/** UTC calendar steps; text is measured in the same font as the canvas axis. */
export function calendarTicks(lo: number, hi: number, pixels: number, measure: (text: string) => number): CalendarTick[] {
  if (![lo, hi, pixels].every(Number.isFinite) || hi <= lo || pixels <= 0) return [];
  const date = (value: number) => new Date(Math.round(value) * dayMs);
  if (![date(lo).getTime(), date(hi).getTime()].every(Number.isFinite)) return [];
  const fullLabel = (value: number) => displayDate(date(value).toISOString().slice(0, 10));
  const candidates: number[][] = [];
  for (const step of [1, 2, 3, 7, 14]) {
    const first = Math.ceil(lo / step) * step, count = Math.floor((hi - first) / step) + 1;
    if (count > 0 && count <= Math.max(4, pixels / 25)) candidates.push(Array.from({length:count}, (_, i) => first + i * step));
  }
  const start = date(lo), end = date(hi);
  const firstMonth = start.getUTCFullYear() * 12 + start.getUTCMonth();
  const lastMonth = end.getUTCFullYear() * 12 + end.getUTCMonth();
  const yearStep = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, (lastMonth - firstMonth) / 12))));
  for (const step of [1, 2, 3, 6, 12, 24, 60, ...[1, 2, 5, 10].map(n => n * yearStep * 12)]) {
    const count = Math.floor((lastMonth - firstMonth) / step) + 1;
    if (count > Math.max(4, pixels / 25)) continue;
    const values: number[] = [];
    for (let month = Math.ceil(firstMonth / step) * step; month <= lastMonth; month += step) {
      const d = new Date(0); d.setUTCFullYear(Math.floor(month / 12), month % 12, 1);
      const value = d.getTime() / dayMs;
      if (value >= lo && value <= hi) values.push(value);
    }
    candidates.push(values);
  }
  for (const values of candidates) {
    const ticks: CalendarTick[] = [];
    let previousYear: number | undefined, right = -Infinity, overlap = false;
    for (const value of values) {
      const year = date(value).getUTCFullYear(), full = fullLabel(value);
      const label = year === previousYear ? full.replace(/ -?\d+$/, '') : full;
      const width = measure(label), x = (value - lo) / (hi - lo) * pixels;
      // Keep text inside the plot even when a tick falls on a frame edge.
      if (x - width / 2 < 0 || x + width / 2 > pixels) continue;
      if (x - width / 2 < right + 8) { overlap = true; break; }
      ticks.push({value, label, width}); previousYear = year; right = x + width / 2;
    }
    if (!overlap && ticks.length >= 2) return ticks;
  }
  // A narrow inspector or a sub-day zoom still gets one centred dated reference.
  const value = (lo + hi) / 2, label = fullLabel(value), width = measure(label);
  return width <= pixels ? [{value, label, width}] : [];
}
