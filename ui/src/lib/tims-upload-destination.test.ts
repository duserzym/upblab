import { afterEach, expect, it, vi } from 'vitest';
import { compile } from 'svelte/compiler';
import source from '../components/TimsUpload.svelte?raw';
import { uploadLabs, type TimsLab } from './tims-labs';
import { ApiReadError } from './server-error';

// Exercise the component's actual effects without a browser or listening port.
const client = await import(/* @vite-ignore */ new URL('../../node_modules/svelte/src/internal/client/index.js', import.meta.url).href);
const { flushSync } = await import(/* @vite-ignore */ new URL('../../node_modules/svelte/src/index-client.js', import.meta.url).href);
const code = compile(source, { filename: 'TimsUpload.svelte', generate: 'client', dev: true }).js.code;
const setup = code.slice(code.indexOf('export default function TimsUpload'), code.indexOf('var $$exports')).replace('export default ', '') + `
  $.pop();
  return { loadLabs, get lab() { return $.get(lab); }, get eligible() { return $.get(eligible); } };
}
TimsUpload[$.FILENAME] = 'TimsUpload.svelte';
return TimsUpload(null, props);`;
const stops: (() => void)[] = [];
afterEach(() => { stops.splice(0).forEach(stop => stop()); vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle() { for (let i = 0; i < 8; i++) { await Promise.resolve(); flushSync(); } }
function destination(items: TimsLab[], initiallyAllowed: string[] = [], failure?: Error) {
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  const active = client.state(true), allowed = client.state(initiallyAllowed), revision = client.state(1);
  const resultPage = failure ? vi.fn().mockRejectedValue(failure) : vi.fn().mockResolvedValue({ items, next: null });
  const rights = { canEdit: (id: string) => client.get(allowed).includes(id) };
  const identity = { get revision() { return client.get(revision); }, signedIn: true, authentication: 1, target: { server: 'https://invented.example' }, account: { id: 'invented' } };
  let instance!: { loadLabs: (more?: boolean, force?: boolean) => Promise<void>; lab: string; eligible: TimsLab[] };
  stops.push(client.effect_root(() => {
    instance = new Function('$', 'untrack', 'uploadLabs', 'timsRights', 'identity', 'timsUpload', 'resultPage', 'ApiReadError', 'props', setup)(client, client.untrack, uploadLabs, rights, identity, { syncIdentity() {}, rows: [] }, resultPage, ApiReadError, { get active() { return client.get(active); } });
  }));
  flushSync();
  return { instance, resultPage, rights: (ids: string[]) => { client.set(allowed, ids); flushSync(); }, active: (value: boolean) => { client.set(active, value); flushSync(); }, identityChanged: () => { client.set(revision, client.get(revision) + 1); flushSync(); } };
}
it('auto-chooses a single Edit grantee lab when rights arrive after the lab list and removes revoked access', async () => {
  const s = destination([{ id: 'edit', my_role: null, can_edit: true }]);
  await settle(); expect(s.instance.lab).toBe('');
  s.rights(['edit']); await settle(); expect(s.instance.lab).toBe('edit');
  s.rights([]); await settle(); expect(s.instance.lab).toBe('');
  expect(s.instance.eligible).toEqual([]);
  s.rights(['edit']); await settle(); expect(s.instance.lab).toBe('edit');
});
it('chooses the single editable lab among View labs without treating the grant as membership', async () => {
  const s = destination([{ id: 'view', can_edit: false }, { id: 'edit', my_role: null, can_edit: true }], ['edit']);
  await settle(); expect(s.instance.lab).toBe('edit');
  expect(s.instance.eligible.map(l => l.id)).toEqual(['edit']);
});
it('throttles reentry and focus reads for 60 seconds, refreshes at expiry and on identity change', async () => {
  vi.useFakeTimers();
  const s = destination([{ id: 'edit', can_edit: true }], ['edit']); await settle();
  s.active(false); s.active(true); await settle();
  await s.instance.loadLabs(); // The window-focus handler calls this same function.
  expect(s.resultPage).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(59_999); await s.instance.loadLabs(); expect(s.resultPage).toHaveBeenCalledTimes(1);
  s.resultPage.mockResolvedValueOnce({ items: [], next: null });
  vi.advanceTimersByTime(1); await s.instance.loadLabs(); await settle();
  expect(s.resultPage).toHaveBeenCalledTimes(2); expect(s.instance.lab).toBe('');
  s.identityChanged(); await settle(); expect(s.resultPage).toHaveBeenCalledTimes(3);
});
it('throttles failed automatic reads too, while allowing an explicit Retry immediately', async () => {
  const s = destination([], [], new ApiReadError(401, {}, 'Server returned 401')); await settle();
  s.active(false); s.active(true); await settle(); await s.instance.loadLabs();
  expect(s.resultPage).toHaveBeenCalledTimes(1);
  await s.instance.loadLabs(false, true); expect(s.resultPage).toHaveBeenCalledTimes(2);
});
