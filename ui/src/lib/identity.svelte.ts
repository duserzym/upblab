import { labRightsFeed, type LabRight } from './tims-labs';
// One identity (plan decision 5): the shell signs in to UPbDB once and
// gives the bearer token to the module tabs through @lab/bridge `token()`.
//
//   desktop  the token lives in the OS keychain and in Rust (src-tauri/src/auth.rs);
//            this page only learns the account. Sign in… opens UPbDB's own
//            page in the system browser (<server>/app/#/connect?app=upblab&
//            callback=upbdb://auth/callback&state=…), which offers every method
//            the server has (ORCID, Google, GitHub, password, ORCID sign-up);
//            the OS hands upbdb://auth/callback?code=…&state=… back to the
//            shell, which checks state and exchanges the one-time code at
//            /v1/auth/exchange. (Password and per-provider paths remain for
//            the web shell and the first-run wizard.)
//   web      (/desk/, same origin as UPbDB) the token is kept in this
//            tab's sessionStorage and handed to module iframes by the frame host.
//
// Module tabs reload when the account changes (`revision`), so they pick up
// the new token, or their own sign-in screen after a sign-out.

import { abortable } from './abortable';
import { clearLaserSupport } from './laser-support';
import { clearCommonPbRunCache } from './common-pb-api';
import { grainImages } from './tims-grain-image-cache';
import { oversight, WriteError } from './oversight.svelte';
import { connectivity } from './connectivity.svelte';
import { SHELL_EVENTS } from '@lab/bridge';
import { serverMessage, statusSentence, apiReplyMessage, ApiReadError } from './server-error';
import {
  desktopAuth,
  isDesktop,
  logInfo,
  logWarn,
  openExternal,
  type Account,
  type ApiReply,
  type AuthState,
  type AuthTarget,
} from './platform';

/** Where UPbDB sends the browser back to after ORCID or Google. */
export const CALLBACK_URL = 'upbdb://auth/callback';

/** A module's `notify()` of one of these signs the shell out. */
export const SIGN_OUT_EVENTS: readonly string[] = [SHELL_EVENTS.signedOut, 'upbdb.auth.signed-out'];

/** How long a browser sign-in may take before its callback is refused. */
const PENDING_MS = 10 * 60_000;

/** 'browser': UPbDB's own sign-in page (#/connect), which offers every method the server has. */
export type Provider = 'orcid' | 'google' | 'browser';

function providerName(p: Provider): string {
  return p === 'orcid' ? 'ORCID' : p === 'google' ? 'Google' : 'UPbDB';
}

function randomState(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface Providers {
  password_registration: boolean;
  orcid: boolean;
  google: boolean;
  google_domains: string[];
}

interface Backend {
  restore(t: AuthTarget): Promise<AuthState>;
  login(t: AuthTarget, username: string, password: string): Promise<AuthState>;
  exchange(t: AuthTarget, code: string): Promise<AuthState>;
  logout(t: AuthTarget): Promise<AuthState>;
  handoff(t: AuthTarget, onBehalf?: boolean): Promise<string>;
  write<T>(t: AuthTarget, path: string, method: string, body: unknown, onBehalf: boolean, idempotencyKey?: string): Promise<ApiReply<T>>;
  readPost<T>(t: AuthTarget, path: string, body: unknown): Promise<ApiReply<T>>;
  get<T>(t: AuthTarget, path: string, signal?: AbortSignal): Promise<ApiReply<T>>;
  /** Web only: the token for module iframes. */
  token(t: AuthTarget): string | null;
}

const SIGNED_OUT: AuthState = { signedIn: false, account: null, offline: false };

function endpoint(t: AuthTarget, path: string): string {
  return t.server.replace(/\/+$/, '') + path;
}

const storageKey = (t: AuthTarget) => `upbstudio.token:${t.key}`;

function readToken(t: AuthTarget): string | null {
  try {
    return sessionStorage.getItem(storageKey(t));
  } catch {
    return null;
  }
}

function writeToken(t: AuthTarget, token: string | null) {
  try {
    if (token) sessionStorage.setItem(storageKey(t), token);
    else sessionStorage.removeItem(storageKey(t));
  } catch {
    /* storage blocked: the sign-in lasts for this page only */
  }
}

async function json(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Browser reads use a connect timeout, then a timeout only while no bytes arrive. */
async function apiRequest(t: AuthTarget, path: string, init: RequestInit): Promise<{ response: Response; body: unknown; error?: string }> {
  const controller = new AbortController();
  const cancel = () => controller.abort(init.signal?.reason);
  init.signal?.addEventListener('abort', cancel, { once: true });
  if (init.signal?.aborted) cancel();
  let timer = setTimeout(() => controller.abort(), 4000);
  const stalled = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), 30_000); };
  try {
    const response = await fetch(endpoint(t, path), { ...init, signal: controller.signal });
    stalled();
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let text = '';
    if (reader) {
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          stalled(); text += decoder.decode(chunk.value, { stream: true });
        }
        text += decoder.decode();
      } finally { reader.releaseLock(); }
    }
    if (!text) return { response, body: null };
    try { return { response, body: JSON.parse(text) }; }
    catch {
      const excerpt = /bearer|token|password|code["' ]*[:=]/i.test(text) ? '[reply omitted because it may contain credentials]'
        : text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, 200);
      return { response, body: null, error: `Server returned ${response.status}: ${excerpt || 'Empty reply; expected JSON.'}` };
    }
  } finally { clearTimeout(timer); init.signal?.removeEventListener('abort', cancel); }
}

function detail(body: unknown, status: number): string {
  return serverMessage(body, status);
}

function offlineCopy(res: Response): string | undefined {
  return res.headers.get('X-UPbDB-Offline-Copy')?.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 200) || undefined;
}
const memory = new Map<string, string>();
const webReads = new Map<string, { etag: string; reply: ApiReply<unknown>; asOf: string }>();

/** Web delivery: fetch from the shell page, same origin as UPbDB at /desk/. */
const webBackend: Backend = {
  async restore(t) {
    const token = readToken(t) ?? memory.get(t.key) ?? null;
    if (!token) return SIGNED_OUT;
    try {
      const res = await fetch(endpoint(t, '/v1/accounts/me'), { headers: { Authorization: `Bearer ${token}` } });
      if (res.status === 401) {
        writeToken(t, null);
        return { ...SIGNED_OUT, error: 'Your sign-in expired; please sign in again' };
      }
      if (!res.ok) return { signedIn: true, account: null, offline: true, error: statusSentence(res.status) };
      return { signedIn: true, account: (await res.json()) as Account, offline: false, offlineCopy: offlineCopy(res) };
    } catch (err) {
      return { signedIn: true, account: null, offline: true, error: String(err) };
    }
  },
  async login(t, username, password) {
    return adopt(t, await fetch(endpoint(t, '/v1/auth/login'), post({ username, password })));
  },
  async exchange(t, code) {
    return adopt(t, await fetch(endpoint(t, '/v1/auth/exchange'), post({ code })));
  },
  async logout(t) {
    const token = readToken(t);
    writeToken(t, null);
    memory.delete(t.key);
    if (token) {
      await fetch(endpoint(t, '/v1/auth/logout'), { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    return SIGNED_OUT;
  },
  async handoff(t, onBehalf = false) {
    const token = readToken(t);
    if (!token) throw new Error('not signed in');
    const req = post({});
    req.headers.Authorization = `Bearer ${token}`;
    if (onBehalf) req.headers['X-UPbDB-Oversight'] = 'on-behalf';
    const res = await fetch(endpoint(t, '/v1/auth/handoff'), req);
    const body = (await json(res)) as { code?: string } | null;
    if (!res.ok || !body?.code) throw new WriteError(res.status, body, `Server returned ${res.status}: ${detail(body, res.status)}`);
    return body.code;
  },
  async get<T>(t: AuthTarget, path: string, signal?: AbortSignal) {
    const token = readToken(t);
    const key = JSON.stringify([t, token, path]), saved = webReads.get(key);
    try {
      const { response: res, body, error } = await apiRequest(t, path, {
        signal, headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(saved ? { 'If-None-Match': saved.etag } : {}) },
      });
      if (res.status === 304 && saved) return saved.reply as ApiReply<T>;
      if (res.status >= 500 && saved && token === readToken(t)) return { ...saved.reply, cached: { asOf: saved.asOf, reason: 'server_error', detail: error ?? statusSentence(res.status) } } as ApiReply<T>;
      const reply = { offlineCopy: offlineCopy(res), status: res.status, body: body as T, error, nextCursor: res.headers.get('X-Next-Cursor') ?? undefined };
      const etag = res.headers.get('ETag');
      if (res.ok && !error && etag && token === readToken(t)) {
        if (webReads.size >= 1000) webReads.delete(webReads.keys().next().value!);
        webReads.set(key, { etag, reply, asOf: new Date().toISOString() });
      }
      return reply;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (saved && token === readToken(t)) return { ...saved.reply, cached: { asOf: saved.asOf, reason: 'unreachable', detail: String(error) } } as ApiReply<T>;
      throw error;
    }
  },
  async readPost<T>(t: AuthTarget, path: string, selection: unknown) {
    const token = readToken(t), serialized = JSON.stringify(selection);
    const key = JSON.stringify([t, token, 'POST', path, serialized]), saved = webReads.get(key);
    const {response:res,body,error} = await apiRequest(t,path,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{ }),...(saved?{'If-None-Match':saved.etag}:{})},body:serialized});
    if(res.status===304&&saved)return saved.reply as ApiReply<T>;
    const reply = {status:res.status,body:body as T,error,offlineCopy:offlineCopy(res)};
    const etag=res.headers.get('ETag');
    if(res.ok&&!error&&etag&&token===readToken(t)){if(webReads.size>=1000)webReads.delete(webReads.keys().next().value!);webReads.set(key,{etag,reply,asOf:new Date().toISOString()});}
    return reply;
  },
  async write<T>(t: AuthTarget, path: string, method: string, body: unknown, onBehalf: boolean, idempotencyKey?: string) {
    const token = readToken(t);
    const { response: res, body: replyBody, error } = await apiRequest(t, path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(onBehalf ? { 'X-UPbDB-Oversight': 'on-behalf' } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: replyBody as T, error, retryAfter: res.headers.get('Retry-After') ?? undefined };
  },
  token: (t) => readToken(t) ?? memory.get(t.key) ?? null,
};

function post(body: unknown): RequestInit & { headers: Record<string, string> } {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

async function adopt(t: AuthTarget, res: Response): Promise<AuthState> {
  const body = (await json(res)) as { token?: string; account?: Account } | null;
  if (!res.ok || !body?.token) throw new Error(detail(body, res.status));
  writeToken(t, body.token);
  memory.set(t.key, body.token);
  return { signedIn: true, account: body.account ?? null, offline: false, offlineCopy: offlineCopy(res) };
}

const desktopBackend: Backend = { ...desktopAuth, token: () => null };

/** UPbDB's sign-in error slugs (accounts/api.py, oidc.py), in words. */
export function providerError(slug: string, provider: Provider): string {
  const name = providerName(provider);
  const known: Record<string, string> = {
    cancelled: 'Sign-in was cancelled in the browser.',
    orcid_required: 'No UPbDB account uses that sign-in yet. Create your account with ORCID on the sign-in page, then link Google or GitHub on your Account page.',
    provider_unavailable: `${name} sign-in is not set up on this server.`,
    provider_unreachable: `${name} could not be reached from the server; try again later.`,
    state_mismatch: 'The sign-in took too long or was started twice; please try again.',
    token_exchange_failed: `${name} did not confirm the sign-in; please try again.`,
    bad_id_token: `${name}'s answer could not be verified; please try again.`,
    email_unverified: 'Google has not verified this email address.',
    identity_in_use: `That ${name} account is already linked to another UPbDB account.`,
    account_disabled: 'This UPbDB account is disabled; ask a lab administrator.',
    registration_closed: `No UPbDB account is linked to that ${name} account, and this server does not create accounts on sign-in; ask a lab administrator, or sign in with your password and link ${name} under Account.`,
  };
  if (known[slug]) return known[slug];
  if (/_access_denied$/.test(slug)) return `${name} sign-in was cancelled.`;
  return `${name} sign-in failed (${slug}).`;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

class Identity {
  state = $state<AuthState>(SIGNED_OUT);
  /** The server the shell currently signs in to; null until known. */
  target = $state<AuthTarget | null>(null);
  checking = $state(false);
  /** The sign-in dialog is open. */
  dialog = $state(false);
  /** Last sign-in problem, for the dialog. */
  error = $state('');
  /** A browser sign-in the shell started, waiting for its callback. */
  pending = $state<{ provider: Provider; at: number; state?: string } | null>(null);
  /** Bumped whenever the account changes; module tabs reload on it. */
  revision = $state(0);
  /** Successful token renewal, including signing in again as the same account. */
  authentication = $state(0);
  private backend: Backend = isDesktop ? desktopBackend : webBackend;
  private restoring: string | null = null;

  constructor() {
    let scope = '';
    oversight.subscribe(() => {
      const next = oversight.viewAs?.username ?? '';
      if (next === scope) return;
      scope = next; this.revision++;
      webReads.clear(); grainImages.clear(); clearCommonPbRunCache();
    });
  }

  get signedIn(): boolean {
    return this.state.signedIn;
  }

  get account(): Account | null {
    return this.state.account;
  }

  /** What the tab bar shows. */
  get label(): string {
    const a = this.state.account;
    if (a) return a.display_name || a.username || 'Signed in';
    return this.state.signedIn ? 'Signed in' : '';
  }

  private changed(next: AuthState) {
    const before = this.state;
    this.state = next;
    const who = (s: AuthState) => (s.signedIn ? (s.account?.username ?? '?') : '');
    if (before.signedIn !== next.signedIn || (next.account && who(before) !== who(next))) {
      oversight.reset(); webReads.clear(); grainImages.clear(); clearLaserSupport(); clearCommonPbRunCache();
      const copy = connectivity.offlineCopy;
      connectivity.reset(); connectivity.offlineCopy = copy; this.revision += 1;
    }
    if (next.signedIn && !next.offline) connectivity.offlineCopy = next.offlineCopy ?? null;
    else if (next.offlineCopy) connectivity.offlineCopy = next.offlineCopy;
  }

  /** Read the stored sign-in for `target` (called when the server changes). */
  async restore(target: AuthTarget) {
    const id = `${target.key} ${target.server}`;
    if (this.restoring === id) return;
    this.restoring = id;
    const switched = this.target?.key !== target.key || this.target?.server !== target.server;
    if (switched) { clearLaserSupport(); connectivity.reset(); this.changed(SIGNED_OUT); }
    this.target = target;
    this.checking = true;
    try {
      const next = await this.backend.restore(target);
      if (this.restoring !== id) return; // superseded
      this.changed(next);
      if (next.offlineCopy) connectivity.offlineCopy = next.offlineCopy;
      if (next.offline) connectivity.unavailable(next.error);
      else if (next.signedIn) connectivity.report({ status: 200, body: next.account, offlineCopy: next.offlineCopy });
      if (next.error && !next.signedIn) this.error = next.error;
    } catch (err) {
      await logWarn(`[identity] restore failed: ${message(err)}`);
    } finally {
      if (this.restoring === id) this.restoring = null;
      this.checking = false;
    }
  }

  /** Password sign-in. `target` defaults to the current server (the wizard passes the new local one). */
  async login(username: string, password: string, target: AuthTarget | null = this.target): Promise<boolean> {
    if (!target) {
      this.error = 'No UPbDB server is configured yet.';
      return false;
    }
    this.error = '';
    try {
      const next = await this.backend.login(target, username.trim(), password);
      if (this.target?.server !== target.server || this.target?.key !== target.key) { clearLaserSupport(); connectivity.reset(); }
      this.target = target;
      this.changed(next);
      if (next.signedIn) this.authentication++;
      await logInfo(`[identity] signed in to ${target.server} as ${next.account?.username ?? username.trim()}`);
      return true;
    } catch (err) {
      this.error = message(err);
      return false;
    }
  }

  /** Which sign-in methods the server offers (GET /v1/auth/providers, no auth). */
  async providers(): Promise<Providers | null> {
    if (!this.target) return null;
    try {
      const r = await this.backend.get<Providers>(this.target, '/v1/auth/providers');
      return r.status === 200 ? r.body : null;
    } catch {
      return null;
    }
  }

  /** ORCID or Google: the system browser, back through upbdb://auth/callback. */
  async beginProvider(provider: Provider) {
    if (!this.target) return;
    this.error = '';
    const url = `${endpoint(this.target, `/v1/auth/${provider}/start`)}?next=${encodeURIComponent(CALLBACK_URL)}`;
    this.pending = { provider, at: Date.now() };
    await openExternal(url);
  }

  /**
   * UPbDB's own sign-in page in the system browser (#/connect): ORCID, Google,
   * GitHub, a password or ORCID sign-up, whatever the server offers. After the
   * person confirms, the page sends the browser to upbdb://auth/callback with a
   * single-use code and this sign-in's state.
   */
  async beginBrowser() {
    if (!this.target) return;
    this.error = '';
    const state = randomState();
    const base = this.target.server.replace(/\/+$/, '');
    const url = `${base}/app/#/connect?app=upblab&callback=${encodeURIComponent(CALLBACK_URL)}&state=${state}`;
    this.pending = { provider: 'browser', at: Date.now(), state };
    await openExternal(url);
  }

  /**
   * The OS handed us upbdb://auth/callback?code=…. Only a sign-in this
   * shell started is completed, so a link from elsewhere cannot sign the
   * user in to someone else's account.
   */
  async completeProvider(code: string, from: string, state?: string): Promise<{ ok: boolean; outcome: string }> {
    const pending = this.pending;
    if (from !== 'os' && from !== 'you') return { ok: false, outcome: `sign-in callbacks are only accepted from the OS, not ${from}` };
    if (!pending || Date.now() - pending.at > PENDING_MS) return { ok: false, outcome: 'no browser sign-in was started here' };
    if (pending.state && pending.state !== state) return { ok: false, outcome: 'sign-in callback for a different sign-in (state does not match)' };
    if (!this.target) return { ok: false, outcome: 'no server configured' };
    this.pending = null;
    try {
      const next = await this.backend.exchange(this.target, code);
      this.changed(next);
      if (next.signedIn) this.authentication++;
      this.error = '';
      this.dialog = false;
      return { ok: true, outcome: `signed in${pending.provider === 'browser' ? ' in the browser' : ` with ${providerName(pending.provider)}`} as ${next.account?.username ?? '?'}` };
    } catch (err) {
      this.error = message(err);
      this.dialog = true;
      return { ok: false, outcome: `sign-in failed: ${this.error}` };
    }
  }

  /** upbdb://auth/callback?error=<slug>: show why, if this shell started that sign-in. */
  failProvider(error: string, from: string, state?: string): { ok: boolean; outcome: string } {
    const pending = this.pending;
    if (from !== 'os' && from !== 'you') return { ok: false, outcome: `sign-in callbacks are only accepted from the OS, not ${from}` };
    if (!pending || Date.now() - pending.at > PENDING_MS) return { ok: false, outcome: 'no browser sign-in was started here' };
    if (pending.state && pending.state !== state) return { ok: false, outcome: 'sign-in callback for a different sign-in (state does not match)' };
    this.pending = null;
    this.error = providerError(error, pending.provider);
    this.dialog = true;
    return { ok: false, outcome: `${providerName(pending.provider)} sign-in failed: ${error}` };
  }

  async logout(reason = 'you') {
    if (!this.target) return;
    try {
      this.changed(await this.backend.logout(this.target));
      await logInfo(`[identity] signed out of ${this.target.server} (${reason})`);
    } catch (err) {
      await logWarn(`[identity] sign-out failed: ${message(err)}`);
    }
  }

  /** A one-time code for UPbRPy Studio (POST /v1/auth/handoff); null when signed out. */
  async handoff(): Promise<string | null> {
    if (!this.target || !this.state.signedIn) return null;
    oversight.assertWritable();
    const target = this.target, revision = this.revision;
    return oversight.write(onBehalf => this.backend.handoff(target, onBehalf), () => target === this.target && revision === this.revision);
  }

  /** GET a UPbDB read endpoint as the signed-in account. */
  async get<T>(path: string, options?: { optional?: boolean; signal?: AbortSignal }): Promise<ApiReply<T>> {
    if (!this.target) throw new Error('No UPbDB server is configured yet.');
    const target = this.target, revision = this.revision;
    const labRequest = /^\/v1\/labs(?:\?|$)/.test(path) && !oversight.viewAs ? ++labRightsFeed.sequence : 0;
    let reply: ApiReply<T>;
    options?.signal?.throwIfAborted();
    try { reply = await abortable(options?.signal
      ? this.backend.get<T>(target, oversight.readPath(path), options.signal)
      : this.backend.get<T>(target, oversight.readPath(path)), options?.signal); }
    catch (err) {
      if (options?.signal?.aborted) throw err;
      if (this.target?.server === target.server && this.target?.key === target.key && revision === this.revision)
        connectivity.unavailable(message(err));
      throw err;
    }
    if (this.target?.server === target.server && this.target?.key === target.key && revision === this.revision) {
      // An unsupported or refused optional feature does not establish recovery
      // from cached reads. Otherwise merely opening it can release queued edits.
      if (!options?.optional || reply.status === 200 && !reply.error) connectivity.report(reply);
      if (!reply.cached && reply.status === 200 && path === '/v1/accounts/me' && !oversight.viewAs)
        this.changed({ signedIn: this.signedIn, account: reply.body as Account, offline: false, offlineCopy: reply.offlineCopy });
    }
    if (revision !== this.revision || target !== this.target) throw new Error('The account or view changed during the request.');
    // A proxy can return HTML even with status 200. All read consumers must
    // see that diagnostic before treating the body as endpoint data.
    if (reply.status === 403 && !oversight.viewAs) labRightsFeed.forbidden?.(!labRequest);
    if (reply.error) throw new ApiReadError(reply.status, reply.body, reply.error);
    if (labRequest && !reply.cached && !reply.offlineCopy && reply.status === 200 && Array.isArray(reply.body))
      labRightsFeed.receive?.(reply.body as LabRight[], !new URLSearchParams(path.split('?')[1]).has('after'), labRequest);
    return reply;
  }

  /** Strict allowlist for the server's bounded read-only POST. Never a mutation. */
  async readPost<T>(path: '/v1/tims/reduction/date-revisions/details', body: {ids: string[]}): Promise<ApiReply<T>> {
    if (path !== '/v1/tims/reduction/date-revisions/details' || !body.ids.length || body.ids.length > 200) throw new Error('Invalid bulk read.');
    if (!this.target || !this.signedIn) throw new Error('Sign in to read stored results.');
    const target = this.target, revision = this.revision;
    const reply = await this.backend.readPost<T>(target, oversight.readPath(path), {ids:[...body.ids]});
    if (revision !== this.revision || target !== this.target) throw new Error('The account changed during the bulk read.');
    if (reply.status === 403 && !oversight.viewAs) labRightsFeed.forbidden?.(true);
    if (reply.error) throw new ApiReadError(reply.status, reply.body, reply.error);
    return reply;
  }

  /** All data writes share one per-operation oversight guard. */
  async write<T>(path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown, options?: { idempotencyKey?: string }): Promise<ApiReply<T>> {
    oversight.assertWritable(path);
    const idempotencyKey = options?.idempotencyKey;
    if (idempotencyKey !== undefined && !/^[!-~]{1,255}$/.test(idempotencyKey)) throw new Error('Idempotency-Key must be 1–255 printable ASCII characters without whitespace.');
    if (!this.target || !this.signedIn) throw new Error('Sign in to make changes.');
    const target = this.target, revision = this.revision;
    const payload = body === undefined ? undefined : structuredClone(body);
    return oversight.write(async onBehalf => {
      const reply = await this.backend.write<T>(target, path, method, payload, onBehalf, idempotencyKey);
      if (reply.status === 403 && target === this.target && revision === this.revision) labRightsFeed.forbidden?.(true);
      if (reply.status < 200 || reply.status >= 300 || reply.error) throw new WriteError(reply.status, reply.body, apiReplyMessage(reply), reply.retryAfter);
      return reply;
    }, () => target === this.target && revision === this.revision);
  }

  /** Raw bytes use a separate bounded transport; JSON writes never encode evidence. */
  async uploadChunk(upload: string, bytes: Uint8Array, range?: string): Promise<ApiReply<{blob_id?:string;received_bytes?:number;sha256?:string;size_bytes?:number}>> {
    const path = `/v1/tims/reduction/uploads/${upload}/bytes`;
    oversight.assertWritable(path);
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(upload) || bytes.length > 8*1024*1024) throw new Error('Invalid upload chunk.');
    if (!this.target || !this.signedIn) throw new Error('Sign in to upload TIMS files.');
    const target = this.target, revision = this.revision;
    return oversight.write(async onBehalf => {
      let reply: ApiReply<{blob_id?:string;received_bytes?:number;sha256?:string;size_bytes?:number}>;
      if (isDesktop) {
        const { invoke } = await import('@tauri-apps/api/core');
        reply = await invoke('api_upload_chunk', {target,upload,bytes:Array.from(bytes),range:range ?? null,onBehalf});
      } else {
        // XHR progress rearms a stall timer during upload and download.
        reply = await new Promise((resolve,reject) => {
          const xhr = new XMLHttpRequest();
          let timer: ReturnType<typeof setTimeout>;
          const arm = (milliseconds=30_000) => { clearTimeout(timer); timer=setTimeout(()=>xhr.abort(),milliseconds); };
          xhr.open('PUT',endpoint(target,path)); xhr.setRequestHeader('Content-Type','application/octet-stream');
          const token = this.frameToken(); if(token)xhr.setRequestHeader('Authorization',`Bearer ${token}`);
          if(range)xhr.setRequestHeader('Content-Range',range);
          if(onBehalf)xhr.setRequestHeader('X-UPbDB-Oversight','on-behalf');
          xhr.upload.onprogress=()=>arm(); xhr.onprogress=()=>arm();
          xhr.onload=()=>{clearTimeout(timer);let body;try{body=JSON.parse(xhr.responseText);}catch{reject(new Error(`Server returned ${xhr.status}: ${xhr.responseText.slice(0,200)}`));return;}resolve({status:xhr.status,body});};
          xhr.onerror=xhr.onabort=()=>{clearTimeout(timer);reject(new Error('Upload connection stalled or failed. Retry to resume.'));};
          // Copy just this chunk, including subarray offsets. WebKit exposes Blob
          // request bodies as null to interception; ArrayBuffer keeps raw bytes available.
          arm(4_000); xhr.send(new Uint8Array(bytes).buffer);
        });
      }
      if (revision !== this.revision || target !== this.target) throw new Error('The account changed during upload.');
      if (reply.status === 403) labRightsFeed.forbidden?.(true);
      if (![200,201,308].includes(reply.status) || reply.error) throw new WriteError(reply.status,reply.body,apiReplyMessage(reply));
      return reply;
    }, () => target === this.target && revision === this.revision);
  }

  /** Web delivery: what the frame host gives module iframes for `token()`. */
  frameToken(_module?: string): string | null {
    return this.target && this.state.signedIn ? this.backend.token(this.target) : null;
  }
}

export const identity = new Identity();
