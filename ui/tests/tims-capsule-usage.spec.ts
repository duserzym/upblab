import { expect, test, type Page } from '@playwright/test';
import { batch, fixtures, lab } from './fixtures/tims';
import type { BatchOut, CapsuleOut, ScheduleItem } from '../src/lib/tims-api';
import { expectTimsListFits } from './tims-layout';
import { viewerKey } from '../src/lib/workspace-layout';
import type { CapsuleViewPrefs } from '../src/lib/capsule-layout';

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = []; pageErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
});
test.afterEach(async ({ page }, info) => {
  const errors = pageErrors.get(page) ?? [];
  if (errors.length) await info.attach('Capsule history browser errors', { body: errors.join('\n\n'), contentType: 'text/plain' });
  expect(errors, 'Unhandled capsule history browser errors').toEqual([]);
});

// Invented records only; pages are generated from an index, never lab data.
const sets = [batch.capsule_set,
  { ...batch.capsule_set, id: 'inactive-set', name: 'Fable', code: 'F', active: false },
  { ...batch.capsule_set, id: 'empty-set', name: 'Lumen', code: 'L' }];
const eightSets = [...sets, ...['Aster', 'Birch', 'Cobalt', 'Dune', 'Ember'].map((name, i) => ({ ...batch.capsule_set, id: `invented-set-${i}`, name, code: `T${i}` }))];
const schedule: ScheduleItem[] = [
  { step_id: 'ca-step', method_code: 'SP-TIMS-CA', step_name: 'Chemical abrasion', date: '2026-11-10', capsule_count: 15, minerals: ['zircon'], temperature_c: 190 },
  { step_id: 'diss-step', method_code: 'SP-TIMS-DISS', step_name: 'Dissolution', date: '2026-11-12', capsule_count: 9, minerals: ['zircon'] },
  { step_id: 'diss-step', method_code: 'SP-TIMS-DISS', step_name: 'Dissolution', date: '2026-11-13', capsule_count: 6, minerals: ['zircon', 'apatite'] },
];
const usageSamples = [{ id: 'invented-usage-a', name: 'Invented zircon A' }, { id: 'invented-usage-b', name: 'Invented zircon B' }];
const row = (index: number, set = sets[0].id): BatchOut => ({ ...batch, id: index ? `usage-${index}` : batch.id, capsule_set_id: set, started_on: '2025-01-01', samples: usageSamples, schedule });
const history = (page: Page) => page.getByRole('region', { name: 'Capsule sets', exact: true });
const card = (page: Page, set = 'Krogh K') => history(page).getByRole('article', { name: set, exact: true });
const day = (page: Page, date: string, set?: string) => card(page, set).locator(`button[data-day="${date}"]`);
const latest = '2026-11-25';
const earlier = '2025-11-29';
type Read = { query: URLSearchParams; etag?: string; status: number; ms: number };
async function start(page: Page, options: { total?: number; readOnly?: boolean; legacy?: boolean; theme?: string; catalog?: CapsuleOut[][]; extraLab?: boolean; layoutPrefs?: string } = {}) {
  // Playwright's WebKit interception rejects fulfillment with a 304. Verify
  // conditional headers in both engines and exercise the 304 path in Chromium.
  const revalidatedStatus = page.context().browser()?.browserType().name() === 'webkit' ? 200 : 304;
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00Z'));
  await page.route('**/modules/manifest.json', route => route.fulfill({ json: { modules: [] } }));
  const reads: Read[] = [], details: string[] = [], writes: string[] = [];
  const mutations: { method: string; path: string; body: Record<string, unknown>; key?: string }[] = [];
  const catalogReads: { etag?: string; ms: number }[] = [];
  let writeFailure = false, holdWrites = false, createdCount = 0, catalogVersion = 1;
  const writeReleases: (() => void)[] = [];
  let failure = false, heldEnd = '';
  let catalog = options.catalog ?? [sets];
  const releases: (() => void)[] = [];
  await page.route('**/v1/**', async route => {
    const requestStarted = performance.now();
    const req = route.request(), url = new URL(req.url()), headers: Record<string, string> = {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Accept, Content-Type, If-None-Match, Idempotency-Key, X-UPbDB-Oversight',
      'Access-Control-Expose-Headers': 'ETag, X-Next-Cursor', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (req.method() !== 'GET') {
      writes.push(url.pathname);
      mutations.push({ method: req.method(), path: url.pathname, body: req.postDataJSON(), key: req.headers()['idempotency-key'] });
      if (holdWrites) await new Promise<void>(resolve => writeReleases.push(resolve));
      if (writeFailure) return route.fulfill({ status: 503, headers, json: { detail: 'Invented write outage' } });
      if (url.pathname === '/v1/tims/capsule-sets') {
        const created = { ...batch.capsule_set, ...req.postDataJSON(), id: `created-${++createdCount}` };
        catalog[0] = [...catalog[0], created]; catalogVersion++;
        return route.fulfill({ headers, json: created });
      }
      if (url.pathname.startsWith('/v1/tims/capsule-sets/')) {
        const id = url.pathname.split('/').at(-1);
        catalog = catalog.map(rows => rows.map(row => row.id === id ? { ...row, ...req.postDataJSON() } : row)); catalogVersion++;
        return route.fulfill({ headers, json: catalog.flat().find(row => row.id === id) });
      }
    }
    let body: unknown = fixtures[url.pathname + url.search] ?? fixtures[url.pathname] ?? [], status = 200;
    if (url.pathname.endsWith('/blank-history') || url.pathname.endsWith('/blank-series') || url.pathname === '/v1/tims/capsule-blank-series') body = { items: [] };
    if (url.pathname === '/v1/tims/capsule-sets') {
      catalogReads.push({ etag: req.headers()['if-none-match'], ms: performance.now() - requestStarted });
      headers.ETag = `"catalog-${catalogVersion}"`;
      const index = Number(url.searchParams.get('after') ?? 0);
      body = catalog[index] ?? [];
      if (catalog[index + 1]) headers['X-Next-Cursor'] = String(index + 1);
    }
    if (url.pathname === '/v1/labs') body = [{ id: lab, name: 'Invented lab', my_role: 'member' }, ...(options.extraLab ? [{ id: 'another-lab', name: 'Another invented lab', my_role: 'member' }] : [])];
    if (url.pathname === '/v1/accounts' && url.searchParams.get('view_as') === 'true') body = [{ id: 'viewer', username: 'invented-viewer', display_name: 'Invented viewer' }];
    if (url.pathname === '/v1/tims/batches' && url.searchParams.has('schedule_after')) {
      const begin = Date.now(), query = url.searchParams;
      expect(query.has('capsule_set')).toBe(false);
      expect([lab, ...(options.extraLab ? ['another-lab'] : [])]).toContain(query.get('lab')); expect(query.get('limit')).toBe('200'); expect(query.get('order')).toBe('-started_on');
      expect(query.get('schedule_after')).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(query.get('schedule_before')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (query.get('schedule_before') === heldEnd) await new Promise<void>(resolve => releases.push(resolve));
      const offset = Number(query.get('after') ?? 0), total = options.total ?? 3;
      const inNovember = query.get('schedule_before') === latest;
      body = inNovember ? Array.from({ length: Math.min(200, total - offset) }, (_, n) => row(offset + n)) : [];
      if (inNovember && options.catalog) body = eightSets.map((set, i) => ({ ...row(800 + i, set.id), schedule: [
        { ...schedule[0], date: '2026-11-10', capsule_count: 2 },
        { ...schedule[0], date: '2026-11-11', capsule_count: 5 },
        { ...schedule[0], date: '2026-11-12', capsule_count: 10 },
        { ...schedule[0], date: '2026-11-13', capsule_count: 15 },
      ] }));
      if (inNovember && options.legacy) body = [{ ...row(0), started_on: '2026-11-06', samples: undefined, schedule: undefined }];
      // Real history for a second set, and an off-lab record that must never appear.
      if (inNovember && !options.legacy && !options.total && !options.catalog) (body as BatchOut[]).push(
        { ...row(999, 'inactive-set'), schedule: [{ ...schedule[0], capsule_count: 2 }] },
        { ...row(998), lab_id: 'wrong-lab' });
      if (inNovember && offset + 200 < total) headers['X-Next-Cursor'] = String(offset + 200);
      const tag = `"usage-${query.get('schedule_after')}-${offset}"`;
      headers.ETag = tag;
      if (failure) { status = 503; body = { detail: 'Invented schedule outage' }; }
      else if (req.headers()['if-none-match'] === tag) status = revalidatedStatus;
      reads.push({ query, etag: req.headers()['if-none-match'], status, ms: Date.now() - begin });
    } else if (/^\/v1\/tims\/batches\//.test(url.pathname)) { details.push(url.pathname); body = batch; }
    else if (url.pathname === '/v1/tims/batches') body = [batch];
    await route.fulfill({ status, headers, ...(status === 304 ? {} : { json: body }) });
  });
  await page.addInitScript(({ theme, layoutPrefs, prefsKey }) => {
    if (!sessionStorage.getItem('capsule-usage-initialized')) {
      localStorage.setItem('upbstudio.settings', JSON.stringify({ mode: 'server', lastTab: 'tims', theme, themeChosen: true,
        ...(layoutPrefs === undefined ? {} : { viewerWorkspaces: { [prefsKey]: layoutPrefs } }) }));
      sessionStorage.setItem('capsule-usage-initialized', 'true');
    }
    sessionStorage.setItem('upbstudio.token:http://localhost:8000', 'invented-usage-token');
  }, { theme: options.theme ?? 'light', layoutPrefs: options.layoutPrefs, prefsKey: viewerKey('http://localhost:8000', 'invented-account', 'tims-capsule-sets') });
  await page.goto('./?server=http://localhost:8000');
  if (options.readOnly) await page.getByLabel('View as', { exact: true }).selectOption('invented-viewer');
  await page.getByRole('navigation', { name: 'TIMS sections' }).getByRole('button', { name: 'Capsule sets', exact: true }).click();
  await expect(card(page)).toBeVisible();
  return { reads, details, writes, mutations, catalogReads, writeFail: (value: boolean) => writeFailure = value, holdWrites: () => holdWrites = true, releaseWrites: () => { holdWrites = false; for (const release of writeReleases.splice(0)) release(); }, revalidatedStatus, setCatalog: (next: CapsuleOut[][]) => catalog = next, fail: (value: boolean) => failure = value, hold: (value: string) => heldEnd = value, release: () => { heldEnd = ''; for (const release of releases.splice(0)) release(); } };
}
async function loaded(page: Page) {
  await expect(history(page).getByText('Loading usage…', { exact: true })).toHaveCount(0);
}
const earlierButton = (page: Page) => history(page).getByRole('button', { name: 'Earlier usage period' });
const latestButton = (page: Page) => history(page).getByRole('button', { name: 'Latest', exact: true });

test('shows aligned usage per set, hover and keyboard details, and exact batch/step navigation', async ({ page }) => {
  const state = await start(page); await loaded(page);
  await expect(card(page, 'Fable F')).toHaveCount(0);
  await history(page).getByLabel('Show archived sets').check();
  await expect(history(page).getByRole('article')).toHaveCount(3);
  await expect(history(page).getByRole('combobox', { name: 'Period', exact: true })).toHaveCount(1);
  await expect(history(page).getByRole('group', { name: 'Daily capsule-step records', exact: true })).toHaveCount(1);
  await expect(card(page, 'Lumen L')).toContainText('0 recorded active days');
  await expect(day(page, latest, 'Lumen L')).toHaveAccessibleName(/No recorded activity/);
  await expect(history(page).getByRole('button', { name: /Usage calendar/ })).toHaveCount(0);
  const ca = day(page, '2026-11-10');
  await expect(ca).toHaveAccessibleName(/45 capsule-step records. 3 step entries/);
  await expect(day(page, '2026-11-10', 'Fable F')).toHaveAccessibleName(/2 capsule-step records/);
  await expect(ca).toHaveAttribute('data-level', '4');
  await ca.hover();
  await expect(card(page).locator('.hint')).toContainText('CA 190 °C');
  await ca.focus();
  await ca.press('ArrowRight'); await expect(day(page, '2026-11-17')).toBeFocused();
  await day(page, '2026-11-17').press('ArrowLeft'); await expect(ca).toBeFocused();
  await ca.press('Home'); await expect(day(page, '2025-11-30')).toBeFocused();
  await day(page, '2025-11-30').press('ArrowUp'); await expect(day(page, '2025-11-30')).toBeFocused();
  await day(page, '2025-11-30').press('End'); await expect(day(page, latest)).toBeFocused();
  await day(page, latest).press('ArrowDown'); await expect(day(page, latest)).toBeFocused();
  await ca.focus(); await ca.press('ArrowDown');
  await expect(day(page, '2026-11-11')).toBeFocused();
  await day(page, '2026-11-11').press('ArrowDown');
  await expect(day(page, '2026-11-12')).toBeFocused();
  await day(page, '2026-11-12').press('Enter');
  const detail = card(page).getByRole('region', { name: /Usage on.*November 12/ });
  await expect(detail.getByRole('button', { name: /Z1.*Samples: Invented zircon A, Invented zircon B.*Capsules: 9/ })).toHaveCount(3);
  await expect(detail).toContainText('Step: Dissolution Method: SP-TIMS-DISS');
  await expect(detail).toContainText('Samples: Invented zircon A, Invented zircon B');
  await detail.getByRole('button', { name: 'Close details' }).focus();
  await detail.getByRole('button', { name: 'Close details' }).press('Escape');
  await expect(detail).toHaveCount(0);
  await expect(day(page, '2026-11-12')).toBeFocused();
  await day(page, '2026-11-12').press('Enter');
  expect(state.reads).toHaveLength(1); expect(state.details).toHaveLength(0);
  // A different row replaces the wide detail; empty days stay truthful.
  await day(page, latest, 'Lumen L').click();
  await expect(detail).toHaveCount(0);
  await expect(history(page).locator('.day-detail')).toHaveCount(1);
  await expect(card(page, 'Lumen L').locator('.day-detail')).toContainText('No recorded activity');
  await day(page, '2026-11-12').click();
  await history(page).getByRole('button', { name: 'Edit capsule set Krogh K' }).click();
  await expect(history(page).getByRole('region', { name: 'Capsule set editor' }).getByRole('button', { name: 'History', exact: true })).toBeVisible();
  await history(page).getByRole('button', { name: 'Close set', exact: true }).click();
  await expect(history(page).getByRole('button', { name: 'Edit capsule set Krogh K' })).toBeFocused();
  await detail.getByRole('button', { name: /Z1.*Samples: Invented zircon A, Invented zircon B.*Capsules: 9/ }).first().click();
  await expect(page.getByRole('group', { name: 'Choose a batch step' }).getByRole('button', { name: /Dissolution/ })).toHaveAttribute('aria-pressed', 'true');
  expect(state.details).toContain(`/v1/tims/batches/${batch.id}`); expect(state.writes).toHaveLength(0);
});

test('read-only viewers can show archived sets; one shared period revalidates by ETag', async ({ page }) => {
  const state = await start(page, { readOnly: true }); await loaded(page);
  await expect(card(page, 'Fable F')).toHaveCount(0);
  await history(page).getByLabel('Show archived sets').check();
  await expect(history(page).getByRole('button', { name: 'New capsule set', exact: true })).toBeDisabled();
  await expect(card(page, 'Fable F')).toContainText('Archived');
  expect(state.reads).toHaveLength(1);
  await earlierButton(page).click(); await loaded(page);
  await expect(card(page)).toContainText('0 recorded active days');
  await latestButton(page).click(); await expect(card(page)).toContainText('3 recorded active days');
  expect(state.reads.at(-1)).toMatchObject({ status: state.revalidatedStatus, etag: '"usage-2025-11-30-0"' });
  expect(state.writes).toHaveLength(0); expect(state.details).toHaveLength(0);
});

test('range changes, failures and late replies never replace the visible history', async ({ page }) => {
  const state = await start(page); await loaded(page);
  state.hold(earlier); await earlierButton(page).click();
  await expect(history(page).getByText('Loading usage…', { exact: true })).toBeVisible();
  await latestButton(page).click(); await expect(card(page)).toContainText('3 recorded active days');
  const lateReply = page.waitForResponse(response => new URL(response.url()).searchParams.get('schedule_before') === earlier);
  state.release(); await lateReply;
  await expect(day(page, '2026-11-10')).toHaveAttribute('data-level', '4');
  state.fail(true); await history(page).getByLabel('Period', { exact: true }).selectOption('13');
  await expect(history(page).getByText(/503.*Invented schedule outage/)).toBeVisible();
  state.fail(false); await history(page).getByRole('button', { name: 'Retry usage' }).click();
  await expect(card(page)).toContainText('3 recorded active days');
  expect(state.reads.at(-1)!.query.get('schedule_after')).toBe('2026-08-30');
  await page.getByRole('navigation', { name: 'TIMS sections' }).getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(card(page)).not.toBeVisible();
  expect(state.details).toHaveLength(0);
});

test('account changes discard late replies and use a new ETag scope', async ({ page }) => {
  const state = await start(page); await loaded(page);
  state.hold(earlier); await earlierButton(page).click();
  await expect(history(page).getByText('Loading usage…', { exact: true })).toBeVisible();
  await page.getByLabel('View as', { exact: true }).selectOption('invented-viewer');
  // The account scope remounts this screen at its default latest period.
  await expect(card(page)).toContainText('3 recorded active days');
  const lateReply = page.waitForResponse(response => new URL(response.url()).searchParams.get('schedule_before') === earlier);
  state.release(); await lateReply;
  const scoped = state.reads.find(read => read.query.get('as') === 'invented-viewer' && read.query.get('schedule_before') === latest);
  expect(scoped?.etag).toBeUndefined(); expect(scoped?.status).toBe(200);
  expect(state.details).toHaveLength(0); expect(state.writes).toHaveLength(0);
});

test('legacy records show only a striped batch start, never inferred capsule counts', async ({ page }) => {
  const state = await start(page, { legacy: true }); await loaded(page);
  await expect(history(page)).toContainText('Striped days mark batch starts');
  const marker = day(page, '2026-11-06');
  await expect(marker).toHaveAttribute('data-level', 'legacy');
  await expect(marker).toHaveAccessibleName(/1 batch start only/);
  await expect(day(page, '2026-11-07')).toHaveAccessibleName(/No activity in loaded records/);
  await expect(card(page)).toContainText('0 loaded active days. 1 batch-start day');
  await marker.click();
  await expect(card(page).getByRole('button', { name: /Batch start.*Samples: Not recorded.*Started: Friday, November 6, 2026/ })).toBeVisible();
  expect(state.details).toHaveLength(0);
});

test('2400 batches load one page at a time for all sets, with no detail reads', async ({ page }, info) => {
  const begin = Date.now(), state = await start(page, { total: 2400 });
  await expect(history(page)).toContainText('Partial history: 200 batches loaded.');
  const firstMs = Date.now() - begin;
  expect(state.reads).toHaveLength(1);
  for (let i = 2; i <= 12; i++) {
    await history(page).getByRole('button', { name: 'Load more usage', exact: true }).click();
    await expect(day(page, '2026-11-10')).toHaveAccessibleName(new RegExp(`${i * 200} step entries`));
    expect(state.reads).toHaveLength(i);
  }
  await expect(history(page).getByRole('button', { name: 'Load more usage' })).toHaveCount(0);
  const allMs = Date.now() - begin;
  await earlierButton(page).click(); await expect(card(page)).toContainText('0 recorded active days');
  await latestButton(page).click(); await expect(history(page)).toContainText('Partial history: 200 batches loaded.');
  expect(state.reads.at(-1)).toMatchObject({ status: state.revalidatedStatus, etag: '"usage-2025-11-30-0"' });
  await history(page).getByRole('button', { name: 'Load more usage' }).click();
  await expect(history(page)).toContainText('Partial history: 400 batches loaded.');
  expect(state.reads.at(-1)).toMatchObject({ status: state.revalidatedStatus, etag: '"usage-2025-11-30-200"' });
  expect(state.details).toHaveLength(0);
  await info.attach('capsule-usage-scale', { contentType: 'application/json', body: JSON.stringify({
    total: 2400, firstPageRequests: 1, allPageRequests: 12, detailRequests: 0, firstMs, allMs,
    before: 'One initial request per opened set. Now one shared initial page for every visible set.',
    reads: state.reads.map(read => ({ query: read.query.toString(), status: read.status, ms: read.ms })),
  }, null, 2) });
});

// Read rendered colors, including theme-resolved light-dark() values. No
// screenshots or generated reference files are tracked in the repository.
async function paletteSnapshot(page: Page) {
  return history(page).locator('.set-row').evaluateAll(rows => rows.map(row => {
    const sample = document.createElement('i'); row.append(sample);
    const colors = [1, 2, 3, 4].map(level => {
      sample.style.background = `var(--set-${level})`;
      return getComputedStyle(sample).backgroundColor;
    });
    sample.remove();
    const mark = getComputedStyle(row.querySelector('.set-code')!);
    const css = getComputedStyle(row);
    return { id: row.getAttribute('data-set-id'), hue: row.getAttribute('data-palette'), colors,
      mark: mark.backgroundColor, ink: mark.color, empty: css.getPropertyValue('--plot-grid').trim(), surface: css.getPropertyValue('--plot-bg').trim() };
  }));
}
function luminance(color: string) {
  const channels = color.startsWith('#') ? color.slice(1).match(/../g)!.map(c => parseInt(c, 16)) : color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  const rgb = channels.map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);

const editor = (page: Page) => history(page).getByRole('region', { name: 'Capsule set editor' });
const editSet = (page: Page, name = 'Krogh K') => history(page).getByRole('button', { name: `Edit capsule set ${name}`, exact: true }).click();
const saveSet = (page: Page) => editor(page).getByRole('button', { name: 'Save capsule set here' }).click();
const colorSettings = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('tims.capsule-colors.'))));

test('named colors are independent, keyboard-operable, device-local and reset after rename and remount', async ({ page }, info) => {
  const state = await start(page); await loaded(page);
  const original = await paletteSnapshot(page), catalogReads = state.catalogReads.length;
  await editSet(page);
  await expect(editor(page)).toContainText('on this device for your account, server and lab');
  const picker = editor(page).getByLabel('Set color', { exact: true });
  await picker.focus(); await picker.press('b');
  await picker.selectOption('violet');
  await expect(editor(page).getByRole('group', { name: 'violet color preview' })).toContainText('Light');
  await expect(editor(page).getByRole('group', { name: 'violet color preview' })).toContainText('Dark');
  await expect(picker).toBeInViewport();
  await expect(editor(page).getByRole('button', { name: 'Archive set', exact: true })).toBeInViewport();
  if (process.env.UPBLAB_USAGE_SCREENSHOTS === '1') {
    await info.attach('capsule-set-editor', { contentType: 'image/png', body: await page.screenshot({ animations: 'disabled' }) });
  }
  const colorStart = performance.now(); await saveSet(page);
  await expect(card(page)).toHaveAttribute('data-palette', 'violet');
  const colorMs = performance.now() - colorStart;
  await expect(history(page).getByRole('button', { name: 'Edit capsule set Krogh K' })).toBeFocused();
  expect(state.writes).toHaveLength(0); expect(state.catalogReads).toHaveLength(catalogReads);
  const changed = await paletteSnapshot(page);
  expect(changed.find(row => row.id === 'empty-set')).toEqual(original.find(row => row.id === 'empty-set'));
  expect(changed[0].mark).toBe(changed[0].colors[3]);
  await editSet(page, 'Lumen L'); await editor(page).getByLabel('Set color').selectOption('rose'); await saveSet(page);
  await editSet(page); await editor(page).getByLabel('Set name').fill('Renamed Krogh');
  const renameStart = performance.now(); await saveSet(page);
  await expect(card(page, 'Renamed Krogh K')).toHaveAttribute('data-palette', 'violet');
  await expect.poll(() => state.mutations.length).toBe(1);
  expect(state.mutations[0]).toMatchObject({ method: 'PATCH', path: `/v1/tims/capsule-sets/${sets[0].id}`, body: { name: 'Renamed Krogh' } });
  expect(Object.keys(state.mutations[0].body)).toEqual(['name']);
  await expect.poll(() => state.catalogReads.length).toBe(catalogReads + 1);
  const renameMs = performance.now() - renameStart;
  expect(state.catalogReads.at(-1)?.etag).toBeTruthy();
  await info.attach('capsule-management-requests', { contentType: 'application/json', body: JSON.stringify({
    before: 'Existing editor sent an unconditional metadata PATCH and reloaded the catalog on every save.',
    colorOnly: { writes: 0, catalogReads: 0, usageReads: 0, elapsedMs: colorMs },
    rename: { writes: 1, catalogReads: 1, usageReads: 0, elapsedMs: renameMs },
    perRowReads: 0, catalogReads: state.catalogReads,
  }, null, 2) });
  const nav = page.getByRole('navigation', { name: 'TIMS sections' });
  await nav.getByRole('button', { name: 'Recipes', exact: true }).click();
  await nav.getByRole('button', { name: 'Capsule sets', exact: true }).click();
  await expect(card(page, 'Renamed Krogh K')).toHaveAttribute('data-palette', 'violet');
  await expect(card(page, 'Lumen L')).toHaveAttribute('data-palette', 'rose');
  await editSet(page, 'Renamed Krogh K'); await editor(page).getByLabel('Set color').selectOption('automatic'); await saveSet(page);
  await expect(card(page, 'Renamed Krogh K')).toHaveAttribute('data-palette', original[0].hue!);
  expect(state.writes).toHaveLength(1); expect(state.reads).toHaveLength(2); expect(state.details).toHaveLength(0);
});

test('archive requires confirmation, keeps history and color, restores and updates batch choices', async ({ page }) => {
  const state = await start(page); await loaded(page);
  await editSet(page); await editor(page).getByLabel('Set color').selectOption('orange'); await saveSet(page);
  await editSet(page); await editor(page).getByRole('button', { name: 'Archive set', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Archive capsule set' });
  await expect(confirm).toContainText('historical batch links and usage will be kept');
  await expect(confirm.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor(page).getByRole('button', { name: 'Archive set', exact: true })).toBeFocused();
  expect(state.writes).toHaveLength(0);
  await editor(page).getByRole('button', { name: 'Archive set', exact: true }).click();
  await confirm.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(history(page).getByLabel('Show archived sets')).toBeFocused();
  await history(page).getByLabel('Show archived sets').check();
  await expect(card(page)).toContainText('Archived'); await expect(card(page)).toHaveAttribute('data-palette', 'orange');
  await expect(day(page, '2026-11-10')).toHaveAccessibleName(/45 capsule-step records/);
  await expect.poll(() => state.mutations.length).toBe(1);
  expect(state.mutations[0].body).toEqual({ active: false });
  const defaults = history(page).getByRole('button', { name: 'Add BSU-IGL defaults' });
  const more = history(page).getByRole('button', { name: 'More capsule set actions', exact: true });
  if (await more.isVisible()) await more.click();
  await defaults.click();
  const seed = page.getByRole('dialog', { name: 'Add BSU-IGL defaults' }); await expect(seed).not.toContainText('Krogh K');
  await seed.getByRole('button', { name: 'Cancel', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'TIMS sections' });
  await nav.getByRole('button', { name: 'Batches', exact: true }).click();
  await page.getByRole('button', { name: 'New batch', exact: true }).click();
  await expect(page.getByLabel('Active capsule set').locator(`option[value="${sets[0].id}"]`)).toHaveCount(0);
  await expect(page.getByLabel('Capsule set', { exact: true }).locator(`option[value="${sets[0].id}"]`)).toHaveCount(1);
  await nav.getByRole('button', { name: 'Capsule sets', exact: true }).click();
  await history(page).getByLabel('Show archived sets').check();
  await editSet(page); await expect(editor(page).getByRole('button', { name: 'History', exact: true })).toBeVisible();
  await editor(page).getByRole('button', { name: 'Restore set', exact: true }).click();
  await expect(card(page)).toContainText('Active'); await expect(card(page)).toHaveAttribute('data-palette', 'orange');
  await history(page).getByLabel('Show archived sets').uncheck(); await expect(card(page)).toBeVisible();
  await expect.poll(() => state.mutations.length).toBe(2); expect(state.mutations[1].body).toEqual({ active: true });
  await nav.getByRole('button', { name: 'Batches', exact: true }).click();
  // The form stays open across section changes.
  await expect(page.getByLabel('Active capsule set').locator(`option[value="${sets[0].id}"]`)).toHaveText('Krogh K');
  expect(state.mutations.every(write => write.method === 'PATCH')).toBe(true);
});

test('online create retries reuse a key, guard duplicate submits and apply color only to the returned ID', async ({ page }) => {
  const state = await start(page); await loaded(page);
  const before = await colorSettings(page);
  await history(page).getByRole('button', { name: 'New capsule set', exact: true }).click();
  await editor(page).getByLabel('Set name').fill('Invented new set'); await editor(page).getByLabel('Set code').fill('NEW');
  await editor(page).getByLabel('Set color').selectOption('cyan');
  state.writeFail(true); await editor(page).getByRole('button', { name: 'Create capsule set', exact: true }).click();
  await expect(history(page)).toContainText(/503.*Invented write outage/);
  expect(await colorSettings(page)).toEqual(before);
  state.writeFail(false); state.holdWrites();
  await editor(page).locator('form').evaluate(form => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await expect.poll(() => state.mutations.length).toBe(2);
  await expect(editor(page).getByRole('button', { name: 'Create capsule set', exact: true })).toBeDisabled();
  state.releaseWrites();
  const created = card(page, 'Invented new set NEW'); await expect(created).toHaveAttribute('data-set-id', 'created-1'); await expect(created).toHaveAttribute('data-palette', 'cyan');
  expect(state.mutations).toHaveLength(2); expect(state.mutations[0].key).toBeTruthy(); expect(state.mutations[0].key).toBe(state.mutations[1].key);
  expect(state.mutations[1].body).not.toHaveProperty('color'); expect(state.mutations[1].body.notes).toBe('');
  await editSet(page, 'Invented new set NEW'); await expect(editor(page).getByLabel('Set color')).toHaveValue('cyan');
  await editor(page).getByRole('button', { name: 'Close set', exact: true }).click();
  await history(page).getByRole('button', { name: 'New capsule set', exact: true }).click();
  await expect(editor(page).getByLabel('Set color')).toHaveValue('automatic');
  await editor(page).getByLabel('Set name').fill('Another set'); await editor(page).getByLabel('Set code').fill('OTHER');
  await editor(page).getByRole('button', { name: 'Create capsule set', exact: true }).click();
  await expect(card(page, 'Another set OTHER')).toHaveAttribute('data-set-id', 'created-2');
  expect(state.mutations[2].key).not.toBe(state.mutations[1].key);
  const nav = page.getByRole('navigation', { name: 'TIMS sections' }); await nav.getByRole('button', { name: 'Batches', exact: true }).click();
  await page.getByRole('button', { name: 'New batch', exact: true }).click();
  await expect(page.getByLabel('Active capsule set').locator('option[value="created-1"]')).toHaveText('Invented new set NEW');
});

test('new batch choices respect a queued archive while catalog revalidation still returns the active record', async ({ page }) => {
  const state = await start(page); await loaded(page);
  state.holdWrites(); await editSet(page); await editor(page).getByRole('button', { name: 'Archive set', exact: true }).click();
  await page.getByRole('dialog', { name: 'Archive capsule set' }).getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(card(page)).toHaveCount(0); await expect.poll(() => state.mutations.length).toBe(1);
  await page.getByRole('navigation', { name: 'TIMS sections' }).getByRole('button', { name: 'Batches', exact: true }).click();
  await page.getByRole('button', { name: 'New batch', exact: true }).click();
  await expect(page.getByLabel('Active capsule set').locator(`option[value="${sets[0].id}"]`)).toHaveCount(0);
  await expect(page.getByLabel('Capsule set', { exact: true }).locator(`option[value="${sets[0].id}"]`)).toHaveCount(1);
  state.releaseWrites();
  await expect(page.getByRole('complementary', { name: 'Saved edits' })).toHaveCount(0);
  await expect(page.getByLabel('Active capsule set').locator(`option[value="${sets[0].id}"]`)).toHaveCount(0);
  expect(state.mutations).toHaveLength(1);
});

test('view-as cannot change local colors or archive, and stale create replies never write into its scope', async ({ page }) => {
  const state = await start(page); await loaded(page);
  const before = await colorSettings(page);
  await history(page).getByRole('button', { name: 'New capsule set', exact: true }).click();
  await editor(page).getByLabel('Set name').fill('Late new set'); await editor(page).getByLabel('Set code').fill('LATE');
  await editor(page).getByLabel('Set color').selectOption('magenta'); state.holdWrites();
  await editor(page).getByRole('button', { name: 'Create capsule set', exact: true }).click();
  await expect.poll(() => state.mutations.length).toBe(1);
  await page.getByLabel('View as', { exact: true }).selectOption('invented-viewer');
  await expect(card(page)).toBeVisible();
  const returned = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/v1/tims/capsule-sets');
  state.releaseWrites(); await returned;
  await history(page).getByRole('button', { name: 'Open capsule set Krogh K', exact: true }).click();
  await expect(editor(page).getByLabel('Set color')).toBeDisabled(); await expect(editor(page).getByLabel('Set name')).toBeDisabled();
  await expect(editor(page).getByRole('button', { name: 'Archive set', exact: true })).toHaveCount(0);
  await expect(editor(page).getByRole('button', { name: 'History', exact: true })).toBeVisible();
  expect(await colorSettings(page)).toEqual(before); expect(state.mutations).toHaveLength(1);
});

test('changing lab while a create is in flight discards its local color and editor reply', async ({ page }) => {
  const state = await start(page, { extraLab: true }); await loaded(page);
  const before = await colorSettings(page);
  await history(page).getByRole('button', { name: 'New capsule set', exact: true }).click();
  await editor(page).getByLabel('Set name').fill('Late old lab set'); await editor(page).getByLabel('Set code').fill('OLD');
  await editor(page).getByLabel('Set color').selectOption('magenta'); state.holdWrites();
  await editor(page).getByRole('button', { name: 'Create capsule set', exact: true }).click();
  await expect.poll(() => state.mutations.length).toBe(1);
  await page.getByLabel('Lab', { exact: true }).selectOption('another-lab');
  await expect(editor(page)).toHaveCount(0);
  const returned = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/v1/tims/capsule-sets');
  state.releaseWrites(); await returned;
  await expect(history(page).getByRole('article')).toHaveCount(0);
  expect(await colorSettings(page)).toEqual(before);
  await history(page).getByRole('button', { name: 'New capsule set', exact: true }).click();
  await expect(editor(page).getByLabel('Set name')).toHaveValue(''); await expect(editor(page).getByLabel('Set color')).toHaveValue('automatic');
  expect(state.mutations).toHaveLength(1);
});

test('blocked color storage preserves usable controls and explains temporary colors', async ({ page }) => {
  const state = await start(page); await loaded(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('tims.capsule-colors.')) throw new DOMException('Invented full storage', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await editSet(page); await editor(page).getByLabel('Set color').selectOption('cyan'); await saveSet(page);
  await expect(card(page)).toHaveAttribute('data-palette', 'cyan');
  await expect(history(page)).toContainText('Color storage is unavailable; colors last for this screen only.');
  await editSet(page); await editor(page).getByLabel('Set color').selectOption('automatic'); await saveSet(page);
  expect(state.mutations).toHaveLength(0);
});

test('archive filtering is truthful on partial catalog pages and for an all-archived lab', async ({ page }) => {
  const state = await start(page, { catalog: [[sets[0]], [sets[1]]] }); await loaded(page);
  state.setCatalog([[{ ...sets[0], active: false }], [sets[1]]]);
  await page.evaluate(id => window.dispatchEvent(new CustomEvent('tims-saved', { detail: { objectKey: `capsule_set:${id}` } })), sets[0].id);
  await expect(history(page)).toContainText('No matching capsule sets in the loaded pages');
  await history(page).getByRole('button', { name: 'Load more capsule sets', exact: true }).click();
  await expect(history(page)).toContainText('No active capsule sets. Show archived sets');
  await history(page).getByLabel('Show archived sets').check();
  await expect(history(page).getByRole('article')).toHaveCount(2);
  expect(state.writes).toHaveLength(0); expect(state.details).toHaveLength(0);
});

test('catalog colors survive duplicate pages, later pages, record reloads and name edits', async ({ page }) => {
  const state = await start(page, { catalog: [[...eightSets.slice(0, 6), eightSets[0]], [eightSets[0], ...eightSets.slice(6)]] }); await loaded(page);
  await history(page).getByLabel('Show archived sets').check();
  await expect(history(page).getByRole('article')).toHaveCount(6);
  const first = await paletteSnapshot(page);
  await history(page).getByRole('button', { name: 'Load more capsule sets', exact: true }).click();
  await expect(history(page).getByRole('article')).toHaveCount(8);
  const all = await paletteSnapshot(page);
  expect(new Set(all.map(row => row.hue)).size).toBe(8);
  for (const row of first) expect(all.find(item => item.id === row.id)).toEqual(row);
  state.setCatalog([[...eightSets].reverse().map(set => ({ ...set, name: `Renamed ${set.name}` }))]);
  await page.evaluate(id => window.dispatchEvent(new CustomEvent('tims-saved', { detail: { objectKey: `capsule_set:${id}` } })), eightSets[0].id);
  await expect(history(page).getByRole('heading', { name: 'Renamed Krogh K', exact: true })).toBeVisible();
  for (const row of await paletteSnapshot(page)) expect(row).toEqual(all.find(item => item.id === row.id));
  expect(state.reads).toHaveLength(1); expect(state.details).toHaveLength(0); expect(state.writes).toHaveLength(0);
});

for (const [width, height] of [[1512, 945], [1440, 900], [1280, 800], [1024, 640], [2560, 1440], [820, 800], [600, 800]]) for (const theme of ['light', 'dark', 'system-dark']) test(`set usage fits ${width}×${height} ${theme}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: theme === 'system-dark' ? 'dark' : 'light' });
  const state = await start(page, { theme: theme === 'system-dark' ? 'system' : theme, catalog: [eightSets] }); await loaded(page);
  await history(page).getByLabel('Show archived sets').check();
  const original = await paletteSnapshot(page);
  expect(new Set(original.map(row => row.hue)).size).toBe(8);
  expect(new Set(original.map(row => row.colors[1])).size).toBe(8);
  for (const row of original) {
    expect(row.mark).toBe(row.colors[3]);
    expect(contrast(row.ink, row.mark), 'code mark contrast').toBeGreaterThanOrEqual(4.5);
    expect(new Set(row.colors).size).toBe(4);
    for (const [index, color] of row.colors.entries()) {
      expect(contrast(color, row.empty), `${theme} ${row.hue} level ${index + 1} vs empty`).toBeGreaterThanOrEqual(3);
      expect(contrast(color, row.surface), `${theme} ${row.hue} level ${index + 1} vs surface`).toBeGreaterThanOrEqual(3);
      if (index) expect(theme === 'light' ? luminance(row.colors[index - 1]) - luminance(color) : luminance(color) - luminance(row.colors[index - 1])).toBeGreaterThan(.03);
    }
  }
  const legend = await history(page).locator('.legend i').evaluateAll(nodes => nodes.slice(1).map(node => getComputedStyle(node).backgroundColor));
  for (const color of legend) {
    const rgb = color.match(/[\d.]+/g)!.slice(0, 3).map(Number); expect(rgb[0]).toBe(rgb[1]); expect(rgb[1]).toBe(rgb[2]);
  }
  const expectLayoutFits = async () => {
    if (width > 700) return expectTimsListFits(page);
    // The global navigation overflows at this width. Check the TIMS workspace
    // and its stacked charts independently below the supported desktop sizes.
    const overflow = await page.locator('.tims > .workspace').evaluate(node => node.scrollWidth - node.clientWidth);
    expect(overflow, 'TIMS workspace horizontal overflow').toBeLessThanOrEqual(1);
  };
  for (const weeks of [52, 26, 13]) {
    await history(page).getByLabel('Period', { exact: true }).selectOption(String(weeks));
    await loaded(page); await expectLayoutFits();
    expect(await paletteSnapshot(page)).toEqual(original);
    const labelOffsets = await card(page).locator('.heatmap').evaluate(chart => {
      const days = chart.querySelectorAll('.days button');
      const center = (node: Element) => { const box = node.getBoundingClientRect(); return box.y + box.height / 2; };
      return [...chart.querySelectorAll('.weekdays span')].flatMap((label, i) =>
        label.textContent ? [Math.abs(center(label) - center(days[i]))] : []);
    });
    expect(Math.max(...labelOffsets), 'weekday labels align with their cells').toBeLessThanOrEqual(1);
    const weekdays = await card(page).locator('.weekdays span').evaluateAll(nodes => nodes.filter(n=>n.textContent).map(n=>{
      const range=document.createRange();range.selectNodeContents(n);
      return {lines:range.getClientRects().length, textWidth:range.getBoundingClientRect().width, width:n.getBoundingClientRect().width};
    }));
    expect(weekdays).toHaveLength(3);
    for(const day of weekdays){expect(day.lines,'weekday stays on one line').toBe(1);expect(day.textWidth).toBeLessThanOrEqual(day.width);}
    const geometry: { x: number; width: number; cell: number }[] = [];
    for (const set of eightSets) {
      const chart = card(page, `${set.name} ${set.code}`);
      await expect(chart.locator('.days button[tabindex="0"]')).toHaveCount(1);
      const box = await chart.locator('.days button').first().boundingBox();
      const heatmap = (await chart.locator('.heatmap').boundingBox())!;
      const rowBox = (await chart.boundingBox())!;
      const label = (await chart.locator('.set-heading').boundingBox())!;
      expect(Math.abs(box!.height - Math.min(box!.width, 11)), `${weeks}-week rows stay compact as weeks fill the width`).toBeLessThanOrEqual(1);
      expect(box!.width).toBeGreaterThanOrEqual(width >= 1280 ? 9 : 3);
      const expectedCell=(heatmap.width-32-6-(weeks-1)*2)/weeks;
      expect(Math.abs(box!.width-expectedCell),'each week receives an equal share of the available timeline').toBeLessThanOrEqual(1);
      expect(box!.height).toBeLessThanOrEqual(11);
      expect(heatmap.width, 'calendar fills the timeline beside the set heading').toBeGreaterThanOrEqual(rowBox.width - (width <= 700 ? 18 : 193) - 1);
      if (width === 1512) expect(heatmap.width / rowBox.width, 'calendar fills at least 80% of the set card').toBeGreaterThanOrEqual(.8);
      expect(heatmap.x + heatmap.width).toBeLessThanOrEqual(width + 1);
      if (width <= 700) expect(heatmap.y).toBeGreaterThanOrEqual(label.y + label.height);
      if (width >= 1280) {
        expect(heatmap.x).toBeGreaterThanOrEqual(label.x + label.width);
        expect(label.width).toBeLessThanOrEqual(160);
        expect(rowBox.height, 'compact inline rows').toBeLessThanOrEqual(132);
      }
      geometry.push({ x: heatmap.x, width: heatmap.width, cell: box!.width });
      for (const [date, level] of [['2026-11-10', 1], ['2026-11-11', 2], ['2026-11-12', 3], ['2026-11-13', 4]] as const) {
        const button = day(page, date, `${set.name} ${set.code}`);
        await expect(button).toHaveAttribute('data-level', String(level));
        expect(await button.evaluate(node => getComputedStyle(node).backgroundColor)).toBe(original.find(row => row.id === set.id)!.colors[level - 1]);
      }
    }
    for (const box of geometry) {
      expect(Math.abs(box.x - geometry[0].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.width - geometry[0].width)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.cell - geometry[0].cell)).toBeLessThanOrEqual(1);
    }
    const surfaceCount = await history(page).locator('.set-list').count(); expect(surfaceCount).toBe(1);
    if (process.env.UPBLAB_USAGE_SCREENSHOTS === '1') {
      await history(page).getByRole('article').first().scrollIntoViewIfNeeded();
      await info.attach(`usage-${width}x${height}-${theme}-${weeks}w`, {
        contentType: 'image/png', body: await page.screenshot({ animations: 'disabled' }),
      });
    }
  }
  expect(state.reads).toHaveLength(3);
  await day(page, '2026-11-12').focus();
  await expect(card(page).locator('.hint')).toContainText('10 capsule-step records');
  await day(page, '2026-11-12').press('Enter');
  const detail = card(page).locator('.day-detail');
  await expect(detail.getByRole('button', { name: 'Close details' })).toBeVisible();
  const rowBox = (await card(page).boundingBox())!, detailBox = (await detail.boundingBox())!;
  expect(detailBox.x - rowBox.x, 'detail begins below the left column').toBeLessThanOrEqual(13);
  expect(rowBox.width - detailBox.width, 'detail spans both columns').toBeLessThanOrEqual(26);
  await expectLayoutFits();
  if (process.env.UPBLAB_USAGE_SCREENSHOTS === '1') {
    await info.attach(`usage-${width}x${height}-${theme}-day-detail`, {
      contentType: 'image/png', body: await page.screenshot({ animations: 'disabled' }),
    });
  }
  expect(state.details).toHaveLength(0); expect(state.writes).toHaveLength(0);
});

test('capsule heatmaps are visible by default and render only ten sets per page',async({page})=>{
 const catalog=Array.from({length:35},(_,i)=>({...batch.capsule_set,id:i?`demo-set-${i}`:batch.capsule_set.id,name:i?`Demo set ${i}`:batch.capsule_set.name,code:i?`D${i}`:batch.capsule_set.code}));
 const state=await start(page,{catalog:[catalog]});await loaded(page);await expect(history(page).getByRole('article')).toHaveCount(10);await expect(card(page).locator('.heatmap')).toBeVisible();await expect(history(page).getByRole('button',{name:/Usage calendar/})).toHaveCount(0);
 await history(page).getByRole('button',{name:'Next sets',exact:true}).click();await expect(history(page).getByRole('article')).toHaveCount(10);await expect(history(page).getByRole('article').first()).toContainText('Demo set 10');expect(state.writes).toEqual([]);expect(state.reads).toHaveLength(1);
});

const fourSets = eightSets.filter(set => set.active).slice(0, 4);
async function savedLayout(page: Page): Promise<CapsuleViewPrefs | null> {
  return page.evaluate(key => {
    const raw = JSON.parse(localStorage.getItem('upbstudio.settings') ?? '{}').viewerWorkspaces?.[key];
    return raw ? JSON.parse(raw) : null;
  }, viewerKey('http://localhost:8000', 'invented-account', 'tims-capsule-sets'));
}
async function reloadCapsules(page: Page) {
  await page.reload();
  await page.getByRole('navigation', { name: 'TIMS sections' }).getByRole('button', { name: 'Capsule sets', exact: true }).click();
  await expect(card(page)).toBeVisible(); await loaded(page);
}
const split = (page: Page) => history(page).getByTestId('capsule-split').getByRole('separator');
const usageHeight = (page: Page) => history(page).getByRole('region', { name: 'Capsule usage', exact: true }).evaluate(node => node.clientHeight);

test('four expanded sets fit without inner scrolling at 1512×982', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 982 });
  const state = await start(page, { catalog: [fourSets] }); await loaded(page);
  await expect(history(page).getByTestId('blank-empty-state')).toBeVisible();
  await expect(history(page).getByRole('article')).toHaveCount(4);
  await expect.poll(() => history(page).getByRole('region', { name: 'Capsule usage', exact: true }).evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return node.scrollTop === 0 && node.scrollHeight <= node.clientHeight + 1 &&
      [...node.querySelectorAll('article')].every(row => {
        const box = row.getBoundingClientRect(); return box.top >= bounds.top && box.bottom <= bounds.bottom + 1;
      });
  })).toBe(true);
  expect(state.reads).toHaveLength(1); expect(state.writes).toEqual([]);
});

test('density changes cell height, and collapsed sets and density survive reload', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 982 });
  const state = await start(page, { catalog: [fourSets] }); await loaded(page);
  const cell = day(page, latest), compact = (await cell.boundingBox())!.height;
  await history(page).getByTestId('capsule-density').getByRole('radio', { name: 'Comfortable', exact: true }).click();
  await expect.poll(async () => (await cell.boundingBox())!.height).toBeGreaterThan(compact + 1);
  const collapse = card(page).getByTestId('capsule-set-collapse');
  await collapse.click(); await expect(collapse).toHaveAttribute('aria-expanded', 'false');
  await expect(card(page).locator('.heatmap')).toHaveCount(0);
  await expect.poll(() => savedLayout(page)).toMatchObject({ density: 'comfortable', collapsed: [sets[0].id] });
  await reloadCapsules(page);
  await expect(card(page).getByTestId('capsule-set-collapse')).toHaveAttribute('aria-expanded', 'false');
  await expect(history(page).getByRole('radio', { name: 'Comfortable', exact: true })).toHaveAttribute('aria-checked', 'true');
  await card(page).getByTestId('capsule-set-collapse').click();
  await expect(card(page).locator('.heatmap')).toHaveCount(1);
  await expect.poll(() => savedLayout(page)).toMatchObject({ collapsed: [] });
  expect(state.writes).toEqual([]);
});

test('splitter drag and keyboard persist, clamp at limits, and double-click and Home reset', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 982 });
  const state = await start(page, { catalog: [fourSets] }); await loaded(page);
  await expect(history(page).getByTestId('blank-empty-state')).toBeVisible();
  const before = await usageHeight(page), box = (await split(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, { steps: 6 }); await page.mouse.up();
  await expect.poll(() => usageHeight(page)).toBeLessThan(before - 40);
  await expect.poll(async () => (await savedLayout(page))?.split).toEqual(expect.any(Number));
  const dragged = (await savedLayout(page))!.split!, draggedHeight = await usageHeight(page);
  await reloadCapsules(page);
  await expect.poll(() => usageHeight(page)).toBeCloseTo(draggedHeight, -1);
  await split(page).focus(); await split(page).press('ArrowUp');
  await expect.poll(async () => (await savedLayout(page))?.split ?? 1).toBeLessThan(dragged);
  const keyed = (await savedLayout(page))!.split!;
  await reloadCapsules(page);
  await expect.poll(async () => Math.abs(Number(await split(page).getAttribute('aria-valuenow')) - keyed)).toBeLessThanOrEqual(0.006);
  await split(page).press('Shift+ArrowDown');
  await expect.poll(async () => (await savedLayout(page))?.split ?? 0).toBeGreaterThan(keyed);
  for (let i = 0; i < 30; i++) await split(page).press('Shift+ArrowDown');
  expect((await savedLayout(page))!.split).toBeLessThanOrEqual(0.85);
  expect(Number(await split(page).getAttribute('aria-valuenow'))).toBeLessThanOrEqual(Number(await split(page).getAttribute('aria-valuemax')));
  for (let i = 0; i < 30; i++) await split(page).press('Shift+ArrowUp');
  expect((await savedLayout(page))!.split).toBeGreaterThanOrEqual(0.15);
  await split(page).dblclick(); await expect.poll(() => savedLayout(page)).toMatchObject({ split: null });
  await reloadCapsules(page); await expect.poll(() => usageHeight(page)).toBeCloseTo(before, -1);
  await split(page).press('ArrowUp'); await split(page).press('Home');
  await expect.poll(() => savedLayout(page)).toMatchObject({ split: null });
  expect(state.writes).toEqual([]);
});

test('view-as layout controls never change saved owner preferences', async ({ page }) => {
  const prefs = { version: 1, split: 0.5, density: 'compact', collapsed: [] };
  const state = await start(page, { readOnly: true, layoutPrefs: JSON.stringify(prefs) }); await loaded(page);
  await history(page).getByRole('radio', { name: 'Comfortable', exact: true }).click();
  await card(page).getByTestId('capsule-set-collapse').click();
  await split(page).press('ArrowDown'); await split(page).dblclick();
  expect(await savedLayout(page)).toEqual(prefs); expect(state.writes).toEqual([]);
});

for (const [width, height] of [[1280, 800], [1512, 982], [2560, 1440]]) for (const theme of ['light', 'dark']) {
  test(`capsule layout controls, hints and header fit ${width}×${height} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const state = await start(page, { theme, catalog: [fourSets] }); await loaded(page);
    await expect(history(page).getByTestId('blank-empty-state')).toBeVisible();
    const more = history(page).getByRole('button', { name: 'More capsule set actions', exact: true });
    if (width === 1280) {
      await expect(more).toBeVisible(); await more.click();
      const popup = history(page).getByRole('dialog', { name: 'More capsule set actions', exact: true });
      await expect(popup.getByRole('button', { name: 'Add BSU-IGL defaults', exact: true })).toBeVisible();
      const box = (await popup.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(8); expect(box.x + box.width).toBeLessThanOrEqual(width - 7);
      expect(box.y + box.height).toBeLessThanOrEqual(height - 7);
      await popup.getByRole('button').focus(); await page.keyboard.press('Escape');
      await expect(popup).not.toBeVisible(); await expect(more).toBeFocused();
      await more.click(); await popup.getByRole('button').click();
      const confirm = page.getByRole('dialog', { name: 'Add BSU-IGL defaults', exact: true });
      await expect(confirm).toBeVisible(); await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
    }
    const actions = await history(page).locator('.set-toolbar button, .set-toolbar label').evaluateAll(nodes => {
      const header = nodes[0].closest('header')!.getBoundingClientRect();
      return nodes.filter(n => n.getClientRects().length).map(n => {
        const r = n.getBoundingClientRect(); return { left: r.left - header.left, right: header.right - r.right, top: r.top - header.top, bottom: header.bottom - r.bottom, overflow: n.scrollWidth - n.clientWidth };
      });
    });
    for (const action of actions) for (const [key, value] of Object.entries(action)) {
      if (key === 'overflow') expect(value).toBeLessThanOrEqual(1); else expect(value).toBeGreaterThanOrEqual(-1);
    }
    for (const density of ['Compact', 'Comfortable']) {
      await history(page).getByRole('radio', { name: density, exact: true }).click();
      await expectTimsListFits(page);
      for (const area of [history(page), history(page).getByRole('region', { name: 'Capsule usage', exact: true }), history(page).getByTestId('blank-history')]) {
        expect(await area.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      }
    }
    const cell = day(page, '2026-11-12'); await cell.focus();
    const hint = card(page).locator('.hint'); await expect(hint).toBeVisible();
    const hintBox = (await hint.boundingBox())!;
    expect(hintBox.x).toBeGreaterThanOrEqual(7); expect(hintBox.y).toBeGreaterThanOrEqual(7);
    expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(width - 7); expect(hintBox.y + hintBox.height).toBeLessThanOrEqual(height - 7);
    await cell.press('Enter'); await expect(card(page).locator('.day-detail')).toBeVisible();
    await cell.press('Escape'); await expect(card(page).locator('.day-detail')).toHaveCount(0);
    expect(state.writes).toEqual([]);
  });
}
