import { settings } from './settings.svelte';
import { identity } from './identity.svelte';
import { viewerKey } from './workspace-layout';
export const viewerScope = (viewer: string) => viewerKey(identity.target?.server, identity.account?.id ?? identity.account?.username, viewer);
export function viewerRead(viewer: string): string | undefined { return settings.viewerWorkspaces[viewerScope(viewer)]; }
export async function viewerSave(viewer: string, value: string) {
  try { await settings.update({ viewerWorkspaces: { ...settings.viewerWorkspaces, [viewerScope(viewer)]: value } }, { keysOnly: true }); }
  catch { /* The current page remains usable when persistence is denied. */ }
}
