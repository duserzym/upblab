export type CalendarDensity = 'compact' | 'comfortable';
export interface CapsuleViewPrefs {
  version: 1;
  split: number | null;
  density: CalendarDensity;
  collapsed: string[];
}
export const CAPSULE_PREFS_VIEWER = 'tims-capsule-sets';
export const MIN_CAPSULE_SPLIT = 0.15;
export const MAX_CAPSULE_SPLIT = 0.85;

export function clampCapsuleSplit(value: number): number {
  return Number.isFinite(value)
    ? Math.min(MAX_CAPSULE_SPLIT, Math.max(MIN_CAPSULE_SPLIT, value))
    : 0.45;
}

/** Only this schema version is understood; invalid fields keep their defaults. */
export function parseCapsulePrefs(raw: string | undefined): CapsuleViewPrefs {
  const out: CapsuleViewPrefs = { version: 1, split: null, density: 'compact', collapsed: [] };
  try {
    const parsed: unknown = JSON.parse(raw ?? 'null');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
    const prefs = parsed as Record<string, unknown>;
    if (prefs.version !== 1) return out;
    if (typeof prefs.split === 'number' && Number.isFinite(prefs.split)) out.split = clampCapsuleSplit(prefs.split);
    if (prefs.density === 'compact' || prefs.density === 'comfortable') out.density = prefs.density;
    if (Array.isArray(prefs.collapsed)) {
      out.collapsed = [...new Set(prefs.collapsed.filter((id: unknown): id is string =>
        typeof id === 'string' && id.trim().length > 0 && id.length < 200))].slice(0, 500);
    }
  } catch { /* Unavailable or unreadable settings fall back to defaults. */ }
  return out;
}
