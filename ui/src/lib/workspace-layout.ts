/** Proportional tracks: content and selection never participate in sizing.
 * Legacy pixel fields had no saved viewport. Use their historical 1280 × 600
 * workspace as the migration basis; dock trees already store split ratios. */
export interface WorkspaceLayout { left: number; right: number; table: number; split: number; secondarySplit: number; stacked: boolean; leftCollapsed: boolean; rightCollapsed: boolean; hidden: string[] }
const legacyExtent = { left: 1280, right: 1280, table: 600 } as const;
export const defaultWorkspace = (width = 1280): WorkspaceLayout => ({ left: 192 / 1280, right: 260 / 1280, table: 170 / 600, split: .55, secondarySplit: .5, stacked: false, leftCollapsed: width <= 1100, rightCollapsed: width <= 1100, hidden: [] });
export type Track = 'left' | 'right' | 'table' | 'split' | 'secondarySplit';
export const trackLimits: Record<Track, [number, number]> = { left: [150 / 1280, 360 / 1280], right: [190 / 1280, 420 / 1280], table: [90 / 600, 400 / 600], split: [.2, .8], secondarySplit:[.2,.8] };
export function resizeWorkspace(layout: WorkspaceLayout, track: Track, value: number): WorkspaceLayout {
  if (!Number.isFinite(value)) return layout;
  const [lo, hi] = trackLimits[track];
  return { ...layout, [track]: Math.min(hi, Math.max(lo, value)) };
}
export function parseWorkspace(raw: string | undefined, width = 1280): WorkspaceLayout {
  let layout = defaultWorkspace(width);
  try {
    const v = JSON.parse(raw ?? '{}');
    for (const track of ['left', 'right', 'table', 'split','secondarySplit'] as Track[]) {
      if (typeof v[track] !== 'number') continue;
      // Old pixel tracks are unambiguous (> 1); keep version 1 and accept both
      // forms. The normalized value is written on the next explicit save.
      const value = track in legacyExtent && v[track] > 1
        ? v[track] / legacyExtent[track as keyof typeof legacyExtent] : v[track];
      layout = resizeWorkspace(layout, track, value);
    }
    for (const key of ['stacked', 'leftCollapsed', 'rightCollapsed'] as const) if (typeof v[key] === 'boolean') layout[key] = v[key];
    if (Array.isArray(v.hidden)) layout.hidden = [...new Set<string>((v.hidden as unknown[]).filter((id: unknown): id is string => typeof id === "string"))];
  } catch { /* unavailable/corrupt settings use responsive defaults */ }
  return layout;
}
export const viewerKey = (server: string | undefined, account: string | undefined, viewer: string) => JSON.stringify([server ?? '', account ?? 'signed-out', viewer]);

/** The last visible plot is a hard invariant, including restored settings. */
export function panelVisibility(layout: WorkspaceLayout, id: string, plots: string[]): WorkspaceLayout {
  if (layout.hidden.includes(id)) return {...layout, hidden: layout.hidden.filter(key => key !== id)};
  if (plots.includes(id) && plots.filter(key => !layout.hidden.includes(key)).length <= 1) return layout;
  return {...layout, hidden: [...layout.hidden, id]};
}
export function visiblePlots(layout: WorkspaceLayout, plots: string[]): string[] {
  const shown = plots.filter(id => !layout.hidden.includes(id));
  return shown.length ? shown : plots.slice(0, 1);
}
