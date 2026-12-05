import { describe, expect, it } from 'vitest';
import { clampCapsuleSplit, parseCapsulePrefs } from './capsule-layout';

const defaults = { version: 1, split: null, density: 'compact', collapsed: [] };
describe('capsule layout preferences', () => {
  it.each([undefined, '', '{', 'null', '[]', 'true', '2', '{}',
    '{"version":0,"split":0.7,"density":"comfortable","collapsed":["a"]}',
    '{"version":2,"split":0.7,"density":"comfortable"}',
    '{"version":"1","split":0.7}'])('defaults for missing, corrupt or incompatible JSON: %s', raw => {
    expect(parseCapsulePrefs(raw)).toEqual(defaults);
  });
  it('restores supported settings and filters, deduplicates and bounds collapsed ids', () => {
    expect(parseCapsulePrefs(JSON.stringify({ version: 1, split: 0.6, density: 'comfortable',
      collapsed: ['a', 'b', 'a', '', ' ', null, 1, {}, 'x'.repeat(200)] })))
      .toEqual({ version: 1, split: 0.6, density: 'comfortable', collapsed: ['a', 'b'] });
    expect(parseCapsulePrefs(JSON.stringify({ version: 1, collapsed: Array.from({ length: 600 }, (_, i) => `set-${i}`) })).collapsed)
      .toEqual(Array.from({ length: 500 }, (_, i) => `set-${i}`));
  });
  it.each(['"0.6"', 'null', '{}', '1e400'])('invalid split %s keeps automatic sizing and other defaults', split => {
    expect(parseCapsulePrefs(`{"version":1,"split":${split},"density":"dense","collapsed":"a"}`)).toEqual(defaults);
  });
  it('returns fresh defaults so local changes cannot leak between accounts', () => {
    parseCapsulePrefs(undefined).collapsed.push('a');
    expect(parseCapsulePrefs(undefined)).toEqual(defaults);
  });
  it.each([[-100, 0.15], [0.15, 0.15], [0.6, 0.6], [0.85, 0.85], [100, 0.85],
    [NaN, 0.45], [Infinity, 0.45], [-Infinity, 0.45]])('clamps split %s to %s', (input, expected) => {
    expect(clampCapsuleSplit(input)).toBe(expected);
    if (Number.isFinite(input)) expect(parseCapsulePrefs(JSON.stringify({ version: 1, split: input })).split).toBe(expected);
  });
});
