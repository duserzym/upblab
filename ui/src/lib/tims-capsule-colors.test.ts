import { expect, it } from 'vitest';
import { CapsuleColors, capsuleColorsKey } from './tims-capsule-colors';
import { capsulePalette } from './tims-capsule-palette';

const viewer = { server: 'https://invented.invalid/', account: 'invented-account' };
function storage() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

it('persists independent choices by immutable ID and resets to the same automatic ramp', () => {
  const store = storage(), colors = new CapsuleColors(viewer, 'lab', store);
  colors.register(['a', 'b']);
  const automatic = colors.get('a');
  colors.set('a', 'rose'); colors.set('b', 'cyan');
  const renamed = new CapsuleColors(viewer, 'lab', store);
  renamed.register(['b', 'a']);
  expect(renamed.choice('a')).toBe('rose'); expect(renamed.get('b').name).toBe('cyan');
  expect(renamed.style('a')).toContain(capsulePalette.find(color => color.name === 'rose')!.light[0]);
  renamed.set('a', 'automatic');
  expect(renamed.get('a')).toEqual(automatic);
  expect(new CapsuleColors(viewer, 'lab', store).choice('b')).toBe('cyan');
  expect(new CapsuleColors(viewer, 'lab', store).choice('a')).toBe('automatic');
});

it('keeps automatic slots distinct and stable through catalog page regrouping and new creations', () => {
  const store = storage(), colors = new CapsuleColors(viewer, 'lab', store);
  const ids = Array.from({ length: 10 }, (_, i) => `id-${i}`);
  colors.register(ids.slice(0, 4)); colors.register(ids.slice(4));
  const ramps = ids.map(id => colors.style(id));
  const reloaded = new CapsuleColors(viewer, 'lab', store);
  reloaded.register([...ids].reverse().slice(0, 3)); reloaded.register(ids); reloaded.register(['new-id']);
  expect(ids.map(id => reloaded.style(id))).toEqual(ramps);
  expect(new Set(ids.map(id => reloaded.get(id).name)).size).toBe(10);
});

it('isolates account, server and lab and normalizes a trailing server slash', () => {
  const store = storage(), colors = new CapsuleColors(viewer, 'lab', store);
  colors.set('a', 'orange');
  expect(new CapsuleColors({ ...viewer, server: 'https://invented.invalid' }, 'lab', store).choice('a')).toBe('orange');
  for (const [who, lab] of [[{ ...viewer, account: 'other' }, 'lab'], [{ ...viewer, server: 'https://other.invalid' }, 'lab'], [viewer, 'other-lab']] as const) {
    expect(new CapsuleColors(who, lab, store).choice('a')).toBe('automatic');
  }
});

it('never reads or writes stored settings without a signed-in viewer scope (including view-as)', () => {
  const forbidden = { getItem: () => { throw new Error('Unexpected read'); }, setItem: () => { throw new Error('Unexpected write'); } };
  const colors = new CapsuleColors(null, 'lab', forbidden);
  colors.register(['a']); colors.set('a', 'rose');
  expect(colors.choice('a')).toBe('automatic'); expect(colors.persistent).toBe(true);
});

it('rejects unknown versions, corrupt settings, unsafe slots and unknown colors', () => {
  const store = storage(), key = capsuleColorsKey(viewer, 'lab');
  for (const value of ['{', 'null', '[]', '{"version":2,"overrides":[["a","rose"]]}']) {
    store.values.set(key, value);
    const colors = new CapsuleColors(viewer, 'lab', store); colors.register(['a']);
    expect(colors.choice('a')).toBe('automatic'); expect(colors.get('a')).toBeDefined();
  }
  store.values.set(key, JSON.stringify({ version: 1, assignments: [null, ['a', -1], ['b', 100], ['c', '1'], ['ok', 2]], overrides: [false, ['a', '#fff'], ['b', 'rose']] }));
  const colors = new CapsuleColors(viewer, 'lab', store); colors.register(['a']);
  expect(colors.choice('a')).toBe('automatic'); expect(colors.choice('b')).toBe('rose'); expect(colors.get('ok').name).toBe('green');
});

it('keeps color controls usable when private storage is blocked or full', () => {
  const forbidden = { getItem: () => { throw new Error('Private storage'); }, setItem: () => { throw new Error('Full storage'); } };
  const colors = new CapsuleColors(viewer, 'lab', forbidden);
  colors.set('a', 'violet'); expect(colors.choice('a')).toBe('violet'); expect(colors.persistent).toBe(false);
  colors.set('a', 'automatic'); expect(colors.choice('a')).toBe('automatic');
});

it('handles a catalog of thousands with one scoped preference record and no metadata', () => {
  const store = storage(), colors = new CapsuleColors(viewer, 'lab', store);
  colors.register(Array.from({ length: 2400 }, (_, i) => `invented-${i}`));
  colors.set('invented-2399', 'teal');
  expect(store.values.size).toBe(1);
  const saved = JSON.parse([...store.values.values()][0]);
  expect(saved.assignments).toHaveLength(2400); expect(saved.overrides).toEqual([['invented-2399', 'teal']]);
  expect(Object.keys(saved)).toEqual(['version', 'assignments', 'overrides']);
});
