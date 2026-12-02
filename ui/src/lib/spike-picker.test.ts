import { afterEach, expect, it, vi } from 'vitest';
import { compile } from 'svelte/compiler';
import source from '../components/tims/SpikePicker.svelte?raw';
import { spikeVersionName } from './tims-display';
import { solutions, version, sheetSolutions, sheetVersion, publishedVersion, labVersion } from '../../tests/fixtures/tims';
import { preferredSheetVersion, sheetFirstVersions } from './spike-preference';
vi.mock('./identity.svelte', () => ({ identity: { target: { server: 'https://invented.example' }, account: { id: 'invented' }, revision: 1 } }));
import { ReplyScope } from './tims-requests';
import { identity } from './identity.svelte';

// Run the component's actual compiled setup/effects with the client runtime in Node.
// No DOM or browser is needed to reproduce list loss during a parent prop update.
const runtimePath = new URL('../../node_modules/svelte/src/internal/client/index.js', import.meta.url).href;
const sveltePath = new URL('../../node_modules/svelte/src/index-client.js', import.meta.url).href;
const client = await import(/* @vite-ignore */ runtimePath);
const { flushSync } = await import(/* @vite-ignore */ sveltePath);
const code = compile(source, { filename: 'SpikePicker.svelte', generate: 'client', dev: true }).js.code;
const setup = code.slice(code.indexOf('export default function SpikePicker'), code.indexOf('var $$exports')).replace('export default ', '') + `
  $.pop();
  return { load, chooseSolution, chooseSubfraction, review,
    get solution() { return $.get(solution); }, get subfraction() { return $.get(subfraction); },
    get candidate() { return $.get(candidate); }, get detail() { return $.get(detail); },
    get solutions() { return $.get(solutions); }, get selectedName() { return $.get(selectedName); } };
}
return SpikePicker(null, props);`;
const stops: (() => void)[] = [];
afterEach(() => { stops.splice(0).forEach(stop => stop()); });
async function settle() { for (let i = 0; i < 8; i++) { await Promise.resolve(); flushSync(); } }
function picker(initialValue = '', knownVersions = {}) {
  const selected = client.state(initialValue), lab = client.state('synthetic-lab');
  const api = { spikes: vi.fn(), version: vi.fn().mockImplementation(async id => [version, sheetVersion, publishedVersion, labVersion].find(v => v.id === id) ?? version) };
  const props = { get value() { return client.get(selected); }, get lab() { return client.get(lab); }, knownVersions, onchange: vi.fn() };
  let instance!: { load: (more?: boolean) => Promise<void>; chooseSolution: (id: string) => void; chooseSubfraction: (id: string) => void; review: (id: string) => Promise<void>; solution: string; subfraction: string; candidate: string; detail: typeof version | null; solutions: typeof solutions; selectedName: string };
  const destroy: (() => void)[] = [];
  stops.push(client.effect_root(() => {
    instance = new Function('$', 'untrack', 'onDestroy', 'tims', 'identity', 'ReplyScope', 'spikeVersionName', 'preferredSheetVersion', 'sheetFirstVersions', 'props', setup)(client, client.untrack, (fn: () => void) => destroy.push(fn), api, identity, ReplyScope, spikeVersionName, preferredSheetVersion, sheetFirstVersions, props);
  }));
  stops.push(() => destroy.forEach(fn => fn()));
  flushSync();
  return { instance, api, onchange: props.onchange, select: (id: string) => { client.set(selected, id); flushSync(); }, lab: (id: string) => { client.set(lab, id); flushSync(); } };
}
it('keeps a successful solution reply when the parent updates its selected version, including while loading', async () => {
  const p = picker();
  let finish!: (page: unknown) => void;
  p.api.spikes.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const loading = p.instance.load();
  p.select(version.id);
  finish({ items: solutions, nextCursor: null }); await loading; flushSync();
  expect(p.instance.solutions).toEqual(solutions);
  expect(p.instance.selectedName).toBe('Solution: Synthetic spike. Subfraction: Master. Version: v1 (superseded)');
  p.select(''); expect(p.instance.solutions).toEqual(solutions);
  expect(p.api.spikes).toHaveBeenCalledTimes(1);
});
it('clears the catalogue and rejects an old reply when the lab changes', async () => {
  const p = picker();
  let finish!: (page: unknown) => void;
  p.api.spikes.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const loading = p.instance.load(); p.lab('another-invented-lab');
  finish({ items: solutions, nextCursor: null }); await loading; flushSync();
  expect(p.instance.solutions).toEqual([]);
});
it('uses the batch version details without another read, or one version read when they are absent', async () => {
  const known = picker(version.id, { [version.id]: version });
  expect(known.instance.selectedName).toBe('Solution: Synthetic spike. Subfraction: Master. Version: v1 (superseded)');
  expect(known.api.version).not.toHaveBeenCalled();
  const missing = picker(version.id);
  await Promise.resolve(); flushSync();
  expect(missing.api.version).toHaveBeenCalledExactlyOnceWith(version.id);
  expect(missing.instance.selectedName).toBe('Solution: Synthetic spike. Subfraction: Master. Version: v1 (superseded)');
});
it('suggests the lab sheet after choosing a solution without replacing the recorded pin or sending a change', async () => {
  const p = picker(version.id, { [version.id]: version });
  p.api.spikes.mockResolvedValueOnce({ items: sheetSolutions, nextCursor: null });
  await p.instance.load(); p.instance.chooseSolution(sheetSolutions[0].id);
  await settle();
  expect(p.instance.subfraction).toBe(sheetVersion.subfraction_id);
  expect(p.instance.candidate).toBe(sheetVersion.id);
  expect(p.instance.detail?.id).toBe(sheetVersion.id);
  expect(p.instance.selectedName).toContain('Version: v1 (superseded)');
  expect(p.onchange).not.toHaveBeenCalled();
  expect(p.api.spikes).toHaveBeenCalledTimes(1);
  expect(p.api.version).toHaveBeenCalledExactlyOnceWith(sheetVersion.id);
  await p.instance.review(labVersion.id); flushSync();
  expect(p.instance.candidate).toBe(labVersion.id); // A deliberate generic choice stays selected.
  p.select(labVersion.id); expect(p.instance.candidate).toBe(labVersion.id);
});
it('uses the same sheet preference for a deliberate subfraction choice and resets it when switching solutions', async () => {
  const p = picker();
  p.api.spikes.mockResolvedValueOnce({ items: sheetSolutions, nextCursor: null });
  await p.instance.load(); p.instance.chooseSolution(sheetSolutions[0].id);
  p.instance.chooseSubfraction(publishedVersion.subfraction_id); flushSync();
  expect(p.instance.candidate).toBe('');
  p.instance.chooseSubfraction(sheetVersion.subfraction_id); await Promise.resolve(); flushSync();
  expect(p.instance.candidate).toBe(sheetVersion.id);
  p.instance.chooseSolution(sheetSolutions[1].id); flushSync();
  expect(p.instance.candidate).toBe(''); expect(p.instance.subfraction).toBe(''); expect(p.instance.detail).toBeNull();
  expect(p.onchange).not.toHaveBeenCalled();
});
it('rejects a slow sheet detail after another version is chosen', async () => {
  const p = picker();
  p.api.spikes.mockResolvedValueOnce({ items: sheetSolutions, nextCursor: null });
  await p.instance.load();
  let finish!: (detail: typeof version) => void;
  p.api.version.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  p.instance.chooseSolution(sheetSolutions[0].id);
  await p.instance.review(labVersion.id);
  finish(sheetVersion); await Promise.resolve(); flushSync();
  expect(p.instance.candidate).toBe(labVersion.id); expect(p.instance.detail?.id).toBe(labVersion.id);
});
