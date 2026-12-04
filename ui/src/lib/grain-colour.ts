import { seriesColors } from './chart-colors';
import type { ReviewSpot } from './review-data';
import type { Mark } from '../components/review/plot-data';
import type { SourceOut } from './tims-api';
export const GRAIN_COLOUR = Symbol('grain-colour');
export type ColourMode = 'default' | 'grain';
export interface GrainColourContext { mode: () => ColourMode; styles?: () => ReadonlyMap<string, ReturnType<typeof grainStyle>>; fitKey?: () => unknown; fitKeys?: () => ReadonlySet<string> | undefined }
export function readColour(value?: string): ColourMode {
  try { const v = JSON.parse(value ?? 'null'); return v?.version === 1 && v.mode === 'grain' ? 'grain' : 'default'; } catch { return 'default'; }
}
export const writeColour = (mode: ColourMode) => JSON.stringify({ version: 1, mode: mode === 'grain' ? 'grain' : 'default' });
export interface GrainRef { id: string; label: string; mount_id: string; mount_label?: string | null }
export interface LooseRef { id: string; grain: GrainRef | null }
/** Use registered ids only. A multi-grain fraction has no single grain colour. */
export function sourceGrain(sources: readonly SourceOut[], spots: ReadonlyMap<string, ReviewSpot> = new Map(), loose: ReadonlyMap<string, LooseRef> = new Map()): GrainRef | null {
  const active = sources.filter(s => !s.retired_at);
  const refs = active.map(s => {
    if (s.loose_grain_id) return loose.get(s.loose_grain_id)?.grain ?? null;
    const spot = s.spot_id ? spots.get(s.spot_id) : undefined;
    const id = s.grain_id ?? spot?.grainId;
    return id ? { id, label: s.grain_label ?? spot?.grainLabel ?? id, mount_id: s.mount_id ?? spot?.mountId ?? '', mount_label: s.mount_label ?? (!s.mount_id || s.mount_id===spot?.mountId ? spot?.mountLabel : null) } : null;
  });
  if (!refs.length || refs.some(r => !r) || new Set(refs.map(r => r!.id)).size !== 1) return null;
  return refs[0];
}
/** Give trace navigation the same registered identities as grain colouring. */
export function linkedGrainSources(sources: readonly SourceOut[], spots: ReadonlyMap<string, ReviewSpot>, loose: ReadonlyMap<string, LooseRef>): SourceOut[] {
  return sources.map(source=>{
    const grain=sourceGrain([source],spots,loose);
    return grain?{...source,grain_id:grain.id,grain_label:grain.label,mount_id:grain.mount_id||source.mount_id,mount_label:grain.mount_label??source.mount_label}:source;
  });
}
export function linkGrain(row: ReviewSpot, ref: GrainRef | null): ReviewSpot {
  return { ...row, grainId: ref?.id ?? null, grainLabel: ref?.label ?? null, mountId: ref?.mount_id ?? null, mountLabel: ref?.mount_label ?? null };
}
/** ID-based assignments are independent of loaded subsets, arrival order and labels.
 * The legend is sorted by label; assigning sequential colours from that subset
 * would change a shared grain's style between Review and Compile. */
export function grainStyle(id: string | null): Pick<Mark, 'ink' | 'marker' | 'dash' | 'strokeWidth'> {
  if (!id) return { ink: '#888888', marker: 'circle', dash: [], strokeWidth: 1.5 };
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  const cycle = Math.floor(h / seriesColors.length);
  return { ink: seriesColors[h % seriesColors.length], marker: ['circle', 'square', 'diamond', 'triangle'][cycle % 4], dash: [[], [5, 3], [2, 2]][Math.floor(cycle / 4) % 3], strokeWidth: 1.8 };
}
export function grainMarks(marks: Mark[], styles?: ReadonlyMap<string, ReturnType<typeof grainStyle>>): Mark[] { return marks.map(m => ({ ...m, ...(m.spot.grainId && styles?.get(m.spot.grainId) || grainStyle(m.spot.grainId)), ...(m.marker==='cross'?{marker:m.marker,dash:m.dash}:{}), ...(m.filterNote?{dash:m.dash,ink:m.ink}:{}), ...(m.ink === '#888888' && m.spot.date?.passes === false ? {ink:m.ink} : {}) })); }
export function grainLegend(rows: readonly ReviewSpot[]) {
  const entries = new Map<string, { id: string | null; label: string; count: number }>();
  for (const row of rows) {
    const id = row.grainId, key = id ?? '';
    const label = id ? `${row.mountLabel || row.mountId || 'Mount not recorded'} / ${row.grainLabel ?? id}` : 'No grain link';
    const previous = entries.get(key);
    entries.set(key, { id, label: previous && !row.mountLabel ? previous.label : label, count: (previous?.count ?? 0) + 1 });
  }
  return [...entries.values()].sort((a,b) => a.id === null ? 1 : b.id === null ? -1 : a.label.localeCompare(b.label, 'en', { numeric: true }) || a.id.localeCompare(b.id));
}
export interface CompileRecall { version: 1; samples: string[]; included: string[]; selected: string | null }
export function readCompileRecall(value?: string): CompileRecall {
  const empty: CompileRecall = { version: 1, samples: [], included: [], selected: null };
  try { const v=JSON.parse(value??'null'); if(v?.version!==1 || !Array.isArray(v.samples) || !Array.isArray(v.included))return empty;
    const valid=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=300;
    return {version:1,samples:[...new Set(v.samples.filter(valid))].slice(0,50) as string[],included:[...new Set(v.included.filter(valid))].slice(0,5000) as string[],selected:valid(v.selected)?v.selected:null};
  } catch { return empty; }
}

/** Keep unresolved remembered references while only the first source pages are loaded. */
export function restoreCompileSelection(saved: CompileRecall, available: Iterable<string>) {
  const loaded=new Set(available);
  return {included:[...saved.included],selected:saved.selected,pending:saved.included.filter(id=>!loaded.has(id))};
}
