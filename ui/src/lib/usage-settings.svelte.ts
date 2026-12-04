import { viewerRead, viewerSave } from './viewer-settings.svelte';
import { readUsage, type UsageDefaults } from './usage-defaults';
export const usageRead=(view:string)=>readUsage(viewerRead(`${view}-usage`));
/** Saves are event-driven, never an effect writing one account's state to another. */
export function usageSave(view:string,patch:Partial<Omit<UsageDefaults,'version'>>) {
  return viewerSave(`${view}-usage`,JSON.stringify({...usageRead(view),...patch,version:1}));
}
