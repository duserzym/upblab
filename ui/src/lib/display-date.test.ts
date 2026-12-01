import { expect, it } from 'vitest';
import { displayDate } from './display-date';

it('keeps calendar dates on the recorded day, including leap days', () => {
  expect(displayDate('2026-11-25')).toBe('25 Nov 2026');
  expect(displayDate('2024-02-29')).toBe('29 Feb 2024');
});

it('shows local timestamps with the year and minute precision', () => {
  expect(displayDate(new Date(2026, 10, 25, 10, 0).toISOString())).toBe('25 Nov 2026 10:00');
});

it('keeps unknown text verbatim and distinguishes missing dates', () => {
  expect(displayDate('Date unavailable')).toBe('Date unavailable');
  expect(displayDate('2026-02-30')).toBe('2026-02-30');
  expect(displayDate('2026-13-01')).toBe('2026-13-01');
  expect(displayDate(null)).toBe('Not recorded');
});
