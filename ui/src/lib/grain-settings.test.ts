import { expect, it, vi } from 'vitest';
const mocked=vi.hoisted(()=>({identity:{target:{server:'https://one.invalid'},account:{id:'viewer',username:'viewer'}},settings:{viewerWorkspaces:{} as Record<string,string>,update:vi.fn()}}));
vi.mock('./identity.svelte',()=>({identity:mocked.identity}));
vi.mock('./settings.svelte',()=>({settings:mocked.settings}));
import { viewerRead, viewerSave } from './viewer-settings.svelte';
import { readColour, writeColour } from './grain-colour';
it('persists a validated colour choice and isolates account and server settings',async()=>{
 mocked.settings.update.mockImplementation(async patch=>{Object.assign(mocked.settings,patch);});
 await viewerSave('plot-colour',writeColour('grain'));
 expect(readColour(viewerRead('plot-colour'))).toBe('grain');
 expect(mocked.settings.update).toHaveBeenCalledWith({viewerWorkspaces:{'["https://one.invalid","viewer","plot-colour"]':'{"version":1,"mode":"grain"}'}},{keysOnly:true});
 mocked.identity.account.id='other';expect(readColour(viewerRead('plot-colour'))).toBe('default');
 mocked.identity.account.id='viewer';mocked.identity.target.server='https://two.invalid';expect(readColour(viewerRead('plot-colour'))).toBe('default');
 mocked.identity.target.server='https://one.invalid';expect(readColour(viewerRead('plot-colour'))).toBe('grain');
});
