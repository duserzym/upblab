import { isDesktop } from './platform';
export function reductionLink(app: 'filament' | 'idtims', kind: 'fraction' | 'batch' | 'sample', id: string): string {
  if (!['filament', 'idtims'].includes(app) || !['fraction', 'batch', 'sample'].includes(kind) || app === 'filament' && kind === 'sample' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) throw new Error('Invalid TIMS application link.');
  return `${app}://${kind}/${id}`;
}
/** Native handoff, like Studio; never include credentials or connection settings. */
export async function launchReduction(app: 'filament' | 'idtims', kind: 'fraction' | 'batch' | 'sample', id: string) {
  const url = reductionLink(app, kind, id);
  if (!isDesktop) throw new Error('Open UPb Lab on your desktop to launch filament or ID-TIMS Reduction.');
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('tims_reduction_launch', { url });
}
