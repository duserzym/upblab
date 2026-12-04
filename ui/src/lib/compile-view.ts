import { seriesColors } from './chart-colors';
import { grainLegend, grainStyle } from './grain-colour';
import type { Dataset } from './compilation';
import type { ReviewSpot } from './review-data';

export function readTimsGrains(value?: string): boolean {
  try { const setting = JSON.parse(value ?? 'null'); return setting?.version === 1 && setting.on === true; }
  catch { return false; }
}
export const writeTimsGrains = (on: boolean) => JSON.stringify({version: 1, on});
const tims = (dataset: Dataset) => dataset.ref.kind.startsWith('tims');
/** Eligibility uses included revision rows, independently of dataset visibility,
 * acceptance, and whether the revision contains a plottable numeric date. */
export function timsDatedView(included: readonly Dataset[], visible: readonly Dataset[], on: boolean): Dataset[] {
  if (!on) return [...visible];
  const grains = new Set(included.filter(d => d.ref.kind === 'tims_date_revision' || d.hasDateRevision === true)
    .flatMap(d => d.rows.flatMap(row => row.grainId ? [row.grainId] : [])));
  return visible.map(d => ({...d, rows: d.rows.filter(row => !!row.grainId && grains.has(row.grainId) &&
    (!tims(d) || d.ref.kind === 'tims_date_revision' || d.hasDateRevision === true))})).filter(d => d.rows.length > 0);
}
export function timsViewCounts(datasets: readonly Dataset[]) {
  const grains = new Set<string>(), laser = new Set<string>(), fractions = new Set<string>();
  for (const d of datasets) for (const row of d.rows) {
    if (row.grainId) grains.add(row.grainId);
    if (tims(d)) fractions.add(d.fractionId ?? row.acquisitionId ?? row.key);
    else laser.add(row.key);
  }
  return {grains: grains.size, laser: laser.size, fractions: fractions.size};
}
/** Compile's focused view assigns the palette to visible grains only. Other
 * viewers retain their existing ID styles; the legend and every panel share this map. */
export function visibleGrainStyles(rows: readonly ReviewSpot[]) {
  return new Map(grainLegend(rows).filter(entry => entry.id !== null).map((entry, index) =>
    [entry.id!, {...grainStyle(entry.id), ink: seriesColors[index % seriesColors.length]}] as const));
}
/** Names are presentation metadata, never changes to stored values or references. */
export function labelCompileRows(rows: readonly ReviewSpot[], samples: Readonly<Record<string,string>>, mounts: Readonly<Record<string,string>>, sample?: string): ReviewSpot[] {
  return rows.map(row => ({...row,
    sampleName: !row.isReference && (sample && samples[sample] || samples[row.sampleName]) || row.sampleName,
    mountLabel: row.mountLabel || row.mountId && mounts[row.mountId] || null,
  }));
}
