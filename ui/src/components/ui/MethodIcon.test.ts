import { expect, it } from 'vitest';
import { render } from 'svelte/server';
import MethodIcon from './MethodIcon.svelte';

const kinds = ['la', 'tims', 'images', 'log', 'compile', 'run'] as const;
for (const kind of kinds) for (const size of [16, 18, 24, 40] as const) {
  it(`renders ${kind} at ${size} px`, () => {
    const html = render(MethodIcon, { props: { kind, size } }).body;
    expect(html).toContain(`data-method-icon="${kind}"`);
    expect(html).toContain(`--icon-size:${size}px`);
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toMatch(/<(path|rect)/);
    expect(html).toContain(`data-drawing="${size <= 18 ? 'small' : 'regular'}"`);
    for (const suffix of ['', '-fill', '-soft', '-top']) expect(html).toContain(`var(--method-${kind}${suffix})`);
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|var\([^)]*,/i);
    expect(html).toMatch(/<span[^>]*aria-hidden="true"/);
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain('aria-label=');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
  });
}

for (const size of [16, 18, 24, 40] as const) {
  it(`keeps set C's crater, angled laser and aerosol plume at ${size} px`, () => {
    const html = render(MethodIcon, { props: { kind: 'la', size } }).body;
    expect(html).toContain('M2.5 15h6.25c.45 2.4 1.55 3.6 3.25 3.6s2.8-1.2 3.25-3.6h6.25');
    expect(html).toContain('M3.5 3h5M6 3l5.75 12.2');
    expect(html).toContain('M13.5 12.5c1.5-2.8 3.2-5 6.25-7.5M16.5 4.75h3.5v3.5');
    expect(html.match(/<circle/g)).toHaveLength(2);
    expect(html).toContain('cx="15" cy="8.5" r="1.05"');
    expect(html).toContain('cx="18.25" cy="11.25" r="1.05"');
    expect(html).toContain('fill-opacity="0.26"');
  });
  it(`keeps set C's filament, load and extracted ion beam at ${size} px`, () => {
    const html = render(MethodIcon, { props: { kind: 'tims', size } }).body;
    expect(html).toContain('M12 13V3M9.5 5.5 12 3l2.5 2.5');
    expect(html).toContain('M3 8.25h5.5M15.5 8.25H21');
    expect(html).toContain('M5 13.5v7.25M19 13.5v7.25M3.5 20.75h17');
    expect(html).toContain('M5 14.75Q12 19.25 19 14.75');
    expect(html.match(/<circle/g)).toHaveLength(1);
    expect(html).toContain('cx="12" cy="15.25" r="2.1"');
  });
  it(`keeps set C's zoned zircon, viewfinder and micron scale bar at ${size} px`, () => {
    const html = render(MethodIcon, { props: { kind: 'images', size } }).body;
    expect(html).toContain('M12 2.75 17.25 7v7.5L12 18.75 6.75 14.5V7Z');
    expect(html).toContain('M12 6.25 14.6 8.4v4.7L12 15.25 9.4 13.1V8.4Z');
    expect(html).toContain('M3 6.25V3h3.25M17.75 3H21v3.25M3 17.75V21h3.25M15 21h6M15 19.25V21M21 19.25V21');
    expect(html.match(/<path/g)).toHaveLength(3);
    expect(html).toContain('cx="12" cy="10.75" r="1.25"');
  });
  for (const kind of ['la', 'tims', 'images'] as const) {
    it(`paints ${kind} at ${size} px with the method token and no inline IDs`, () => {
      const html = render(MethodIcon, { props: { kind, size } }).body;
      expect(html).toContain('fill="var(--mi)"');
      expect(html).toContain('stroke="var(--mi)"');
      expect(html).not.toMatch(/<defs|\bid=|url\(/);
    });
  }
}
it('keeps the separate 16 px log drawing', () => {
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
