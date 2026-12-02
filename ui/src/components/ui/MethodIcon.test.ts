import { expect, it } from 'vitest';
import { render } from 'svelte/server';
import MethodIcon from './MethodIcon.svelte';

const kinds = ['la', 'tims', 'images', 'log', 'compile', 'run'] as const;
for (const kind of kinds) for (const size of [16, 24, 40] as const) {
  it(`renders ${kind} at ${size} px`, () => {
    const html = render(MethodIcon, { props: { kind, size } }).body;
    expect(html).toContain(`data-method-icon="${kind}"`);
    expect(html).toContain(`--icon-size:${size}px`);
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toMatch(/<(path|rect)/);
  });
}

it('uses the approved small zircon pits and keeps the beam on the last pit', () => {
  const small = render(MethodIcon, { props: { kind: 'la', size: 16 } }).body;
  const regular = render(MethodIcon, { props: { kind: 'la', size: 24 } }).body;
  expect(small).toContain('data-drawing="small"');
  expect(small.match(/<circle/g)).toHaveLength(2);
  expect(regular.match(/<circle/g)).toHaveLength(3);
  expect(small).toContain('cx="8"');
  for (const html of [small, regular]) {
    expect(html).toContain('M14 5.25h5L16.5 15.3Z');
    expect(html).toContain('cx="16.5" cy="16.75"');
  }
});
it('keeps the shallow TIMS ribbon and load, omitting small welds and glow', () => {
  const small = render(MethodIcon, { props: { kind: 'tims', size: 16 } }).body;
  const regular = render(MethodIcon, { props: { kind: 'tims', size: 40 } }).body;
  for (const html of [small, regular]) expect(html).toContain('m6 8.05 6 2 6-2v1.4l-6 2-6-2Z');
  expect(small.match(/<circle/g)).toHaveLength(1);
  expect(small).toContain('r="1.6"');
  expect(regular.match(/<circle/g)).toHaveLength(4);
});
it('uses the separate 16 px image and log drawings', () => {
  const images = render(MethodIcon, { props: { kind: 'images', size: 16 } }).body;
  expect(images).toContain('m12 6 5 3.5v6L12 19l-5-3.5v-6Z');
  expect(images.match(/<path/g)).toHaveLength(1);
  const log = render(MethodIcon, { props: { kind: 'log', size: 16 } }).body;
  expect(log).toContain('M15 3v5h4M8 12h8m-8 4h8');
  expect(log.match(/<path/g)).toHaveLength(2);
});
it('keeps the compilation deck and merge badge at 16 px without interior rules', () => {
  const small = render(MethodIcon, { props: { kind: 'compile', size: 16 } }).body;
  const regular = render(MethodIcon, { props: { kind: 'compile', size: 24 } }).body;
  expect(small).toContain('M3 13V4h12M5.5 15V6.5h12');
  expect(small).toContain('cx="18.5" cy="18.5" r="4.5"');
  expect(small).toContain('M16.5 18.5h4m-2-2v4');
  expect(small).not.toContain('M10.5 12h7m-7 3h4');
  expect(regular).toContain('M10.5 12h7m-7 3h4');
});
it('hides decorative icons from the accessibility tree', () => {
  const html = render(MethodIcon, { props: { kind: 'la' } }).body;
  expect(html).toMatch(/<span[^>]*aria-hidden="true"/);
  expect(html).not.toContain('role="img"');
  expect(html).not.toContain('aria-label=');
});
it('names standalone icons without exposing the SVG a second time', () => {
  const html = render(MethodIcon, { props: { kind: 'la', label: 'LA-ICP-MS' } }).body;
  expect(html).toMatch(/<span[^>]*role="img"[^>]*aria-label="LA-ICP-MS"/);
  expect(html).not.toMatch(/<span[^>]*aria-hidden/);
  expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
});

for (const kind of kinds) for (const size of [16, 18, 24, 40] as const) {
  it(`reuses ${kind} geometry and accessibility in the ${size} px line variant`, () => {
    const tile = render(MethodIcon, { props: { kind, size } }).body;
    const line = render(MethodIcon, { props: { kind, size, variant: 'line' } }).body;
    // Compare the artwork, excluding the compile badge's non-painting mask.
    const artwork = (html: string) => html.replace(/<defs>.*?<\/defs>/s, '').match(/<(?:path|rect|circle)[^>]*>/g);
    expect(artwork(line)).toEqual(artwork(tile));
    expect(tile).toContain('data-variant="tile"');
    expect(line).toContain('data-variant="line"');
    expect(line).toMatch(/class="[^"]*\bline\b/);
    expect(line).toContain(`--icon-size:${size}px`);
    expect(line).toContain(`data-drawing="${size <= 18 ? 'small' : 'regular'}"`);
    expect(line).toMatch(/<span[^>]*aria-hidden="true"/);
    const named = render(MethodIcon, { props: { kind, size, variant: 'line', label: kind } }).body;
    expect(named).toMatch(new RegExp(`<span[^>]*role="img"[^>]*aria-label="${kind}"`));
  });
}
it('masks deck contours behind the unfilled line merge badge only', () => {
  const tile = render(MethodIcon, { props: { kind: 'compile' } }).body;
  const line = render(MethodIcon, { props: { kind: 'compile', variant: 'line' } }).body;
  expect(tile).not.toContain('<mask');
  const id = line.match(/<mask id="([^"]+)"/)?.[1];
  expect(id).toBeTruthy();
  expect(line).toContain(`mask="url(#${id})"`);
  expect(line).toMatch(/<mask[^>]*>.*cx="18.5" cy="18.5" r="4.5".*<\/mask>/s);
});
