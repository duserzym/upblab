import { seriesColors } from './chart-colors';
import { grainLegend, grainStyle } from './grain-colour';
import { accepted, filteredRows, levelRows, type Dataset } from './compilation';
import type { Mark } from '../components/review/plot-data';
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
/** Count linked spots hidden by source filters separately from missing levels
 * and dataset visibility. The caller supplies the focused, visible datasets. */
export function hiddenLinkedLaserCount(datasets:readonly Dataset[]):number {
  const all=new Set<string>(),kept=new Set<string>();
  for(const d of datasets)if(!tims(d)){
    for(const row of d.rows)all.add(row.key);
    for(const row of filteredRows(d))kept.add(row.key);
  }
  return [...all].filter(key=>!kept.has(key)).length;
}
/** Override only the presentation copy: saved references and exports retain filters. */
export function compileViewRows(dataset: Dataset, level: string, focused: boolean): ReviewSpot[] {
  if (!focused || tims(dataset)) return levelRows(dataset, level);
  return levelRows({...dataset, ref: {...dataset.ref, filters: {...dataset.ref.filters,
    accepted_only: false, show_rejected_grey: true, disc_max_pct: null}}}, level);
}
/** Reasons use the same source-filter decisions as the ordinary compilation. */
export function linkedLaserFilterNotes(datasets: readonly Dataset[]): ReadonlyMap<string,string> {
  const notes = new Map<string,string>(), kept = new Set<string>();
  for (const dataset of datasets) if (!tims(dataset)) {
    for (const row of filteredRows(dataset)) kept.add(row.key);
    for (const row of dataset.rows) {
      const f = dataset.ref.filters, decision = accepted(row), reasons: string[] = [];
      if (f.accepted_only && decision !== true || decision === false && !f.show_rejected_grey) reasons.push('not accepted');
      const disc = row.values['disc%'];
      if (f.disc_max_pct !== null) {
        if (typeof disc !== 'number') reasons.push('discordance not recorded');
        else if (Math.abs(disc) > f.disc_max_pct) reasons.push(`|disc| > ${f.disc_max_pct} %`);
      }
      if (reasons.length) notes.set(row.key, `Hidden by dataset filter: ${reasons.join('; ')}`);
    }
  }
  for (const key of kept) notes.delete(key);
  return notes;
}
export function markLinkedLaserFilters(marks: Mark[], notes: ReadonlyMap<string,string>): Mark[] {
  return marks.map(mark => {
    const filterNote = notes.get(mark.spot.key);
    return filterNote ? {...mark, filterNote, dash: [4, 3], ellipseFillOpacity: .025, markerFillOpacity: .2} : mark;
  });
}
/** Compile's focused view assigns the palette to visible grains only. Other
 * viewers retain their existing ID styles; the legend and every panel share this map. */
export function visibleGrainStyles(rows: readonly ReviewSpot[]) {
  return new Map(grainLegend(rows).filter(entry => entry.id !== null).map((entry, index) =>
    [entry.id!, {...grainStyle(entry.id), ink: seriesColors[index % seriesColors.length], dash: [] as number[]}] as const));
}
/** Names are presentation metadata, never changes to stored values or references. */
export function labelCompileRows(rows: readonly ReviewSpot[], samples: Readonly<Record<string,string>>, mounts: Readonly<Record<string,string>>, sample?: string): ReviewSpot[] {
  return rows.map(row => ({...row,
    sampleName: !row.isReference && (sample && samples[sample] || samples[row.sampleName]) || row.sampleName,
    mountLabel: row.mountLabel || row.mountId && mounts[row.mountId] || null,
  }));
}
