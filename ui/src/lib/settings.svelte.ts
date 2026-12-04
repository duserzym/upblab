// Shell settings: how to reach UPbDB (ADR-0003: "This computer" or a lab
// server URL), UPbRPy Studio path (or a development checkout), theme.
// Desktop: Tauri store plugin (settings.json in the app config directory).
// Web: localStorage. System is the default; an explicit choice is kept per viewer.

import { isDesktop } from './platform';
import { resolveServerUrl } from './server-url';
import { readHomeSections, type HomeSection, type HomeSectionLayout, type HomeSections } from './home-sections';
import { readHomePins, toggleHomePin, type HomePin, type HomePins } from './home-pins';
import { viewerInset, type ViewerInset } from '@lab/bridge';

/** A stored inset, checked like a bridge report; anything else is forgotten. */
export function readInset(value: unknown): ViewerInset | null {
  const v = value && typeof value === 'object' ? viewerInset({ ...(value as object), type: 'lab.viewer.inset' }) : null;
  return v ? { width: v.width, collapsed: v.collapsed } : null;
}

export type ThemePref = 'dark' | 'light' | 'system';
/** '' until the first-run wizard has run. */
export type Mode = '' | 'local' | 'server';

export interface SettingsData {
  mode: Mode;
  serverUrl: string;
  /** This computer: UPbDB data root (raw files, attachments, exports). */
  dataRoot: string;
  /** This computer, without a bundled service: a UPbDB checkout with its .venv. */
  devServicePath: string;
  /** This computer: a PostgreSQL 17 `bin` folder instead of the bundled one (development). */
  pgBin: string;
  studioOpened: Record<string, string>;
  studioPath: string;
  /** Development: a UPbRPy checkout to run as `python -m GUI` when Studio is not installed. */
  studioCheckout: string;
  theme: ThemePref;
  /** True only after a theme is explicitly picked in Settings. */
  themeChosen: boolean;
  lastTab: string;
  homeSections: HomeSections;
  homePins: HomePins;
  viewerWorkspaces: Record<string, string>;
  reviewScope: string;
  reviewSplit: boolean;
  reviewPlucked: boolean;
  reviewDataWidth: number;
  reviewDockSolo: string;
  reviewDockSplit: string;
  /** The Review viewer's mount inset as last left (bridge v5.1); null until first changed. */
  reviewInset: ViewerInset | null;
  lastSeenVersion: string;
  savedUpdateVersion: string;
  savedUpdateNotes: string;
  updateAuto: boolean;
  updateLastCheck: number;
}

export const DEFAULT_DATA_ROOT = '~/upbdb';
export const REVIEW_DATA_WIDTH_MIN = 30;
export const REVIEW_DATA_WIDTH_MAX = 70;

export const DEFAULTS: SettingsData = {
  mode: '',
  serverUrl: 'http://localhost:8000',
  dataRoot: DEFAULT_DATA_ROOT,
  devServicePath: '',
  pgBin: '',
  studioOpened: {},
  studioPath: '',
  studioCheckout: '',
  theme: 'system',
  themeChosen: false,
  lastTab: 'home',
  homeSections: {},
  homePins: {},
  viewerWorkspaces: {},
  reviewScope: '',
  reviewSplit: false,
  reviewPlucked: false,
  reviewDataWidth: 42,
  reviewDockSolo: '',
  reviewDockSplit: '',
  reviewInset: null,
  lastSeenVersion: '',
  savedUpdateVersion: '',
  savedUpdateNotes: '',
  updateAuto: true,
  updateLastCheck: 0,
};

export function clampReviewDataWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULTS.reviewDataWidth;
  const width = Math.max(REVIEW_DATA_WIDTH_MIN, Math.min(REVIEW_DATA_WIDTH_MAX, value));
  return Math.round(width * 10) / 10;
}

const FILE = 'settings.json';
const LS_KEY = 'upbstudio.settings';
// Synchronous write-ahead journal: a webview can close before native IPC saves
// finish. Only edited fields live here, and startup reads the store first.
const PENDING_KEY = `${LS_KEY}.pending`;

function mergeEdits(previous: Partial<SettingsData>, next: Partial<SettingsData>): Partial<SettingsData> {
  return { ...previous, ...next, ...(previous.viewerWorkspaces || next.viewerWorkspaces ? {
    viewerWorkspaces: { ...previous.viewerWorkspaces, ...next.viewerWorkspaces },
  } : {}) };
}

function pendingEdits(): Partial<SettingsData> {
  try {
    const value = JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}');
    if (value?.version !== 1 || !value.patch || typeof value.patch !== 'object') return {};
    const patch = Object.fromEntries((Object.keys(DEFAULTS) as (keyof SettingsData)[])
      .filter(key => {
        const v = value.patch[key];
        if (key === 'reviewInset') return v === null || readInset(v) !== null;
        if (typeof DEFAULTS[key] === 'object') return v && typeof v === 'object' && !Array.isArray(v);
        return typeof v === typeof DEFAULTS[key] && (typeof v !== 'number' || Number.isFinite(v));
      })
      .map(key => [key, value.patch[key]]));
    if (patch.viewerWorkspaces) patch.viewerWorkspaces = Object.fromEntries(Object.entries(patch.viewerWorkspaces).filter(([,v]) => typeof v === 'string'));
    return patch;
  } catch { return {}; }
}

interface Backend {
  read(): Promise<Partial<SettingsData>>;
  write(data: SettingsData, keys?: (keyof SettingsData)[]): Promise<void | false>;
}

const storeBackend: Backend = {
  async read() {
    const { load } = await import('@tauri-apps/plugin-store');
    const store = await load(FILE, { defaults: {}, autoSave: 100 });
    // Retire the old preference: every install follows the stable feed.
    if (await store.get('updateChannel') !== undefined) {
      await store.delete('updateChannel');
      await store.save();
    }
    const out: Partial<SettingsData> = {};
    for (const key of Object.keys(DEFAULTS) as (keyof SettingsData)[]) {
      const v = await store.get<unknown>(key);
      if (typeof v === typeof DEFAULTS[key]) (out as Record<string, unknown>)[key] = v;
    }
    return out;
  },
  async write(data, keys) {
    const { load } = await import('@tauri-apps/plugin-store');
    const store = await load(FILE, { defaults: {}, autoSave: 100 });
    for (const key of keys ?? Object.keys(data) as (keyof SettingsData)[]) await store.set(key, data[key]);
    await store.save();
  },
};

const localBackend: Backend = {
  async read() {
    try {
      const data = JSON.parse(localStorage.getItem(LS_KEY) ?? '{}');
      if (data && 'updateChannel' in data) {
        delete data.updateChannel;
        localStorage.setItem(LS_KEY, JSON.stringify(data));
      }
      return data;
    } catch {
      return {};
    }
  },
  async write(data) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
    } catch {
      /* private mode: settings last for this page only */
      return false;
    }
  },
};

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
}

const MODES: readonly Mode[] = ['', 'local', 'server'];

export type Theme = 'light' | 'dark';

function prefersDark(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export class Settings {
  mode = $state<Mode>(DEFAULTS.mode);
  private storedServerUrl = $state(DEFAULTS.serverUrl);
  /** Every consumer sees the same web origin; persisted URLs are desktop settings. */
  get serverUrl(): string {
    return resolveServerUrl(this.storedServerUrl, isDesktop, typeof location === 'undefined' ? '' : location.href);
  }
  set serverUrl(value: string) { this.storedServerUrl = value; }
  dataRoot = $state(DEFAULTS.dataRoot);
  devServicePath = $state(DEFAULTS.devServicePath);
  pgBin = $state(DEFAULTS.pgBin);
  studioOpened = $state<Record<string, string>>({});
  studioPath = $state(DEFAULTS.studioPath);
  studioCheckout = $state(DEFAULTS.studioCheckout);
  theme = $state<ThemePref>(DEFAULTS.theme);
  themeChosen = $state(DEFAULTS.themeChosen);
  lastTab = $state(DEFAULTS.lastTab);
  homeSections = $state<HomeSections>({});
  homePins = $state<HomePins>({});

  viewerWorkspaces = $state<Record<string, string>>({});
  reviewScope = $state(DEFAULTS.reviewScope);
  reviewSplit = $state(DEFAULTS.reviewSplit);
  reviewPlucked = $state(DEFAULTS.reviewPlucked);
  reviewDataWidth = $state(DEFAULTS.reviewDataWidth);
  reviewDockSolo = $state(DEFAULTS.reviewDockSolo);
  reviewDockSplit = $state(DEFAULTS.reviewDockSplit);
  reviewInset = $state<ViewerInset | null>(DEFAULTS.reviewInset);
  lastSeenVersion = $state(DEFAULTS.lastSeenVersion);
  savedUpdateVersion = $state(DEFAULTS.savedUpdateVersion);
  savedUpdateNotes = $state(DEFAULTS.savedUpdateNotes);
  updateAuto = $state(DEFAULTS.updateAuto);
  updateLastCheck = $state(DEFAULTS.updateLastCheck);
  loaded = $state(false);
  /** The OS asks for dark (only matters for the System choice). */
  systemDark = $state(prefersDark());
  private backend: Backend = isDesktop ? storeBackend : localBackend;
  private saves: Promise<void> = Promise.resolve();
  private loading: Promise<void> | undefined;
  private pending: Partial<SettingsData> = {};
  private edit = 0;
  private waitingUpdates = 0;
  private storeRead = false;
  private stopLifecycle: (() => void) | undefined;

  /** Resolved theme for shell tokens, plots and live module delivery. */
  get effectiveTheme(): Theme {
    if (this.theme === 'system') return this.systemDark ? 'dark' : 'light';
    return this.theme;
  }

  private stopMedia: (() => void) | undefined;
  // Local-first preferences; future server sync joins ADR-0004's durable outbox here.
  async toggleHomePin(account: string, item: Omit<HomePin, 'pinned_at'>) {
    await this.update({ homePins: toggleHomePin(this.homePins, account, item) });
  }

  async updateHomeSection(section: HomeSection, patch: HomeSectionLayout) {
    await this.update({ homeSections: { ...this.homeSections, [section]: { ...this.homeSections[section], ...patch } } });
  }

  dispose() {
    this.stopMedia?.();
    this.stopMedia = undefined;
    this.stopLifecycle?.();
    this.stopLifecycle = undefined;
  }

  load(): Promise<void> {
    if (!this.loading) {
      this.loaded = false;
      this.pending = mergeEdits(pendingEdits(), this.pending);
      this.loading = this.read().finally(() => { this.loading = undefined; });
    }
    return this.loading;
  }

  private async read() {
    this.dispose();
    const flush = () => { void this.flush().catch(() => {}); };
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    if (typeof window !== 'undefined' && typeof document.addEventListener === 'function') {
      window.addEventListener('pagehide', flush);
      window.addEventListener('beforeunload', flush);
      document.addEventListener('visibilitychange', hidden);
      this.stopLifecycle = () => {
        window.removeEventListener('pagehide', flush);
        window.removeEventListener('beforeunload', flush);
        document.removeEventListener('visibilitychange', hidden);
      };
    }
    this.systemDark = prefersDark();
    applyTheme(this.effectiveTheme);
    try {
      const media = matchMedia('(prefers-color-scheme: dark)');
      const change = (e: MediaQueryListEvent) => {
        this.systemDark = e.matches;
        applyTheme(this.effectiveTheme);
      };
      media.addEventListener('change', change);
      this.stopMedia = () => media.removeEventListener('change', change);
    } catch {
      /* no matchMedia (tests) */
    }
    try {
      const stored = await this.backend.read();
      this.storeRead = true;
      const data = { ...DEFAULTS, ...mergeEdits(stored, this.pending) };
      this.mode = MODES.includes(data.mode) ? data.mode : '';
      this.serverUrl = data.serverUrl;
      this.dataRoot = data.dataRoot || DEFAULT_DATA_ROOT;
      this.devServicePath = data.devServicePath;
      this.pgBin = data.pgBin;
      this.studioOpened = readStudioOpened(data.studioOpened);
      this.studioPath = data.studioPath;
      this.studioCheckout = data.studioCheckout;
      this.themeChosen = data.themeChosen === true;
      this.theme = this.themeChosen && (['dark', 'light', 'system'] as const).includes(data.theme) ? data.theme : 'system';
      this.lastTab = data.lastTab === 'images' ? 'home' : data.lastTab;
      this.homeSections = readHomeSections(data.homeSections, typeof window === 'undefined' ? undefined : window.innerHeight);
      this.homePins = readHomePins(data.homePins);
      this.viewerWorkspaces = data.viewerWorkspaces && typeof data.viewerWorkspaces === 'object' && !Array.isArray(data.viewerWorkspaces) ? Object.fromEntries(Object.entries(data.viewerWorkspaces).filter(([, v]) => typeof v === 'string')) : {};
      this.reviewScope = typeof data.reviewScope === 'string' ? data.reviewScope : '';
      this.reviewSplit = data.reviewSplit === true;
      this.reviewPlucked = data.reviewPlucked === true;
      this.reviewDataWidth = clampReviewDataWidth(data.reviewDataWidth);
      this.reviewDockSolo = typeof data.reviewDockSolo === 'string' ? data.reviewDockSolo : '';
      this.reviewDockSplit = typeof data.reviewDockSplit === 'string' ? data.reviewDockSplit : '';
      this.reviewInset = readInset(data.reviewInset);
      this.lastSeenVersion = typeof data.lastSeenVersion === 'string' ? data.lastSeenVersion : '';
      this.savedUpdateVersion = typeof data.savedUpdateVersion === 'string' ? data.savedUpdateVersion : '';
      this.savedUpdateNotes = typeof data.savedUpdateNotes === 'string' ? data.savedUpdateNotes : '';
      this.updateAuto = typeof data.updateAuto === 'boolean' ? data.updateAuto : true;
      this.updateLastCheck = Number.isFinite(data.updateLastCheck) && data.updateLastCheck > 0 ? data.updateLastCheck : 0;
    } catch (err) {
      console.warn('[settings] could not load, using defaults', err);
    }
    applyTheme(this.effectiveTheme);
    this.loaded = true;
    // Recover an interrupted save even if the user makes no further changes.
    if (Object.keys(this.pending).length && !this.waitingUpdates) {
      void this.persist(Object.keys(this.pending) as (keyof SettingsData)[]).catch(() => {});
    }
  }

  async update(patch: Partial<SettingsData>, { keysOnly = false }: { keysOnly?: boolean } = {}) {
    // Start the initial read before recording an edit, but keep local feedback
    // immediate. Hydration merges those edits over stored values, never defaults.
    const waiting = !this.loaded || !this.storeRead;
    if (waiting) this.waitingUpdates++;
    const ready = waiting ? this.load() : undefined;
    if (patch.studioOpened) patch = { ...patch, studioOpened: readStudioOpened(patch.studioOpened) };
    // The native store owns the complete map; recovery only needs entries that
    // changed. Do not copy every other account/view into each checkpoint.
    const edits = patch.viewerWorkspaces ? { ...patch, viewerWorkspaces: Object.fromEntries(
      Object.entries(patch.viewerWorkspaces).filter(([key, value]) => this.viewerWorkspaces[key] !== value),
    ) } : patch;
    Object.assign(this, patch);
    if (patch.theme) applyTheme(this.effectiveTheme);
    this.pending = mergeEdits(this.pending, edits);
    this.edit++;
    this.journal();
    if (ready) await ready;
    if (waiting) this.waitingUpdates--;
    await this.persist(keysOnly ? Object.keys(patch) as (keyof SettingsData)[] : undefined);
  }

  private journal() {
    try {
      if (Object.keys(this.pending).length) localStorage.setItem(PENDING_KEY, JSON.stringify({ version: 1, patch: this.pending }));
      else localStorage.removeItem(PENDING_KEY);
    } catch { /* Private mode may deny the recovery journal too. */ }
  }

  /** Lifecycle handlers synchronously checkpoint first; they cannot await IPC. */
  flush(): Promise<void> {
    this.journal();
    return this.saves;
  }

  private async persist(keys?: (keyof SettingsData)[]) {
    // An unreadable native file may still contain valid settings. Keep edits in
    // the journal and retry reading on the next edit instead of replacing it.
    if (!this.storeRead) return;
    // Pin clicks and layout changes can overlap. Keep durable snapshots in edit order.
    const snapshot = this.snapshot();
    // A preceding native write may have failed. A later successful field save
    // must include every outstanding edit before retiring the journal.
    if (keys) keys = [...new Set([...keys, ...Object.keys(this.pending) as (keyof SettingsData)[]])];
    const edit = this.edit;
    const saving = this.saves.catch(() => {}).then(() => this.backend.write(snapshot, keys)).then(saved => {
      if (saved !== false && edit === this.edit) { this.pending = {}; this.journal(); }
    });
    this.saves = saving;
    await saving;
  }

  snapshot(): SettingsData {
    return {
      mode: this.mode,
      serverUrl: this.storedServerUrl,
      dataRoot: this.dataRoot,
      devServicePath: this.devServicePath,
      pgBin: this.pgBin,
      studioOpened: $state.snapshot(this.studioOpened),
      studioPath: this.studioPath,
      studioCheckout: this.studioCheckout,
      theme: this.theme,
      themeChosen: this.themeChosen,
      lastTab: this.lastTab,
      homeSections: $state.snapshot(this.homeSections),
      homePins: $state.snapshot(this.homePins),
      viewerWorkspaces: $state.snapshot(this.viewerWorkspaces),
      reviewScope: this.reviewScope,
      reviewSplit: this.reviewSplit,
      reviewPlucked: this.reviewPlucked,
      reviewDataWidth: this.reviewDataWidth,
      reviewDockSolo: this.reviewDockSolo,
      reviewDockSplit: this.reviewDockSplit,
      reviewInset: this.reviewInset ? { ...this.reviewInset } : null,
      lastSeenVersion: this.lastSeenVersion,
      savedUpdateVersion: this.savedUpdateVersion,
      savedUpdateNotes: this.savedUpdateNotes,
      updateAuto: this.updateAuto,
      updateLastCheck: this.updateLastCheck,
    };
  }
}

export const settings = new Settings();

/** Keep the newest 200 valid opener timestamps, including when loading older settings. */
export function readStudioOpened(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, at]) => /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/.test(id)
    && typeof at === 'string' && Number.isFinite(Date.parse(at)))
    .sort((a, b) => Date.parse(b[1] as string) - Date.parse(a[1] as string)).slice(0, 200));
}
