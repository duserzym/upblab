export const panes = ['spots', 'plots', 'details', 'images'] as const;
export type Pane = typeof panes[number];
export type Axis = 'x' | 'y';
export type Edge = 'left' | 'right' | 'top' | 'bottom';
export type Layout<P extends string = Pane> = P | Split<P>;
type Split<P extends string = Pane> = { axis: Axis; ratio: number; first: Layout<P>; second: Layout<P> };
export type Path = ('first' | 'second')[];
export type Rect = { x: number; y: number; width: number; height: number };
type Divider = { path: Path; rect: Rect; area: Rect; axis: Axis; position: number; minRatio: number; maxRatio: number };
export const gap = 8;

export function defaultLayout(images: boolean, _dataWidth = 42, width = 1280): Layout {
  // Defaults follow the workspace, but metadata never grows into a wide
  // monitor's plot area. Explicitly saved/custom split ratios stay untouched.
  const available = Math.max(1, (width || 1280) - gap);
  const left = Math.min(240, Math.max(180, available * .14));
  const rightAvailable = Math.max(1, available - left - gap);
  const right = Math.min(240, Math.max(180, rightAvailable * .14));
  const rail: Layout = {axis:'y',ratio:.58,first:'spots',second:'details'};
  return {axis:'x',ratio:Math.min(.98,left/available),first:rail,second:images
    ? {axis:'x',ratio:Math.max(.02,1-right/rightAvailable),first:'plots',second:'images'} : 'plots'};
}

export const presets = ['Balanced', 'Plots focus', 'Image focus'] as const;
export type Preset = typeof presets[number];

export function presetLayout(name: Preset, images: boolean, width = 1280): Layout {
  if (name === 'Balanced' || name === 'Image focus' && !images) return defaultLayout(images, 42, width);
  if (images) return {axis:'x',ratio:.16,first:{axis:'y',ratio:.58,first:'spots',second:'details'},second:{axis:'x',ratio:name==='Image focus'?.42:.88,first:'plots',second:'images'}};
  return { axis: 'x', ratio: 0.18,
    first: { axis: 'y', ratio: 0.62, first: 'spots', second: 'details' }, second: 'plots' };
}

export function equalLayout(a: Layout, b: Layout): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return a.axis === b.axis && a.ratio === b.ratio && equalLayout(a.first, b.first) && equalLayout(a.second, b.second);
}

// Ratios reset only when the entire topology still corresponds to the default.
export function defaultRatio(layout: Layout, path: Path, images: boolean, dataWidth = 42, width = 1280): number {
  const baseline = defaultLayout(images, dataWidth, width);
  function shape(node: Layout): string {
    return typeof node === 'string' ? node : `${node.axis}(${shape(node.first)},${shape(node.second)})`;
  }
  if (shape(layout) !== shape(baseline)) return 0.5;
  let node = baseline;
  for (const side of path) {
    if (typeof node === 'string') return 0.5;
    node = node[side];
  }
  return typeof node === 'string' ? 0.5 : node.ratio;
}

export function readLayout(raw: string, images: boolean, dataWidth: number, width = 1280): Layout {
  const seen = new Set<Pane>();
  function valid(value: unknown): value is Layout {
    if (typeof value === 'string') {
      const pane = value as Pane;
      if (!panes.includes(pane) || seen.has(pane) || (!images && pane === 'images')) return false;
      seen.add(pane);
      return true;
    }
    if (value === null || typeof value !== 'object') return false;
    const node = value as Partial<Split>;
    return (node.axis === 'x' || node.axis === 'y') && typeof node.ratio === 'number' &&
      node.ratio > 0 && node.ratio < 1 && valid(node.first) && valid(node.second);
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const value: unknown = parsed && typeof parsed === 'object' && 'tree' in parsed ? (parsed as {tree:unknown}).tree : parsed;
    if (valid(value) && seen.size === (images ? 4 : 3)) {
      // Review-only v2: repair legacy layouts whose plot was squeezed. Keep
      // useful custom layouts and every TIMS workspace untouched.
      const version = parsed && typeof parsed === 'object' && 'version' in parsed ? (parsed as {version:number}).version : 1;
      const plot = geometry(value,1512,800).tiles.plots;
      if (version < 2 && plot && plot.width * plot.height < 1512 * 800 * .55) return defaultLayout(images, dataWidth, width);
      return value;
    }
  } catch { /* Use the default if settings were edited or corrupted. */ }
  return defaultLayout(images, dataWidth, width);
}

/** Hide leaves without changing the saved tree or its ratios. */
export function visibleTree<P extends string>(tree: Layout<P>, hidden: readonly string[]): Layout<P> | null {
  if (typeof tree === 'string') return hidden.includes(tree) ? null : tree;
  const first = visibleTree(tree.first, hidden), second = visibleTree(tree.second, hidden);
  return first && second ? {...tree, first, second} : first ?? second;
}

/** A divider in the pruned tree still belongs to the original saved split.
 * Skip invisible branches while translating its path, retaining hidden sizes. */
export function resizeVisible<P extends string>(tree: Layout<P>, hidden: readonly string[], path: Path, ratio: number): Layout<P> {
  function visit(node: Layout<P>, remaining: Path): Layout<P> {
    if (typeof node === 'string') return node;
    const first = visibleTree(node.first, hidden), second = visibleTree(node.second, hidden);
    if (!first) return {...node, second: visit(node.second, remaining)};
    if (!second) return {...node, first: visit(node.first, remaining)};
    const [side, ...rest] = remaining;
    return side ? {...node, [side]: visit(node[side], rest)} : {...node, ratio: Math.max(.02, Math.min(.98, ratio))};
  }
  return visit(tree, path);
}

/** Only known optional panes may be hidden, even in hand-edited settings. */
export function readHidden(raw: string | undefined): Pane[] {
  try {
    const value = JSON.parse(raw ?? '{}');
    return Array.isArray(value.hidden) ? [...new Set<Pane>(value.hidden.filter((id: Pane) => panes.includes(id) && id !== 'plots'))] : [];
  } catch { return []; }
}

function remove<P extends string>(layout: Layout<P>, pane: P): Layout<P> | null {
  if (typeof layout === 'string') return layout === pane ? null : layout;
  const first = remove(layout.first, pane);
  const second = remove(layout.second, pane);
  return first && second ? { ...layout, first, second } : first ?? second;
}

export function dock<P extends string>(layout: Layout<P>, pane: P, target: P, edge: Edge): Layout<P> {
  if (pane === target) return layout;
  const remainder = remove(layout, pane);
  if (!remainder) return layout;
  const axis = edge === 'left' || edge === 'right' ? 'x' : 'y';
  const before = edge === 'left' || edge === 'top';
  function insert(node: Layout<P>): Layout<P> {
    if (typeof node !== 'string') return { ...node, first: insert(node.first), second: insert(node.second) };
    if (node !== target) return node;
    return { axis, ratio: 0.5, first: before ? pane : target, second: before ? target : pane };
  }
  return insert(remainder);
}

export function resize<P extends string>(layout: Layout<P>, path: Path, ratio: number, bounds?: { width: number; height: number }, options?: GeometryOptions<P>): Layout<P> {
  if (bounds) {
    const divider = geometry(layout, bounds.width, bounds.height, options).dividers.find(d => d.path.join('.') === path.join('.'));
    if (divider) ratio = Math.max(divider.minRatio, Math.min(divider.maxRatio, ratio));
  }
  if (typeof layout === 'string') return layout;
  const [head, ...rest] = path;
  if (!head) return { ...layout, ratio: Math.max(0.02, Math.min(0.98, ratio)) };
  return { ...layout, [head]: resize(layout[head], rest, ratio) };
}

export const minimum = {
  spots: { x: 180, y: 108, collapseWidth: 190 }, plots: { x: 320, y: 390 },
  details: { x: 180, y: 92, collapseWidth: 190 }, images: { x: 180, y: 240, collapseWidth: 200 },
};
export const railSize = 28;

type PaneMinimum = { x: number; y: number; collapseWidth?: number };
export type GeometryOptions<P extends string> = { minimum: Record<P, PaneMinimum>; collapseOrder: P[]; collapsed?: P[] };
export function geometry<P extends string = Pane>(layout: Layout<P>, width: number, height: number, options?: GeometryOptions<P>) {
  const tiles: Partial<Record<P, Rect>> = {};
  const dividers: Divider[] = [];
  const collapsed: P[] = [];
  const rails: Partial<Record<P, Axis>> = {};
  function hasImageDetailsStack(node: Layout<P>): boolean {
    return typeof node !== 'string' && (node.axis === 'y' && node.first === 'images' && node.second === 'details'
      || hasImageDetailsStack(node.first) || hasImageDetailsStack(node.second));
  }
  // The under-image reading order needs room for identity, date and actions.
  // At the shortest window it yields to a useful summary rail instead.
  const detailsHeight = !options && hasImageDetailsStack(layout) ? 260 : minimum.details.y;
  const sizes = options?.minimum ?? minimum as Record<string, PaneMinimum>;
  for (const pane of options?.collapsed ?? []) { rails[pane] = 'x'; collapsed.push(pane); }
  function minSize(node: Layout<P>, axis: Axis, forCollapse = false): number {
    if (typeof node === 'string') return rails[node] ? railSize : !options && node === 'details' && axis === 'y' ? detailsHeight :
      forCollapse && axis === 'x' ? sizes[node].collapseWidth ?? sizes[node].x : sizes[node][axis];
    const a = minSize(node.first, axis, forCollapse), b = minSize(node.second, axis, forCollapse);
    return node.axis === axis ? a + gap + b : Math.max(a, b);
  }
  function includes(node: Layout<P>, pane: P): boolean {
    return typeof node === 'string' ? node === pane : includes(node.first, pane) || includes(node.second, pane);
  }
  // Metadata and Spots yield first. In a tall stack even the two primary
  // tiles can exceed the available height; SEM yields before the plots then.
  // A visible tile never shrinks below its minimum while a rail can free room.
  // Keep the narrow-window collapse thresholds even when compact content can
  // fit smaller physical widths in a plot-first default or a custom split.
  for (const pane of options?.collapseOrder ?? ['details', 'spots', 'images', 'plots'] as P[]) {
    const shortX = minSize(layout, 'x', true) > width, shortY = minSize(layout, 'y') > height;
    if (!shortX && !shortY) break;
    if (!includes(layout, pane) || rails[pane]) continue;
    rails[pane] = shortX ? 'x' : 'y';
    collapsed.push(pane);
  }
  // A subtree made entirely of rails needs only its rail thickness.
  function railExtent(node: Layout<P>, axis: Axis): number {
    if (typeof node === 'string') return rails[node] === axis ? railSize : Infinity;
    const a = railExtent(node.first, axis), b = railExtent(node.second, axis);
    return node.axis === axis ? a + gap + b : Math.max(a, b);
  }
  function visit(node: Layout<P>, area: Rect, path: Path) {
    if (typeof node === 'string') {
      tiles[node] = rails[node] ? { ...area, [rails[node] === 'x' ? 'width' : 'height']: Math.min(railSize, area[rails[node] === 'x' ? 'width' : 'height']) } : area;
      return;
    }
    const dim = node.axis === 'x' ? 'width' : 'height', coord = node.axis;
    const total = Math.max(0, area[dim] - gap);
    const a = minSize(node.first, coord), b = minSize(node.second, coord);
    // Scaling is only needed below the physical minimum of the header rails
    // (including the transient zero-size measurement while the dock is hidden).
    const scale = Math.min(1, total / (a + b));
    const lo = a * scale, hi = total - b * scale;
    const wanted = Number.isFinite(railExtent(node.first, coord)) ? lo :
      Number.isFinite(railExtent(node.second, coord)) ? hi : total * node.ratio;
    const position = Math.min(hi, Math.max(lo, Math.round(wanted)));
    const offset = area[coord] + position;
    dividers.push({ path, axis: coord, area, position, minRatio: total ? lo / total : 0.5, maxRatio: total ? hi / total : 0.5,
      rect: { ...area, [coord]: offset, [dim]: gap } });
    visit(node.first, { ...area, [dim]: position }, [...path, 'first']);
    visit(node.second, { ...area, [coord]: offset + gap, [dim]: total - position }, [...path, 'second']);
  }
  visit(layout, { x: 0, y: 0, width: Math.max(0, width), height: Math.max(0, height) }, []);
  return { tiles, dividers, collapsed, rails };
}

export function edgeAt(rect: Rect, x: number, y: number): Edge {
  const dx = (x - rect.x) / rect.width - 0.5;
  const dy = (y - rect.y) / rect.height - 0.5;
  return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'top' : 'bottom');
}
