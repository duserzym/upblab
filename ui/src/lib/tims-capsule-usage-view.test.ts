import { expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import type { BatchOut } from './tims-api';
import { usageBySet } from './tims-capsule-usage';
import CapsuleUsageHeatmap from '../components/tims/CapsuleUsageHeatmap.svelte';

vi.mock('./shell.svelte', () => ({ shell: { openTimsBatch: vi.fn() } }));

const date = '2026-11-12';
const samples = [{ id: 'invented-a', name: 'Invented zircon A' }, { id: 'invented-b', name: 'Invented zircon B' }];
const schedule = [{ step_id: 'invented-diss', method_code: 'SP-TIMS-DISS', step_name: 'Dissolution', date, capsule_count: 9, minerals: ['zircon'] }];
const batch = { id: 'invented-batch', capsule_set_id: 'invented-set', started_on: date, samples, schedule } as BatchOut;
function eventTexts(row: BatchOut) {
  const html = render(CapsuleUsageHeatmap, { props: {
    name: 'Invented set', start: '2026-11-08', end: '2026-11-14', weeks: 1,
    days: usageBySet([row], date, date).get(row.capsule_set_id),
    loaded: true, partial: false, pinned: date, onpick: () => {},
  } }).body;
  return [...html.matchAll(/<button\b[^>]*class="[^"]*event-link[^"]*"[^>]*>([\s\S]*?)<\/button>/g)]
    .map(([, body]) => body.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
}

it('names the real samples and recorded capsule count separately from the Z1 step code', () => {
  expect(eventTexts(batch)).toEqual(['Z1 Step: Dissolution Method: SP-TIMS-DISS Samples: Invented zircon A, Invented zircon B Capsules: 9']);
});

it.each([undefined, []])('states when sample names are absent instead of treating Z1 as a sample', samples => {
  expect(eventTexts({ ...batch, samples })).toEqual(['Z1 Step: Dissolution Method: SP-TIMS-DISS Samples: Not recorded Started: Thursday, November 12, 2026 Capsules: 9']);
});

it('keeps a recorded zero and never invents a legacy capsule count', () => {
  expect(eventTexts({ ...batch, schedule: [{ ...schedule[0], capsule_count: 0 }] })[0]).toContain('Capsules: 0');
  const legacy = eventTexts({ ...batch, samples: undefined, schedule: undefined, counts: { capsules: 99 } as BatchOut['counts'] });
  expect(legacy).toEqual(['Batch start Samples: Not recorded Started: Thursday, November 12, 2026']);
});
