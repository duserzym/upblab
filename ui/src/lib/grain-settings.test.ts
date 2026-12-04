import { expect, it, vi } from 'vitest';
const mocked=vi.hoisted(()=>({identity:{target:{server:'https://one.invalid'},account:{id:'viewer',username:'viewer'}},settings:{viewerWorkspaces:{} as Record<string,string>,update:vi.fn()}}));
vi.mock('./identity.svelte',()=>({identity:mocked.identity}));
vi.mock('./settings.svelte',()=>({settings:mocked.settings}));
import { viewerRead, viewerSave } from './viewer-settings.svelte';
import { readTimsGrains,writeTimsGrains } from './compile-view';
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

it('persists the versioned TIMS grain view per user and server',async()=>{
 mocked.settings.update.mockImplementation(async patch=>{Object.assign(mocked.settings,patch);});
 await viewerSave('compile-tims-grains',writeTimsGrains(true));
 expect(viewerRead('compile-tims-grains')).toBe('{"version":1,"on":true}');
 mocked.identity.account.id='different';expect(readTimsGrains(viewerRead('compile-tims-grains'))).toBe(false);
 mocked.identity.account.id='viewer';mocked.identity.target.server='https://different.invalid';expect(readTimsGrains(viewerRead('compile-tims-grains'))).toBe(false);
 mocked.identity.target.server='https://one.invalid';expect(readTimsGrains(viewerRead('compile-tims-grains'))).toBe(true);
});
