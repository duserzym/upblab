import { concordia, EARTH_AGE, formatAgeLabel, type ConcordiaMode, type Point } from './concordia';

/** CSS pixel rectangles, including a small safety margin around the actual ink. */
export interface LabelBox { left: number; top: number; right: number; bottom: number }
export interface AgeLabel { age: number; label: string; point: Point; box: LabelBox; side: 'outer' | 'inner' }
export interface GuideLayout {
  area: LabelBox;
  measure: (text: string) => number;
  height: number;
  /** Legends and other reference labels in the same coordinate system. */
  avoid?: LabelBox[];
  density?: (box: LabelBox) => number;
}
export const boxesOverlap = (a: LabelBox, b: LabelBox): boolean =>
  a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;

/** Inclusive slab clipping: touching the curve counts as an intersection too. */
export function segmentIntersectsBox(a: Point, b: Point, box: LabelBox): boolean {
  let lo = 0, hi = 1;
  for (const [start, end, min, max] of [[a[0], b[0], box.left, box.right], [a[1], b[1], box.top, box.bottom]]) {
    const d = end - start;
    if (!d) { if (start < min || start > max) return false; }
    else {
      const p = (min - start) / d, q = (max - start) / d;
      lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
      if (lo > hi) return false;
    }
  }
  return true;
}

/** Build once per projected curve. Queries inspect only nearby short segments. */
function curveIndex(curve: Point[], area: LabelBox) {
  const size = 32, cells = new Map<string, number[]>();
  const visit = (box: LabelBox, fn: (key: string) => void) => {
    const left = Math.max(area.left, box.left), right = Math.min(area.right, box.right);
    const top = Math.max(area.top, box.top), bottom = Math.min(area.bottom, box.bottom);
    if (left > right || top > bottom) return;
    for (let y = Math.floor(top / size); y <= Math.floor(bottom / size); y++)
      for (let x = Math.floor(left / size); x <= Math.floor(right / size); x++) fn(`${x},${y}`);
  };
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1], b = curve[i];
    visit({ left: Math.min(a[0], b[0]), right: Math.max(a[0], b[0]), top: Math.min(a[1], b[1]), bottom: Math.max(a[1], b[1]) }, key => {
      const bucket = cells.get(key); if (bucket) bucket.push(i); else cells.set(key, [i]);
    });
  }
  return (box: LabelBox) => {
    let hit = false;
    const seen = new Set<number>();
    visit(box, key => {
      if (hit) return;
      for (const i of cells.get(key) ?? []) if (!seen.has(i)) {
        seen.add(i);
        if (segmentIntersectsBox(curve[i - 1], curve[i], box)) { hit = true; break; }
      }
    });
    return hit;
  };
}

export interface ConcordiaLabelCurve { length: number; intersects: (box: LabelBox) => boolean }
/** Precompute when the curve projection changes; tick placement then uses only
 * local spatial queries and constant-time density lookups. */
export function prepareConcordiaLabelCurve(curve: Point[], area: LabelBox): ConcordiaLabelCurve {
  let length = 0;
  for (let i = 1; i < curve.length; i++) length += Math.hypot(curve[i][0]-curve[i-1][0], curve[i][1]-curve[i-1][1]);
  return {length, intersects:curveIndex(curve, area)};
}

/** Conservative point/ellipse occupancy, built in O(data + screen cells).
 * Rectangle differences and a summed-area table make each preference O(1),
 * including for an ellipse much larger than the viewport. No per-label data scan.
 */
export function labelDensity(area: LabelBox, data: LabelBox[]): (box: LabelBox) => number {
  const size = 8, cols = Math.max(1, Math.ceil((area.right - area.left) / size)), rows = Math.max(1, Math.ceil((area.bottom - area.top) / size));
  const stride = cols + 1, values = new Float64Array(stride * (rows + 1));
  const indices = (b: LabelBox) => [Math.max(0, Math.min(cols, Math.floor((b.left - area.left) / size))), Math.max(0, Math.min(rows, Math.floor((b.top - area.top) / size))),
    Math.max(0, Math.min(cols, Math.floor((b.right - area.left) / size) + 1)), Math.max(0, Math.min(rows, Math.floor((b.bottom - area.top) / size) + 1))];
  for (const b of data) {
    if (!boxesOverlap(area, b)) continue;
    const [x0, y0, x1, y1] = indices(b);
    values[y0 * stride + x0]++; values[y0 * stride + x1]--; values[y1 * stride + x0]--; values[y1 * stride + x1]++;
  }
  const sum = new Float64Array(values.length);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * stride + x;
    values[i] += (x ? values[i - 1] : 0) + (y ? values[i - stride] : 0) - (x && y ? values[i - stride - 1] : 0);
    const j = (y + 1) * stride + x + 1;
    sum[j] = values[i] + sum[j - 1] + sum[j - stride] - sum[j - stride - 1];
  }
  return box => {
    const [x0, y0, x1, y1] = indices(box);
    return sum[y1 * stride + x1] - sum[y1 * stride + x0] - sum[y0 * stride + x1] + sum[y0 * stride + x0];
  };
}

/** Presentation only. Ages are in years, positions and text metrics in CSS px.
 * Nice age steps follow projected arc length; local crowding drops individual
 * labels. A spatial index keeps curve/label checks local, independent of rows.
 * Deterministic ordering and an outer-side tie break avoid animation state.
 */
export function layoutConcordiaLabels({ ages, mode, geometry, toScreen, area, measure, height, avoid = [], density = () => 0, refinement = 0 }: GuideLayout & {
  refinement?: number;
  ages: Point; mode: ConcordiaMode; geometry: ConcordiaLabelCurve; toScreen: (p: Point) => Point;
}): AgeLabel[] {
  if (!(geometry.length > 0) || ages[0] >= ages[1] || area.right - area.left < 30 || area.bottom - area.top < height + 12) return [];
  const span = (ages[1] - ages[0]) / 1e6;
  // The sample label includes the precision a narrow zoom might require.
  const raw = span / Math.max(1, geometry.length / (measure(formatAgeLabel(ages[1], span / 10 * 1e6)) + 14)) / 2 ** refinement;
  const power = 10 ** Math.floor(Math.log10(raw));
  const stepMa = [1, 2, 5, 10].find(v => v * power >= raw)! * power, step = stepMa * 1e6;
  if (!(step > 0) || !Number.isFinite(step)) return [];
  const hitsCurve = geometry.intersects, labels: AgeLabel[] = [];
  const labelCells = new Map<string, LabelBox[]>(), cellSize = Math.max(32, measure(formatAgeLabel(ages[1], step)) + 12);
  const keys = (box: LabelBox) => {
    const result: string[] = [];
    for (let y = Math.floor(box.top / cellSize); y <= Math.floor(box.bottom / cellSize); y++)
      for (let x = Math.floor(box.left / cellSize); x <= Math.floor(box.right / cellSize); x++) result.push(`${x},${y}`);
    return result;
  };
  const fits = (box: LabelBox) => box.left >= area.left + 6 && box.right <= area.right - 6 && box.top >= area.top + 6 && box.bottom <= area.bottom - 6 &&
    !avoid.some(b => boxesOverlap(box, b)) && !hitsCurve(box) && !keys(box).some(k => labelCells.get(k)?.some(b => boxesOverlap(box, b)));
  const candidates: number[] = [];
  for (let n = Math.ceil(ages[0] / step); n * step <= ages[1] && candidates.length < 128; n++) if (n * step < EARTH_AGE) candidates.push(n * step);
  if (ages[1] >= EARTH_AGE) candidates.push(EARTH_AGE);
  const placements = candidates.flatMap(age => {
    if (age <= 0) return [];
    const point = toScreen(concordia(age, mode)), delta = Math.max(1, Math.min(1e5, (ages[1] - ages[0]) / 1000));
    const prev = toScreen(concordia(Math.max(1, age - delta), mode)), next = toScreen(concordia(age + delta, mode));
    const tx = next[0] - prev[0], ty = next[1] - prev[1], magnitude = Math.hypot(tx, ty);
    if (!magnitude) return [];
    const cross = tx * (next[1] + prev[1] - 2 * point[1]) - ty * (next[0] + prev[0] - 2 * point[0]);
    const sign = cross >= 0 ? 1 : -1, nx = sign * ty / magnitude, ny = -sign * tx / magnitude;
    const label = age === EARTH_AGE ? '4540 Ma' : formatAgeLabel(age, step), w = measure(label) + 4, h = height + 4;
    const distance = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + 7;
    const options = [1, -1].flatMap(side => [0,6,12].flatMap(offset => [0,-6,6].flatMap(tangent => {
      const cx = point[0] + side * nx * (distance+offset) + tx/magnitude*tangent, cy = point[1] + side * ny * (distance+offset) + ty/magnitude*tangent;
      const box = { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
      return fits(box) ? [{ box, side: side === 1 ? 'outer' as const : 'inner' as const, score: density(box),offset:offset+Math.abs(tangent) }] : [];
    })));
    return [{age,label,point,options}];
  });
  // Pick one clear side for the whole projected curve before placing labels.
  // Edge ages with no legal position do not force every other label to flip.
  const viable=placements.filter(p=>p.options.length&&p.age!==EARTH_AGE);
  const preferredSide=avoid.length||viable.every(p=>p.options.some(o=>o.side==='outer'&&o.score===0))?'outer':'inner';
  for (const {age,label,point,options} of placements) {
    options.sort((a,b)=>a.score-b.score || Number(a.side!==preferredSide)-Number(b.side!==preferredSide) || a.offset-b.offset);
    const chosen=options.find(option=>fits(option.box));
    if(!chosen)continue;
    labels.push({age,label,point,box:chosen.box,side:chosen.side});
    // Include inter-label breathing room in the occupancy index.
    const box = { left: chosen.box.left - 3, right: chosen.box.right + 3, top: chosen.box.top - 3, bottom: chosen.box.bottom + 3 };
    for (const key of keys(box)) { const bucket = labelCells.get(key); if (bucket) bucket.push(box); else labelCells.set(key, [box]); }
  }
  if(labels.length<3&&refinement<2){
    const finer=layoutConcordiaLabels({ages,mode,geometry,toScreen,area,measure,height,avoid,density,refinement:refinement+1});
    if(finer.length>labels.length)return finer;
  }
  return labels;
}
