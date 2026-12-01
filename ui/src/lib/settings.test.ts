import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ desktop: false, load: vi.fn() }));
vi.mock('./platform', () => ({ get isDesktop() { return native.desktop; } }));
vi.mock('@tauri-apps/plugin-store', () => ({ load: native.load }));
const { Settings, DEFAULTS } = await import('./settings.svelte');

let stored: Record<string, unknown>;
let dark: boolean;
let changes: Set<(event: { matches: boolean }) => void>;
let root: { setAttribute: ReturnType<typeof vi.fn> };
let settings: InstanceType<typeof Settings>;

beforeEach(() => {
  stored = {};
  dark = false;
  changes = new Set();
  root = { setAttribute: vi.fn() };
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify(stored),
    setItem: (_key: string, value: string) => { stored = JSON.parse(value); },
  });
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: dark,
    addEventListener: (_type: string, fn: (event: { matches: boolean }) => void) => changes.add(fn),
    removeEventListener: (_type: string, fn: (event: { matches: boolean }) => void) => changes.delete(fn),
  })));
  native.desktop = false;
  settings = new Settings();
});
afterEach(() => {
  settings.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Home section preferences', () => {
  it('starts with the existing default layout for an older settings file', async () => {
    await settings.load();
    expect(DEFAULTS.homeSections).toEqual({});
    expect(settings.homeSections).toEqual({});
  });

  it.each([null, [], 'broken', { sessions: { height: '300', collapsed: 'yes' }, unknown: { height: 200 } }])(
    'validates a malformed saved layout %j', async homeSections => {
      stored = { homeSections };
      await settings.load();
      expect(settings.homeSections).toEqual({});
    },
  );

  it('ignores retired heights and collapse choices', async () => {
    stored = { homeSections: { sessions: { height: 10, collapsed: false }, mounts: { height: 9000, collapsed: true, atlasFilter: 'without' }, unknown: {} } };
    await settings.load();
    expect(settings.homeSections).toEqual({ mounts: { atlasFilter: 'without' } });
  });

  it('keeps the view and atlas filter across unrelated saves, reloads and layout reset', async () => {
    await settings.load();
    await settings.updateHomeSection('mounts', { atlasFilter: 'with' });
    await settings.update({ homeSections: { ...settings.homeSections, view: 'records' }, lastTab: 'review' });
    await settings.load();
    expect(settings.homeSections).toEqual({ view: 'records', mounts: { atlasFilter: 'with' } });
    await settings.toggleHomePin('https://lab.example|demo', { kind: 'session', id: 's1', label: 'Demo session' });
    expect(settings.homePins['https://lab.example|demo'][0].label).toBe('Demo session');
    await settings.update({ homeSections: {} });
    await settings.load();
    expect(settings.homeSections).toEqual({});
    expect(settings.homePins['https://lab.example|demo'][0].id).toBe('s1');
  });

  it('applies pin changes immediately before persistence completes', async () => {
    const saving = settings.toggleHomePin('server|demo', { kind: 'session', id: 's1', label: 'Session' });
    expect(settings.homePins['server|demo'][0].id).toBe('s1');
    await saving;
    await settings.load();
    expect(settings.homePins['server|demo'][0].id).toBe('s1');
  });

  it('serializes overlapping pin and layout saves without delaying local changes', async () => {
    const writes: ReturnType<typeof settings.snapshot>[] = [];
    let release = () => {};
    Object.assign(settings, { backend: {
      read: async () => stored,
      write: async (snapshot: ReturnType<typeof settings.snapshot>) => {
        writes.push(snapshot);
        if (writes.length === 1) await new Promise<void>(resolve => { release = resolve; });
        stored = snapshot as unknown as Record<string, unknown>;
      },
    } });
    const first = settings.toggleHomePin('server|demo', { kind: 'session', id: 's1', label: 'Session' });
    const second = settings.toggleHomePin('server|demo', { kind: 'mount', id: 'm1', label: 'Mount' });
    const third = settings.update({ homeSections: { view: 'records' } });
    expect(settings.homePins['server|demo']).toHaveLength(2);
    expect(settings.homeSections.view).toBe('records');
    await vi.waitFor(() => expect(writes).toHaveLength(1));
    release();
    await Promise.all([first, second, third]);
    expect(writes.map(snapshot => snapshot.homePins['server|demo'].length)).toEqual([1, 2, 2]);
    await settings.load();
    expect(settings.homePins['server|demo']).toHaveLength(2);
    expect(settings.homeSections.view).toBe('records');
  });

  it('validates restored pins and isolates sign-in preferences', async () => {
    stored = { homePins: { bad: [{}], 'server|demo': [{ kind: 'mount', id: 'm1', label: 'Mount', pinned_at: '2026-11-18', extra: true }] } };
    await settings.load();
    expect(settings.homePins).toEqual({ 'server|demo': [{ kind: 'mount', id: 'm1', label: 'Mount', pinned_at: '2026-11-18' }] });
    await settings.toggleHomePin('server|other', { kind: 'session', id: 's1', label: 'Session' });
    await settings.update({ lastTab: 'home' });
    await settings.load();
    expect(settings.homePins['server|other']).toHaveLength(1);
    expect(settings.homePins['server|demo']).toHaveLength(1);
  });
});

function system(value: boolean) {
  dark = value;
  for (const fn of changes) fn({ matches: value });
}

describe('web server settings', () => {
  it('uses the page origin before load, after load and after updates', async () => {
    vi.stubGlobal('location', new URL('http://127.0.0.1:8765/desk/?server=http://localhost:8000'));
    stored = { serverUrl: 'http://localhost:8000' };
    expect(settings.serverUrl).toBe('http://127.0.0.1:8765');
    await settings.load();
    expect(settings.serverUrl).toBe('http://127.0.0.1:8765');
    await settings.update({ serverUrl: 'https://other.example.test' });
    expect(settings.serverUrl).toBe('http://127.0.0.1:8765');
  });
});

describe('theme preference and migration', () => {
  it('defaults to System and does not turn unrelated saves into a theme choice', async () => {
    expect(DEFAULTS.theme).toBe('system');
    expect(DEFAULTS.themeChosen).toBe(false);
    await settings.load();
    await settings.update({ lastTab: 'review' });
    expect(stored).toMatchObject({ theme: 'system', themeChosen: false });
  });

  it.each([
    [{ theme: 'light' }, 'system'],
    [{ theme: 'dark', themeChosen: true }, 'dark'],
    [{ theme: 'light', themeChosen: false }, 'system'],
    [{ theme: 'dark', themeChosen: 'true' }, 'system'],
    [{ theme: 'invalid', themeChosen: true }, 'system'],
  ])('migrates %j to %s', async (data, theme) => {
    stored = data;
    await settings.load();
    expect(settings.theme).toBe(theme);
  });

  it('persists an explicit choice across loads', async () => {
    await settings.load();
    await settings.update({ theme: 'dark', themeChosen: true });
    expect(stored).toMatchObject({ theme: 'dark', themeChosen: true });
    await settings.load();
    expect(settings.theme).toBe('dark');
  });
});

describe('Review pane widths', () => {
  it.each([[undefined, 42], [63, 63], [20, 30], [100, 70], ['60', 42]])(
    'restores a saved width of %s as %s', async (width, expected) => {
      stored = { reviewDataWidth: width };
      await settings.load();
      expect(settings.reviewDataWidth).toBe(expected);
    },
  );

  it('keeps the split width when other settings are saved', async () => {
    await settings.load();
    await settings.update({ reviewDataWidth: 62 });
    await settings.update({ lastTab: 'images' });
    await settings.load();
    expect(settings.reviewDataWidth).toBe(62);
  });
});

describe('resolved theme', () => {
  it.each([false, true])('writes an explicit attribute for System (dark=%s)', async (value) => {
    dark = value;
    await settings.load();
    expect(settings.effectiveTheme).toBe(value ? 'dark' : 'light');
    expect(root.setAttribute).toHaveBeenLastCalledWith('data-theme', value ? 'dark' : 'light');
    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
  });

  it('follows live OS changes only while System is selected', async () => {
    await settings.load();
    system(true);
    expect(settings.effectiveTheme).toBe('dark');
    expect(root.setAttribute).toHaveBeenLastCalledWith('data-theme', 'dark');
    await settings.update({ theme: 'light', themeChosen: true });
    system(false);
    system(true);
    expect(settings.effectiveTheme).toBe('light');
    expect(root.setAttribute).toHaveBeenLastCalledWith('data-theme', 'light');
    await settings.update({ theme: 'system', themeChosen: true });
    expect(settings.effectiveTheme).toBe('dark');
    expect(root.setAttribute).toHaveBeenLastCalledWith('data-theme', 'dark');
  });

  it('does not accumulate listeners when loading again', async () => {
    await settings.load();
    await settings.load();
    expect(changes.size).toBe(1);
    settings.dispose();
    expect(changes.size).toBe(0);
  });
});

it('keeps only the newest 200 valid Studio opener timestamps', async () => {
  const { readStudioOpened } = await import('./settings.svelte');
  const entries = Object.fromEntries(Array.from({ length: 205 }, (_, i) => [`s-${i}`, new Date(i * 1000).toISOString()]));
  const kept = readStudioOpened({ ...entries, bad: 'yesterday', '../x': new Date().toISOString() });
  expect(Object.keys(kept)).toHaveLength(200);
  expect(kept['s-204']).toBe(entries['s-204']);
  expect(kept['s-0']).toBeUndefined();
  expect(readStudioOpened(null)).toEqual({});
});

describe('readInset', () => {
  it('keeps a well-formed inset and forgets anything else', async () => {
    const { readInset } = await import('./settings.svelte');
    expect(readInset({ width: 200, collapsed: false })).toEqual({ width: 200, collapsed: false });
    for (const bad of [null, undefined, 'x', { width: 50, collapsed: false }, { width: 200 }, { width: 200.5, collapsed: true }])
      expect(readInset(bad)).toBeNull();
  });
});

it('silently retires a stored beta preference and preserves update preferences', async () => {
  stored = { updateChannel: 'beta', updateAuto: false, updateLastCheck: 123, lastSeenVersion: '0.1.0', savedUpdateVersion: '0.2.0', savedUpdateNotes: 'New view.' };
  await settings.load();
  expect(stored).not.toHaveProperty('updateChannel');
  expect(settings.snapshot()).not.toHaveProperty('updateChannel');
  expect(settings.updateAuto).toBe(false);
  expect(settings.updateLastCheck).toBe(123);
  await settings.update({ lastTab: 'settings' });
  await settings.load();
  expect(settings.lastSeenVersion).toBe('0.1.0');
  expect(settings.savedUpdateVersion).toBe('0.2.0');
  expect(settings.savedUpdateNotes).toBe('New view.');
});

it('removes a legacy beta preference from the desktop store before using stable-only settings', async () => {
  const values: Record<string, unknown> = { updateChannel: 'beta', updateAuto: false };
  const store = {
    get: vi.fn(async (key: string) => values[key]),
    delete: vi.fn(async (key: string) => { delete values[key]; }),
    save: vi.fn(async () => {}),
    set: vi.fn(async (key: string, value: unknown) => { values[key] = value; }),
  };
  native.load.mockResolvedValue(store);
  native.desktop = true;
  const desktop = new Settings();
  try {
    await desktop.load();
    expect(store.delete).toHaveBeenCalledWith('updateChannel');
    expect(store.save).toHaveBeenCalledOnce();
    expect(values).not.toHaveProperty('updateChannel');
    expect(desktop.updateAuto).toBe(false);
    await desktop.update({ lastSeenVersion: '0.1.3' });
    expect(values.lastSeenVersion).toBe('0.1.3');
    expect(values).not.toHaveProperty('updateChannel');
  } finally { desktop.dispose(); native.desktop = false; }
});
it('retains scoped workspace settings in memory when persistence is denied', async () => {
  await settings.load();
  vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{throw new Error('denied');}});
  await settings.update({viewerWorkspaces:{'["server","viewer","compile"]':'{"left":200}'}});
  expect(settings.snapshot().viewerWorkspaces).toEqual({'["server","viewer","compile"]':'{"left":200}'});
});
