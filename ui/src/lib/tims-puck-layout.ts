import { puckSlotCoordinates } from './tims-geometry';

export interface Box { x: number; y: number; width: number; height: number }
export interface PuckLayout {
  width: number; height: number; wellSize: number; ringRadius: number;
  disc: Box; caption: Box; slots: { well: Box; label: Box }[];
}
// Display-only label slots reserve three 17 px lines at the shared 13 px
// label scale. Readiness uses compact G✓ S✓ marks; full states stay in titles.
export const puckLabel = { width: 44, height: 51, nameFont: 13, markFont: 13, looseFont: 13 } as const;
export const puckWellLimits = { min: 28, max: 60 } as const;
const clearance = 2;

/** Display geometry only. All boxes use the puck footprint's top-left as origin. */
export function puckLayout(perPuck: number, wellSize: number, miniature = false, nameLines = 1): PuckLayout {
  // Full-size boards reserve two name lines; compact 26 px slots reserve
  // three for six-character names, retaining the shared 13 px label type.
  const labelWidth = miniature ? 26 : puckLabel.width;
  const labelHeight = (miniature ? 0 : 34) + nameLines * 17;
  const centreLabelWidth = labelWidth - 2, captionHeight = 18;
  const s = wellSize;
  const ring = perPuck <= 6;
  const radius = perPuck === 1 ? 0 : perPuck === 6
    ? Math.max(s * 1.6, s / 2 + centreLabelWidth + clearance / 2)
    : perPuck === 4 ? Math.max(s * 1.05, (labelWidth + clearance) / Math.sqrt(2))
    : Math.max(s * 1.05, (labelWidth + clearance) / (perPuck === 2 ? 2 : Math.sqrt(3)));
  const diameter = perPuck === 6 ? Math.max(s * 4.3, 2 * radius + s) : Math.max(s * 3.65, 2 * radius + s);
  let disc: Box = { x: -diameter / 2, y: -diameter / 2, width: diameter, height: diameter };
  const slots = Array.from({ length: perPuck }, (_, index) => {
    if (!ring) {
      const columns = Math.min(3, perPuck), cellWidth = Math.max(labelWidth, s) + 3, cellHeight = s + labelHeight + 4;
      const x = index % columns * cellWidth, y = Math.floor(index / columns) * cellHeight;
      return { well: { x: x + (cellWidth - s) / 2, y, width: s, height: s },
        label: { x: x + (cellWidth - labelWidth) / 2, y: y + s + clearance, width: labelWidth, height: labelHeight } };
    }
    const point = puckSlotCoordinates(index, perPuck);
    const x = (point.x - 50) / 33 * radius, y = (point.y - 50) / 33 * radius;
    const well = { x: x - s / 2, y: y - s / 2, width: s, height: s };
    let lx = x - labelWidth / 2;
    let ly = y < -0.01 ? well.y - clearance - labelHeight : y + s / 2 + clearance;
    if (perPuck === 5 && (index === 1 || index === 3)) {
      // Upper side labels clear the top label horizontally and all wells vertically.
      const innerEdge = Math.max(labelWidth / 2, s / 2) + (miniature ? 0 : clearance);
      lx = index === 1 ? Math.min(lx, -labelWidth - innerEdge) : Math.max(lx, innerEdge);
    }
    if (perPuck === 6 && (index === 1 || index === 4)) {
      // Side-by-side centre labels fit even the 160 px scrolling board track.
      // Full boards retain 42 px slots for readiness; miniatures hide readiness.
      lx = index === 1 ? -centreLabelWidth - clearance / 2 : clearance / 2;
      ly = -labelHeight / 2;
      return { well, label: { x: lx, y: ly, width: centreLabelWidth, height: labelHeight } };
    }
    return { well, label: { x: lx, y: ly, width: labelWidth, height: labelHeight } };
  });
  if (!ring) {
    disc = { x: 0, y: 0, width: Math.min(3, perPuck) * (Math.max(labelWidth, s) + 3),
      height: Math.ceil(perPuck / 3) * (s + labelHeight + 4) };
  }
  const boxes = [disc, ...slots.flatMap(slot => [slot.well, slot.label])];
  const left = Math.min(...boxes.map(b => b.x)), top = Math.min(...boxes.map(b => b.y));
  const right = Math.max(...boxes.map(b => b.x + b.width)), bottom = Math.max(...boxes.map(b => b.y + b.height));
  const width = Math.max(right - left, miniature ? 0 : 116);
  const dx = -left + (width - (right - left)) / 2, dy = -top;
  const translate = (box: Box): Box => ({ ...box, x: box.x + dx, y: box.y + dy });
  return { width, height: bottom - top + clearance + captionHeight, wellSize: s, ringRadius: radius,
    disc: translate(disc), slots: slots.map(slot => ({ well: translate(slot.well), label: translate(slot.label) })),
    caption: { x: 0, y: bottom - top + clearance, width, height: captionHeight } };
}

/** Largest fitting well, to 0.01 px. A too-small area keeps 28 px wells and scrolls. */
export function puckBoardLayout({ pucks, perPuck, width, height, columns = 2, nameLines = 1 }: {
  pucks: number; perPuck: number; width: number; height: number; columns?: number; nameLines?: number;
}) {
  const gap = 2;
  const minimum = puckLayout(perPuck, puckWellLimits.min, false, nameLines);
  const cols = Math.max(1, Math.min(2, columns, pucks || 1, 2 * minimum.width + gap <= width ? 2 : 1));
  const rows = Math.ceil(pucks / cols);
  const fits = (puck: PuckLayout) => cols * puck.width + (cols - 1) * gap <= width
    && rows * puck.height + Math.max(0, rows - 1) * gap <= height;
  let low: number = puckWellLimits.min, high: number = puckWellLimits.max;
  if (fits(puckLayout(perPuck, high, false, nameLines))) low = high;
  for (let i = 0; low < high && i < 16; i++) {
    const mid = (low + high) / 2;
    if (fits(puckLayout(perPuck, mid, false, nameLines))) low = mid; else high = mid;
  }
  const puck = puckLayout(perPuck, Math.floor(low * 100) / 100, false, nameLines);
  const contentWidth = cols * puck.width + (cols - 1) * gap;
  const contentHeight = rows * puck.height + Math.max(0, rows - 1) * gap;
  const offsets = Array.from({ length: pucks }, (_, index) => {
    const row = Math.floor(index / cols), inRow = Math.min(cols, pucks - row * cols);
    return { x: Math.max(0, (width - (inRow * puck.width + (inRow - 1) * gap)) / 2) + index % cols * (puck.width + gap),
      y: row * (puck.height + gap) };
  });
  return { puck, offsets, width: Math.max(width, contentWidth), height: Math.max(height, contentHeight), fits: fits(puck) };
}

/** Review thumbnail: the same discs, bores, wells and external labels, with
 * preparation marks omitted. Size follows the rail, rather than the window. */
export function miniaturePuckBoard({pucks,perPuck,width,height,nameLines=1}:{pucks:number;perPuck:number;width:number;height:number;nameLines?:number}) {
  const gap = 4;
  const minimum = puckLayout(perPuck, 14, true, nameLines);
  // The rail, rather than the window, decides whether the triangle fits.
  // Compact external name slots preserve the triangle in the default rail.
  // Only genuinely narrower rails fall back to a scrolling single column.
  const cols = pucks > 1 && 2 * minimum.width + gap <= width ? 2 : 1;
  const rows = Math.ceil(pucks / cols);
  const fits = (p: PuckLayout) => cols * p.width + (cols - 1) * gap <= width
    && rows * p.height + Math.max(0, rows - 1) * gap <= height;
  let lo = 14, hi = 22;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (fits(puckLayout(perPuck, mid, true, nameLines))) lo = mid; else hi = mid;
  }
  const puck = puckLayout(perPuck, lo, true, nameLines);
  const boardWidth = cols * puck.width + (cols - 1) * gap;
  const boardHeight = rows * puck.height + Math.max(0, rows - 1) * gap;
  const offsets = Array.from({length: pucks}, (_, i) => {
    const triangle = pucks === 3 && cols === 2;
    const row = triangle ? (i === 0 ? 0 : 1) : Math.floor(i / cols);
    const column = triangle ? Math.max(0, i - 1) : i % cols;
    const count = triangle ? (row === 0 ? 1 : 2) : Math.min(cols, pucks - row * cols);
    return {x: Math.max(0, (width - (count * puck.width + (count - 1) * gap)) / 2) + column * (puck.width + gap),
      y: Math.max(0, (height - boardHeight) / 2) + row * (puck.height + gap)};
  });
  return {puck, offsets, width: Math.max(width, boardWidth), height: Math.max(height, boardHeight), fits: fits(puck)};
}
