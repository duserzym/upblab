import { beforeEach, expect, it, vi } from 'vitest';
const mocked = vi.hoisted(() => ({
  identity: { target: { server: 'https://one.invalid' }, account: { id: 'viewer', username: 'viewer' } },
  settings: { viewerWorkspaces: {} as Record<string, string>, update: vi.fn() },
}));
vi.mock('./identity.svelte', () => ({ identity: mocked.identity }));
vi.mock('./settings.svelte', () => ({ settings: mocked.settings }));
import { referenceBand } from './chart-colors';
import { concordiaColour, concordiaColourKey, concordiaColours, readConcordiaColour, resetConcordiaColour, saveConcordiaColour, validConcordiaColour } from './concordia-colour.svelte';
import { viewerSave } from './viewer-settings.svelte';

beforeEach(() => {
  mocked.identity.target.server = 'https://one.invalid';
  mocked.identity.account.id = 'viewer';
  mocked.settings.viewerWorkspaces = {};
  mocked.settings.update.mockReset().mockImplementation(async patch => Object.assign(mocked.settings, patch));
});

it('keeps the theme-aware default for missing, malformed and unsupported preferences', () => {
  for (const value of [undefined, '', '{', 'null', '[]', '"#4477aa"', '{"version":2,"colour":"#4477aa"}', '{"version":1,"colour":"red"}']) {
    expect(readConcordiaColour(value)).toBe(referenceBand);
  }
  expect(concordiaColour()).toBe(referenceBand);
  expect(concordiaColours[0].value).toBe(referenceBand);
});

it('validates opaque six-digit hex colours and only the existing default token', async () => {
  for (const value of [null, 42, '#fff', '#12345678', 'red', 'transparent', 'var(--text)', '#zzzzzz', 'url(x)', '#123456;']) {
    expect(validConcordiaColour(value)).toBe(false);
  }
  for (const value of [referenceBand, '#4477aa', '#AABBCC']) expect(validConcordiaColour(value)).toBe(true);
  await saveConcordiaColour('red');
  expect(mocked.settings.update).not.toHaveBeenCalled();
});

it('writes a versioned preference in the account/server layout store and reads it after reload', async () => {
  await saveConcordiaColour('#AABBCC');
  expect(mocked.settings.update).toHaveBeenCalledWith({ viewerWorkspaces: {
    '["https://one.invalid","viewer","concordia-uncertainty-colour"]': '{"version":1,"colour":"#aabbcc"}',
  } }, { keysOnly: true });
  const disk = JSON.stringify(mocked.settings.viewerWorkspaces);
  mocked.settings.viewerWorkspaces = JSON.parse(disk);
  expect(concordiaColour()).toBe('#aabbcc');
});

it('isolates users and servers and restores their own colour when switching back', async () => {
  await saveConcordiaColour('#4477aa');
  mocked.identity.account.id = 'other';
  expect(concordiaColour()).toBe(referenceBand);
  await saveConcordiaColour('#cc6677');
  mocked.identity.account.id = 'viewer';
  mocked.identity.target.server = 'https://two.invalid';
  expect(concordiaColour()).toBe(referenceBand);
  mocked.identity.target.server = 'https://one.invalid';
  expect(concordiaColour()).toBe('#4477aa');
});

it('resets to the theme-aware default without changing per-viewer toggle settings', async () => {
  await viewerSave('review-la-band', 'true');
  await viewerSave('compile-band', 'false');
  await saveConcordiaColour('#4477aa');
  await resetConcordiaColour();
  expect(concordiaColour()).toBe(referenceBand);
  expect(mocked.settings.viewerWorkspaces['["https://one.invalid","viewer","review-la-band"]']).toBe('true');
  expect(mocked.settings.viewerWorkspaces['["https://one.invalid","viewer","compile-band"]']).toBe('false');
  expect(Object.keys(mocked.settings.viewerWorkspaces)).toHaveLength(3);
  expect(readConcordiaColour(mocked.settings.viewerWorkspaces[`["https://one.invalid","viewer","${concordiaColourKey}"]`])).toBe(referenceBand);
});
