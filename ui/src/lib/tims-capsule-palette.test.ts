import { expect, it } from 'vitest';
import { CapsulePalette, capsulePalette, uniqueRecords } from './tims-capsule-palette';

const luminance = (hex: string) => {
  const rgb = hex.slice(1).match(/../g)!.map(c => parseInt(c, 16) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
};
const contrast = (a: string, b: string) => {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
};

it('keeps ten distinct catalog identities through paging, duplicate records, edits and reload order', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `invented-set-${i}`);
  const palette = new CapsulePalette();
  palette.register(ids.slice(0, 5));
  const first = ids.slice(0, 5).map(id => palette.style(id));
  palette.register(ids.slice(5));
  palette.register([...ids].reverse());
  expect(ids.slice(0, 5).map(id => palette.style(id))).toEqual(first);
  expect(new Set(ids.map(id => palette.get(id).name)).size).toBe(10);
  const copy = new CapsulePalette(); copy.register(ids.slice(0, 5).reverse()); copy.register(ids.slice(5));
  expect(ids.map(id => copy.style(id))).toEqual(ids.map(id => palette.style(id)));
  // Name and code are deliberately absent from palette identity.
  const renamed = { id: ids[0], name: 'Renamed', code: 'NEW' };
  palette.register([renamed.id]); expect(palette.style(renamed.id)).toBe(first[0]);
  palette.register(['eleventh']); expect(ids.map(id => palette.get(id))).toHaveLength(10);
  expect(palette.get('eleventh')).toBeDefined();
});

it.each(capsulePalette)('$name has ordered intensity, contrasting fills and readable code marks in both themes', ramp => {
  for (const [theme, empty, surface] of [['light', '#e6e9ef', '#ffffff'], ['dark', '#263043', '#121926']] as const) {
    const colors = ramp[theme], values = colors.map(luminance);
    for (let i = 0; i < colors.length; i++) {
      expect(contrast(colors[i], empty)).toBeGreaterThanOrEqual(3);
      expect(contrast(colors[i], surface)).toBeGreaterThanOrEqual(3);
      if (i) expect(theme === 'light' ? values[i - 1] - values[i] : values[i] - values[i - 1]).toBeGreaterThan(.03);
    }
    expect(contrast(colors[3], surface)).toBeGreaterThanOrEqual(4.5);
  }
});

it('merges overlapping catalog pages and repeated creation IDs by latest record, without duplicate keyed rows', () => {
  expect(uniqueRecords([{ id: 'a', name: 'Before' }, { id: 'b', name: 'Other' }, { id: 'a', name: 'After' }]))
    .toEqual([{ id: 'a', name: 'After' }, { id: 'b', name: 'Other' }]);
});
