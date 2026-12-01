/** Fixed tracks: content and selection never participate in sizing. */
export interface WorkspaceLayout { left: number; right: number; table: number; split: number; secondarySplit: number; stacked: boolean; leftCollapsed: boolean; rightCollapsed: boolean; hidden: string[] }
export const defaultWorkspace = (width = 1280): WorkspaceLayout => ({ left: 192, right: 260, table: 170, split: .55, secondarySplit: .5, stacked: false, leftCollapsed: width <= 1100, rightCollapsed: width <= 1100, hidden: [] });
export type Track = 'left' | 'right' | 'table' | 'split' | 'secondarySplit';
export const trackLimits: Record<Track, [number, number]> = { left: [150, 360], right: [190, 420], table: [90, 400], split: [.2, .8], secondarySplit:[.2,.8] };
export function resizeWorkspace(layout: WorkspaceLayout, track: Track, value: number): WorkspaceLayout {
  if (!Number.isFinite(value)) return layout;
  const [lo, hi] = trackLimits[track];
  return { ...layout, [track]: Math.min(hi, Math.max(lo, value)) };
}
export function parseWorkspace(raw: string | undefined, width = 1280): WorkspaceLayout {
  let layout = defaultWorkspace(width);
  try {
    const v = JSON.parse(raw ?? '{}');
    for (const track of ['left', 'right', 'table', 'split','secondarySplit'] as Track[]) if (typeof v[track] === 'number') layout = resizeWorkspace(layout, track, v[track]);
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
