import type { MountOut, MountRow, SessionRow } from './overview.svelte';
import type { AtlasFilter } from './home-sections';

/** Large inventories are explicitly expandable; ordinary inventories are complete. */
export function capInventory<T>(items: T[]): T[] {
  return items.slice(0, 500);
}

export type Sort = 'newest' | 'oldest' | 'az' | 'za';
export const day = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

function select<T>(rows: T[], query: string, sort: Sort, name: (r: T) => string, fields: (r: T) => string, date: (r: T) => string | null): T[] {
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return rows.filter(r => words.every(word => fields(r).toLocaleLowerCase().includes(word))).sort((a, b) => {
    if (sort === 'az' || sort === 'za') return name(a).localeCompare(name(b), undefined, { numeric: true }) * (sort === 'az' ? 1 : -1);
    // Undated items stay last for both directions. Names break ties consistently.
    const ad = Date.parse(date(a) ?? ''), bd = Date.parse(date(b) ?? '');
    if (!Number.isFinite(ad) || !Number.isFinite(bd)) return Number.isFinite(ad) ? -1 : Number.isFinite(bd) ? 1 : name(a).localeCompare(name(b));
    return (ad - bd) * (sort === 'oldest' ? 1 : -1) || name(a).localeCompare(name(b));
  });
}

export function sessionsShown(rows: SessionRow[], query: string, sort: Sort): SessionRow[] {
  return select(rows, query, sort, r => r.session.session_key,
    r => [r.session.session_key, r.session.material, r.session.analyst, r.session.instrument?.name].join(' '), r => r.session.started_at);
}

/** Unknown/pending summaries are not evidence that a reduction is needed. */
export function notReduced(row: SessionRow): boolean {
  return !row.detailsPending && row.runs !== null && row.preferred?.status !== 'completed';
}

export function mineralKey(material: string) {
  return material.trim().toLowerCase() || 'unspecified';
}

export function sessionsByMineral(rows: SessionRow[]) {
  const groups = new Map<string, SessionRow[]>();
  for (const row of rows) {
    const mineral = mineralKey(row.session.material);
    const group = groups.get(mineral);
    if (group) group.push(row);
    else groups.set(mineral, [row]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

/** Mounts have no creation date in the list API; UUIDv7 preserves creation order. */
export function newestMounts(rows: MountOut[]): MountOut[] {
  return rows.every(r => /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(r.id))
    ? [...rows].sort((a, b) => b.id.localeCompare(a.id)) : rows;
}

export function mountsShown(rows: MountRow[], query: string, sort: Sort, filter: AtlasFilter = 'all'): MountRow[] {
  const filtered = rows.filter(r => filter === 'all' || (filter === 'with'
    ? !!r.atlas && r.atlas !== 'error'
    : !r.detailsPending && r.atlas === null));
  return select(filtered, query, sort, r => r.mount.label,
    r => [r.mount.label, r.mount.mount_type, r.atlas && r.atlas !== 'error' ? r.atlas.name : ''].join(' '),
    r => r.atlas && r.atlas !== 'error' ? r.atlas.publishedAt : null);
}

/** Unknown and pending lookups must never be presented as an absent atlas. */
export function atlasStatus(row: MountRow): { text: string; label: string } {
  const atlas = row.atlas && row.atlas !== 'error' ? row.atlas : null;
  if (atlas) {
    const timestamp = Date.parse(atlas.publishedAt ?? '');
    const parts = Number.isFinite(timestamp) ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).formatToParts(timestamp) : [];
    const published = parts.length ? `${parts.find(p => p.type === 'day')?.value} ${parts.find(p => p.type === 'month')?.value}` : '';
    return {
      text: `Atlas${atlas.version != null ? ` v${atlas.version}` : ''}${published ? `, published ${published}` : ''}`,
      label: `Has a published atlas${atlas.version != null ? `, version ${atlas.version}` : ''}`,
    };
  }
  if (row.detailsPending) return { text: 'checking…', label: 'Checking for a published atlas' };
  if (row.atlas === 'error') return { text: 'atlas unknown', label: 'Published atlas status unknown' };
  return { text: 'No atlas', label: 'No published atlas' };
}

/** Shared by mount titles and pins, including the read-only oversight destination. */
export function mountHomeLink(row: MountRow, viewAs = false): string {
  return row.atlas && row.atlas !== 'error' && !viewAs
    ? `grainatlas://project/${row.atlas.projectId}` : `upbdb://mount/${row.mount.id}`;
}

export function runStatus(row: SessionRow): { tone: 'ok' | 'warning' | 'text-faint'; text: string } {
  if (row.detailsPending) return { tone: 'text-faint', text: row.runs === null ? 'loading reductions…' : `${row.runs} run${row.runs === 1 ? '' : 's'}. Loading reductions…` };
  if (row.runs === null) return { tone: 'text-faint', text: 'reductions unavailable' };
  if (!row.runs) return { tone: 'text-faint', text: 'not reduced' };
  if (row.latest && ['failed', 'running', 'pending', 'queued'].includes(row.latest.status))
    return { tone: 'warning', text: `Status: ${row.latest.status}. ${row.runs} run${row.runs === 1 ? '' : 's'}` };
  if (!row.preferred) return { tone: 'warning', text: `${row.runs} run${row.runs === 1 ? '' : 's'}, none preferred` };
  const r = row.preferred;
  return { tone: 'ok', text: `Preferred run. Pipeline: ${r.pipeline_name} ${r.pipeline_version}${r.completed_at ? `. Completed: ${day(r.completed_at)}` : `. Status: ${r.status}`}` };
}

/** Full-width composition of this session, independent of other sessions. */
export function kindSegments(count: number, counts?: Record<string, number> | null) {
  if (!Number.isFinite(count) || count <= 0) return [];
  const entries = Object.entries(counts ?? {}).filter(([kind, n]) => kind !== 'unclassified' && Number.isFinite(n) && n > 0);
  const classified = entries.reduce((sum, [, n]) => sum + n, 0);
  if (classified < count) entries.push(['unclassified', count - classified]);
  const total = Math.max(count, classified);
  if (!total) return [];
  const rank = (kind: string) => kind === 'primary_standard' ? 0 : kind === 'secondary_standard' ? 1 : kind === 'sample' ? 2 : kind === 'unclassified' ? 4 : 3;
  entries.sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  let x = 0;
  return entries.map(([kind, n]) => {
    const segment = { kind, count: n, x, width: 100 * n / total };
    x += segment.width;
    return segment;
  });
}
export const spotKinds = [
  ['primary_standard', 'Primary standard'], ['secondary_standard', 'Secondary standard'],
  ['sample', 'Sample'], ['blank', 'Blank'], ['tune', 'Tune'],
  ['unclassified', 'Unclassified'],
] as const;
export const kindLabel = (kind: string) => spotKinds.find(([key]) => key === kind)?.[1] ?? kind.replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
export const kindColor = (kind: string) =>
  spotKinds.some(([key]) => key === kind && key !== 'unclassified') ? `var(--kind-${kind})` : 'var(--text-faint)';

/** Only bundle-relative image files; never let a manifest redirect the access token. */
export function thumbnailPaths(body: unknown): string[] {
  if (!body || typeof body !== 'object') return [];
  // grainatlas writes `files` as a list of { path, sha256, size }; an object keyed by path is read too.
  const files = (body as { files?: unknown }).files;
  if (!files || typeof files !== 'object') return [];
  const listed = Array.isArray(files)
    ? files.map(f => (f && typeof f === 'object' ? (f as { path?: unknown }).path : null)).filter((p): p is string => typeof p === 'string')
    : Object.keys(files);
  const paths = listed.filter(p => !/[\\:?#]/.test(p) && !p.startsWith('/') &&
    !p.split('/').some(s => s === '..' || s === '.' || /%/i.test(s)) && /\.(webp|png|jpe?g)$/i.test(p));
  const overview = paths.find(p => /(?:^|\/)(?:thumbnail|overview)\.(webp|png|jpe?g)$/i.test(p));
  if (overview) return [overview];

  // GrainAtlas starts at z=0 (full size) and downsamples to one tile per area.
  const areas = new Map<string, { z: number; path: string }>();
  for (const path of paths) {
    const tile = path.match(/^pyramid\/([^/]+)\/(\d+)\/0_0\.(webp|png|jpe?g)$/i);
    if (!tile) continue;
    const [, area, level] = tile;
    const z = Number(level);
    if (z > (areas.get(area)?.z ?? -1)) areas.set(area, { z, path });
  }
  return [...areas.keys()].sort().map(area => areas.get(area)!.path);
}
export function atlasFileUrl(server: string, project: string, path: string, access: string): string {
  return `${server.replace(/\/+$/, '')}/atlas/projects/${encodeURIComponent(project)}/${path.split('/').map(encodeURIComponent).join('/')}?access=${encodeURIComponent(access)}`;
}
