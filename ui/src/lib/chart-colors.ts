/** Presentation colour tokens. Stable series assignments and stored styles
 * keep their original values; CSS tokens are resolved at the canvas boundary. */
export const seriesColors = ['#4477aa', '#cc6677', '#228833', '#aa4499', '#bb7700', '#009988', '#7777bb', '#aa6633', '#d55e00', '#999933', '#117733', '#5aa0c8'];
export const storedNeutralInk = '#000000';
export const referenceBand = 'var(--kind-secondary_standard)';
export function canvasColor(css: Pick<CSSStyleDeclaration, 'getPropertyValue'>, value: string): string {
  const token = /^var\((--[a-z0-9_-]+)\)$/.exec(value);
  return token ? css.getPropertyValue(token[1]).trim() : value;
}
