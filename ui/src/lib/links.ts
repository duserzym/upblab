// Link resolution (plan section 4.4). Every cross-module action is a URL; the
// shell maps it to a tab and a route. The OS hands the same URLs over when a
// user clicks one in an email or a notebook (deep-link plugin), and modules
// post them through @lab/bridge.
//
//   upbdb://acquisition/<id>          -> Sessions, /app/acquisitions/<id>
//   upbdb://session/<id>              -> Sessions, /app/sessions/<id>
//   upbdb://sample/<id>               -> Sessions, /app/samples/<id>
//   upbdb://mount/<id>                -> Sessions, /app/mounts/<id> (the mount page with its atlas)
//   upbdb://laser-logs[?path=<file>] -> Sessions, /app/laser-logs
//   upbdb://laser-log/<id>[?tie=1]    -> Sessions, /app/laser-logs/<id>
//   upbdb://ingest?path=<folder>      -> Sessions, /app/ingest?path=<folder> (desktop: the ingest dialog)
//   upbdb://search?label=<label>      -> Sessions, /app/search?label=<label>
//   upbdb://data-model[/<table>[/<column>]] -> Sessions, /app/data-model[/…] (UPbDB's Data Model tab)
//   upbdb://method-code/<CODE>        -> Sessions, /app/method-codes/<CODE> (UPbDB's Method Codes tab)
//   grainatlas://project/<id>             -> standalone or hosted grainatlas
//   grainatlas://project/<id>/spot/<id>   -> standalone or hosted grainatlas, with spot
//   upbr://session/<id>?server=&code=     -> launch UPbRPy Studio in database mode (docs/WORKFLOW.md 4)
//   upbr://run/<id>?server=               -> launch Studio on the project of that reduction run
//   upbdb://auth/callback?code=…&state=… -> finish the shell's browser sign-in
//   https://… and http://…                -> system browser
//
// Anything else is refused; the caller logs the refusal.

export type TabId = 'home' | 'sessions' | 'review' | 'compile' | 'reduce' | 'people';
export type ModuleTab = 'images' | 'sessions' | 'people';

export const SCHEMES = ['upbdb', 'grainatlas', 'upbr'] as const;

export const moduleLabel = (name: string): string => name === 'upbdb' ? 'UPbDB' : name;
export type Scheme = (typeof SCHEMES)[number];

export type Resolution =
  | { kind: 'tab'; tab: Exclude<ModuleTab, 'images'>; route: string; url: string }
  | { kind: 'studio'; tab: 'reduce'; object: 'session' | 'run' | 'compilation'; id: string; url: string }
  | { kind: 'atlas'; project: string; spot?: string; url: string }
  | { kind: 'tims-batch'; id: string; url: string }
  | { kind: 'compilation'; id: string; url: string }
  | { kind: 'review-run'; id: string; url: string }
  | { kind: 'auth'; code: string; url: string; state?: string }
  | { kind: 'auth-error'; error: string; url: string; state?: string }
  | { kind: 'external'; url: string }
  | { kind: 'refused'; url: string; reason: string };

/** Object ids are UUIDs in practice; accept any URL-safe slug, nothing that could change the route. */
const ID = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/;

function refuse(url: string, reason: string): Resolution {
  return { kind: 'refused', url, reason };
}

/** Split `scheme://a/b/c` into ['a','b','c'], tolerating the trailing slash Windows adds. */
function segments(u: URL): string[] {
  // Non-special schemes parse `upbdb://acquisition/x` as host `acquisition`, path `/x`.
  const raw = [u.host, ...u.pathname.split('/')].filter(Boolean);
  return raw.map((s) => decodeURIComponent(s));
}

export function resolve(input: string): Resolution {
  const url = input.trim();
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return refuse(url, 'not a URL');
  }
  const scheme = u.protocol.replace(/:$/, '').toLowerCase();

  if (scheme === 'https' || scheme === 'http') {
    return { kind: 'external', url: u.href };
  }
  if (!(SCHEMES as readonly string[]).includes(scheme)) {
    return refuse(url, `unknown scheme "${scheme}:"`);
  }
  if (u.username || u.password || u.port) return refuse(url, 'credentials or port in link');

  let parts: string[];
  try {
    parts = segments(u);
  } catch {
    return refuse(url, 'malformed escape in link');
  }
  const bad = parts.find((p, i) => i % 2 === 1 && !ID.test(p));
  if (bad !== undefined) return refuse(url, `invalid id "${bad}"`);
  const [kind, id, sub, subId] = parts;

  switch (scheme as Scheme) {
    case 'upbdb': {
      if (kind === 'auth' && id === 'callback' && parts.length === 2) {
        // UPbDB returns to `<next>#/auth/callback?code=…`; accept the code there or in the query.
        const hashQuery = u.hash.includes('?') ? u.hash.slice(u.hash.indexOf('?') + 1) : '';
        const params = (name: string) => u.searchParams.get(name) ?? new URLSearchParams(hashQuery).get(name);
        const code = params('code');
        const error = params('error');
        // `state` comes back from UPbDB's #/connect page (the Sign in… button).
        const rawState = params('state');
        if (rawState !== null && !/^[A-Za-z0-9_-]{16,128}$/.test(rawState)) return refuse(url, 'sign-in callback with an invalid state');
        const state = rawState ?? undefined;
        if (!code && error) {
          // upbdb://auth/callback?error=<slug>: the browser sign-in failed.
          return /^[A-Za-z0-9._~-]{1,128}$/.test(error) ? { kind: 'auth-error', error, url, ...(state ? { state } : {}) } : refuse(url, 'sign-in callback with an invalid error');
        }
        if (!code || !/^[A-Za-z0-9._~-]{1,512}$/.test(code)) return refuse(url, 'sign-in callback without a valid code');
        return { kind: 'auth', code, url, ...(state ? { state } : {}) };
      }
      // Data model and method code pages: table and column names, and codes, have
      // their own strict shapes (UPbDB docs/data_model_and_method_codes.md).
      if (kind === 'data-model' && parts.length <= 3) {
        const names = parts.slice(1);
        if (names.some((p) => !/^[a-z_][a-z0-9_]{0,62}$/.test(p))) return refuse(url, 'invalid table or column name');
        return { kind: 'tab', tab: 'sessions', route: ['/app/data-model', ...names].join('/'), url };
      }
      if (kind === 'method-code' && parts.length === 2) {
        const code = id.toUpperCase();
        if (!/^[A-Z]{2}(-[A-Z0-9]{1,16}){0,3}$/.test(code)) return refuse(url, 'invalid method code');
        return { kind: 'tab', tab: 'sessions', route: `/app/method-codes/${code}`, url };
      }
      if (kind === 'tims' && id === 'batch' && parts.length === 3 && ID.test(sub)) return { kind: 'tims-batch', id: sub, url };
      if (kind === 'compilation' && parts.length === 2) return {kind:'compilation',id,url};
      if (kind === 'run' && parts.length === 2) return { kind: 'review-run', id, url };
      const routes: Record<string, string> = {
        acquisition: 'acquisitions',
        session: 'sessions',
        sample: 'samples',
        project: 'projects',
        mount: 'mounts',
        'laser-log': 'laser-logs',
      };
      if (parts.length === 2 && kind in routes) {
        const panel = kind === 'laser-log' && u.searchParams.get('tie') === '1' ? '?tie=1' : kind === 'session' && u.searchParams.get('panel') === 'sharing' ? '?panel=sharing' : '';
        return { kind: 'tab', tab: 'sessions', route: `/app/${routes[kind]}/${id}${panel}`, url };
      }
      // Query links: only the one known parameter is passed on, re-encoded.
      const queries: Record<string, string> = { ingest: 'path', search: 'label', 'laser-logs': 'path' };
      if (parts.length === 1 && kind in queries) {
        const name = queries[kind];
        const value = u.searchParams.get(name);
        if (kind === 'laser-logs' && value === null) return { kind: 'tab', tab: 'sessions', route: '/app/laser-logs', url };
        if (!value || value.length > 2048 || /[\u0000-\u001f]/.test(value)) return refuse(url, `${kind} link without a valid ${name}`);
        return { kind: 'tab', tab: 'sessions', route: `/app/${kind}?${name}=${encodeURIComponent(value)}`, url };
      }
      return refuse(url, `unknown UPbDB link "${parts.join('/')}"`);
    }
    case 'grainatlas': {
      if (kind === 'project' && parts.length === 2) {
        return { kind: 'atlas', project: id, url };
      }
      if (kind === 'project' && parts.length === 4 && sub === 'spot') {
        return { kind: 'atlas', project: id, spot: subId, url };
      }
      return refuse(url, `unknown grainatlas link "${parts.join('/')}"`);
    }
    case 'upbr': {
      if ((kind === 'session' || kind === 'run' || kind === 'compilation') && parts.length === 2) {
        const acquisition = u.searchParams.get('acquisition'), via = u.searchParams.get('via');
        if (acquisition !== null && !ID.test(acquisition)) return refuse(url, 'invalid acquisition id');
        if (via !== null && via !== 'upblab') return refuse(url, 'invalid via');
        const clean = new URL(`upbr://${kind}/${id}`);
        for (const key of ['server', 'code', 'acquisition', 'via']) {
          const value = u.searchParams.get(key);
          if (value !== null) clean.searchParams.set(key, value);
        }
        return { kind: 'studio', tab: 'reduce', object: kind, id, url: clean.href };
      }
      return refuse(url, `unknown upbr link "${parts.join('/')}"`);
    }
  }
}

/** Where module builds live for the current delivery. */
export interface ModuleBases {
  /** UPbDB server origin (and optional prefix), e.g. `http://localhost:8000`. */
  server: string;
  /** Directory URL of the grainatlas build: `…/modules/grainatlas/` on desktop, `/atlas/` on the web. */
  atlas: string;
  /** The shell's theme, passed to the module as `?theme=` when it loads (ux-conventions rule 1). */
  theme?: 'light' | 'dark';
}

/** Add `?theme=` (or `&theme=`) before any `#` route. */
export function withTheme(url: string, theme: ModuleBases['theme']): string {
  if (!theme) return url;
  const [head, tail = ''] = url.split(/#(.*)/s);
  const query = head.indexOf('?');
  const path = query < 0 ? head : head.slice(0, query);
  const params = new URLSearchParams(query < 0 ? '' : head.slice(query + 1));
  params.set('theme', theme);
  return `${path}?${params}${url.includes('#') ? `#${tail}` : ''}`;
}

function joinBase(base: string, rest: string): string {
  return base.replace(/\/+$/, '') + '/' + rest.replace(/^\/+/, '');
}

/** Entry URL of a module tab with no particular route. */
export function moduleHome(tab: ModuleTab, bases: ModuleBases): string {
  if (tab === 'people') return moduleUrl(tab, '/app/people', bases);
  if (tab === 'sessions' && !bases.server.trim()) return '';
  return withTheme(tab === 'sessions' ? joinBase(bases.server, '/app/') : joinBase(bases.atlas, 'index.html'), bases.theme);
}

/**
 * Turn a logical route from `resolve` into the concrete URL to load.
 * UPbDB's UI uses hash routing (its ADR-0004), so `/app/acquisitions/x`
 * becomes `<server>/app/#/acquisitions/x`. grainatlas reads its query string.
 */
export function moduleUrl(tab: ModuleTab, route: string, bases: ModuleBases): string {
  // Without a UPbDB server there is no UPbDB page: never fall back to
  // a bare /app/ on the shell's own origin (in development that is the shell).
  if (tab !== 'images' && !bases.server.trim()) return '';
  return withTheme(routeUrl(tab, route, bases), bases.theme);
}

function routeUrl(tab: ModuleTab, route: string, bases: ModuleBases): string {
  if (tab === 'sessions' || tab === 'people') {
    const rest = route.replace(/^\/app\/?/, '');
    return joinBase(bases.server, '/app/') + (rest ? `#/${rest}` : '');
  }
  // grainatlas opens a published project from `<server>/atlas/projects/<id>/`
  // when it is not in its recent list (docs/WORKFLOW.md section 6): pass the server.
  const query = route.replace(/^\/atlas\/?/, '');
  if (query.startsWith('?project=') && bases.server) {
    return joinBase(bases.atlas, 'index.html') + `?server=${encodeURIComponent(bases.server)}&` + query.slice(1);
  }
  return joinBase(bases.atlas, 'index.html') + query;
}

/** Normalise a user-entered server URL: scheme required, no trailing slash, no /app suffix. */
export function normaliseServerUrl(input: string): string | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const path = u.pathname.replace(/\/+$/, '').replace(/\/app$/, '');
  return `${u.protocol}//${u.host}${path}`;
}

/** Navigation identity: theme changes are delivered live, without loading the URL again. */
export function withoutTheme(url: string): string {
  const [head, tail = ''] = url.split(/#(.*)/s);
  const query = head.indexOf('?');
  if (query < 0) return url;
  const params = new URLSearchParams(head.slice(query + 1));
  params.delete('theme');
  const search = params.toString();
  return `${head.slice(0, query)}${search ? `?${search}` : ''}${url.includes('#') ? `#${tail}` : ''}`;
}

/** Reuse the module's configured home, preserving server and theme parameters. */
export function atlasEditorUrl(home: string, project: string, spot?: string | null, grain?: string | null): string {
  const url = new URL(home, location.href);
  url.searchParams.set('project', project);
  url.searchParams.delete('spot'); url.searchParams.delete('grain');
  if (spot) url.searchParams.set('spot', spot);
  else if (grain) url.searchParams.set('grain', grain);
  return url.href;
}

/** Deliver route and oversight scope together, including a queued detail target. */
export function withOversight(url: string, scope: { viewAs: { username: string } | null; filters: Record<string, string> }, filters = false): string {
  if (!url) return url;
  const [head, hash = '/timeline'] = url.split('#');
  const [route, query] = hash.split('?');
  const params = new URLSearchParams(query);
  params.delete('as');
  if (scope.viewAs) params.set('as', scope.viewAs.username);
  if (filters) for (const [key, value] of Object.entries(scope.filters)) {
    if (value) params.set(key, value); else params.delete(key);
  }
  return `${head}#${route}${params.size ? '?' + params : ''}`;
}
