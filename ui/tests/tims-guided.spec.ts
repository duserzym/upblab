import { test, expect, type Page, type Locator } from '@playwright/test';
import { installFakeTauri, type FakeOptions } from './fake-tauri';
import { fixtures, batch, lab, version, publishedVersion, sheetSolutions, sheetVersion } from './fixtures/tims';
import { batchReadiness } from '../src/lib/tims-readiness';
import { timsRegionBoxes, expectTimsRegionsStable, timsWellBoxes, expectTimsWellsStable, expectPuckBoardFits, expectTimsBenchFills } from './tims-layout';
import { routeTimsAtlas } from './tims-atlas-helpers';
import { problems } from './problems';
import { inventedElements } from './fixtures/tims-atlas';
import { writeSpikingSession } from '../src/lib/tims-spiking';
import type { BatchDetail, SpikeAddition } from '../src/lib/tims-api';
const batchPath = `/v1/tims/batches/${batch.id}`;
const rail = (page: Page) => page.getByRole('navigation', { name: 'Batch setup steps' });
const inspector = (page: Page) => page.getByRole('region', { name: 'Capsule details', exact: true });
const writes = (page: Page) => page.evaluate(() => (window as unknown as { __fake: { writes: { path: string; body: Record<string, unknown> }[] } }).__fake.writes);
async function reply(page: Page, path: string, status: number, body: unknown) {
  await page.evaluate(({ path, status, body }) => { (window as unknown as { __fake: { apiReplies: Record<string, unknown> } }).__fake.apiReplies[path] = { status, body }; }, { path, status, body });
}
async function start(page: Page, options: Partial<FakeOptions> = {}) {
  await routeTimsAtlas(page);
  await page.route('**/modules/manifest.json', route => route.fulfill({ json: { modules: [] } }));
  await page.addInitScript(installFakeTauri, { signedIn: true, ...options, store: { mode: 'server', serverUrl: 'http://localhost:8000', lastTab: 'tims', ...options.store }, fixtures: { ...fixtures, [`/v1/tims/column-protocols?limit=2&lab=${lab}`]: [], ...options.fixtures } });
  await page.goto('./');
  await page.getByRole('region', { name: 'Batch list', exact: true }).getByRole('button', { name: 'Krogh; 2026-11-06', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Krogh (K)', exact: true })).toBeVisible();
}
async function step(page: Page, number: number) { await rail(page).getByRole('list').getByRole('button').nth(number - 1).click(); }
async function selectVersion(card: Locator) {
  await card.getByRole('button', { name: /^(Change|Choose spike)$/ }).click();
  const picker = card.getByRole('region', { name: 'Spike version picker' });
  await picker.getByLabel('Solution', { exact: true }).selectOption(publishedVersion.solution_id);
  await picker.getByLabel('Subfraction', { exact: true }).selectOption(publishedVersion.subfraction_id);
  await picker.getByLabel('Version', { exact: true }).selectOption(publishedVersion.id);
  await picker.getByRole('button', { name: 'Use version' }).click();
}
const missingSpike = { ...batch, spikes: [] };
test('required spike suggests the lab sheet while a recorded capsule keeps its original version', async ({ page }) => {
  await start(page, { fixtures: { '/v1/tims/spikes?limit=500': sheetSolutions, [`/v1/tims/spikes/versions/${sheetVersion.id}`]: sheetVersion, [`/v1/tims/labs/${lab}/spike-default`]: { id: 'invented-settings', lab_id: lab, default_spike_solution_id: sheetVersion.solution_id, version: sheetVersion, source: 'default' } } });
  await step(page, 3); await page.getByTestId('tims-capsule').nth(1).click();
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  await expect(card).toContainText(`Version: ${version.version}`);
  await card.getByRole('button', { name: 'Change', exact: true }).click();
  const picker = card.getByRole('region', { name: 'Spike version picker' });
  await picker.getByLabel('Solution', { exact: true }).selectOption(sheetVersion.solution_id);
  await expect(picker.getByLabel('Version', { exact: true })).toHaveValue(sheetVersion.id);
  await expect(card.locator('.selected-version')).toContainText(`Version: ${version.version}`);
  expect(await writes(page)).toEqual([]);
  await picker.getByLabel('Subfraction', { exact: true }).selectOption(publishedVersion.subfraction_id);
  await picker.getByLabel('Version', { exact: true }).selectOption(publishedVersion.id);
  await picker.getByRole('button', { name: 'Use version', exact: true }).click();
  await expect(card.locator('.selected-version')).toContainText(`Version: ${publishedVersion.version}`);
  expect(await writes(page)).toEqual([]);
});
test('an unassigned required spike accepts a server-resolved sheet default without a catalogue download', async ({ page }) => {
  const unassigned = { ...missingSpike, default_spike_version_id: null, steps: batch.steps.map(s => s.id === 'spike-step' ? { ...s, parameters: {}, notes: '' } : s) };
  await start(page, { fixtures: { [batchPath]: unassigned, [`/v1/tims/labs/${lab}/spike-default`]: { id: 'invented-settings', lab_id: lab, default_spike_solution_id: sheetVersion.solution_id, version: sheetVersion, source: 'default' } } });
  await step(page, 3);
  await expect(page.getByRole('region', { name: 'Required capsule spike' })).toContainText(`Spike: ${sheetVersion.solution_name} Version: ${sheetVersion.version}`);
  expect(await writes(page)).toEqual([]);
  const catalogueReads = await page.evaluate(() => (window as unknown as { __fake: { calls: [string, { path?: string }][] } }).__fake.calls.filter(([command, args]) => command === 'api_get' && args?.path?.startsWith('/v1/tims/spikes?')));
  expect(catalogueReads).toEqual([]);
});
test('guided navigation, next incomplete, persistence and browsing without writes', async ({ page }) => {
  await start(page);
  await expect(rail(page).getByRole('button', { name: /^Batch & capsule set,/ })).toHaveAttribute('aria-current', 'step');
  await step(page, 2);
  await expect(inspector(page)).toContainText('K1');
  await rail(page).getByRole('button', { name: 'Next incomplete' }).click();
  await expect(inspector(page).getByRole('heading', { level: 3 })).toContainText('K3');
  await step(page, 3);
  await expect(rail(page).getByRole('button', { name: /^Spike,/ })).toHaveAccessibleName(`Spike, ${batchReadiness(batch).totals.spike} of ${batchReadiness(batch).totals.capsules}`);
  await rail(page).getByRole('button', { name: 'Next incomplete' }).click();
  const expected = batchReadiness(batch).capsules.find(c => !c.spike)!;
  await expect(inspector(page).getByRole('heading', { level: 3 })).toContainText(`K${expected.capsule_number}`);
  await step(page, 4); await expect(page.getByLabel('Step timeline')).toBeVisible();
  await step(page, 5); await expect(page.getByLabel('Batch completion review')).toBeVisible();
  // K1 dissolved during CA; K2 has a spike. Empty positions do not block completion.
  await expect(page.getByRole('button', { name: 'Complete batch', exact: true })).toBeEnabled();
  await rail(page).getByRole('button', { name: 'Back', exact: true }).click();
  await page.reload();
  // The shell may also restore the batch itself.
  await expect(page.getByRole('region', { name: 'Batch list', exact: true }).or(rail(page))).toBeVisible();
  if (await page.getByRole('region', { name: 'Batch list', exact: true }).isVisible()) await page.getByRole('region', { name: 'Batch list', exact: true }).getByRole('button', { name: 'Krogh; 2026-11-06', exact: true }).click();
  await expect(rail(page).getByRole('button', { name: /^Chemistry,/ })).toHaveAttribute('aria-current', 'step');
  expect(await writes(page)).toEqual([]);
});
test('required spike records weighing metadata, pinned version, calculation and warnings', async ({ page }) => {
  const path = `/v1/tims/batches/${batch.id}/fractions/${batch.fractions[0].id}/steps/spike-step/spike`;
  const row: SpikeAddition = { ...batch.spikes[0], fraction_id: batch.fractions[0].id, spike_version_id: publishedVersion.id, spike_weight_g: '0.01', balance_readability_g: '0.00001', weighed_by_name: 'Demo analyst', weighed_by_display_name: 'Invented account analyst', weighed_at: '2026-11-24T12:00:00Z', warnings: ['spike_weight_unusual', 'readability_missing'], tracer: [{ isotope: '235U', mol: 2.3e-12, mol_u1s: 1e-14, basis: 'concentration' }, { isotope: '205Pb', mol: 3.12345e-9, mol_u1s: null, basis: 'concentration', uncertainty_incomplete: true }] };
  await start(page, { fixtures: { [batchPath]: missingSpike }, apiReplies: { [`PUT ${path}`]: { status: 200, body: row } } });
  await step(page, 3);
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  await expect(card).toContainText('Required'); await expect(inspector(page).getByRole('button', { name: 'Save spike here' })).toBeDisabled();
  await selectVersion(card); await card.getByRole('textbox', { name: 'Recorded spike weight (g); Decimal digits', exact: true }).fill('01');
  await expect(card.getByLabel('Tracer calculation')).toContainText("Save the weighing to see the server's tracer calculation.");
  await expect(card.getByLabel('Tracer calculation').getByText('²³⁵U', { exact: true })).toHaveCount(0);
  await reply(page, batchPath, 200, { ...batch, spikes: [row] });
  await inspector(page).getByRole('button', { name: 'Save spike here' }).click();
  await expect(card).toContainText('This spike weight is unusual');
  await expect.poll(() => writes(page)).toHaveLength(1);
  expect((await writes(page))[0].body).toMatchObject({ spike_version_id: publishedVersion.id, spike_weight_g: '0.01', balance_readability_g: '0.00001', weighed_by_id: 'invented-account', expected_updated_at: null });
  const calculation = card.getByLabel('Tracer calculation');
  await expect(calculation).toContainText('Stored server calculation');
  await expect(calculation).toContainText('²³⁵U');
  await expect(calculation).toContainText('2.3 ± 0.01 pmol');
  await expect(calculation.locator('p[title]').filter({ hasText: '²³⁵U' })).toHaveAttribute('title', '2.3e-12 mol ± 1e-14 mol (1σ)');
  await expect(calculation).toContainText('3.12345 ± not given nmol');
  await calculation.getByLabel('Full precision').check();
  await expect(calculation).toContainText('2.3 ± 0.01 pmol');
  await expect(card).toContainText('Weighed by: Invented account analyst');
  await card.getByRole('textbox', { name: 'Recorded spike weight (g); Decimal digits', exact: true }).fill('02');
  await expect(calculation).toContainText("Save the weighing to see the server's tracer calculation.");
  await expect(calculation.locator('p[title]')).toHaveCount(0);
  await card.getByRole('textbox', { name: 'Recorded spike weight (g); Decimal digits', exact: true }).fill('01');
  await expect(calculation).toContainText('Stored server calculation');
  await card.getByLabel('Balance readability (g)').fill('0.00002');
  await expect(calculation).toContainText("Save the weighing to see the server's tracer calculation.");
});
test('stale 409 compares both values and requires an explicit choice before retry', async ({ page }) => {
  const addition = { ...batch.spikes[0], spike_weight_g: '0.01', bottle_before_g: null, bottle_after_g: null };
  const path = `/v1/tims/batches/${batch.id}/fractions/${addition.fraction_id}/steps/${addition.step_id}/spike`;
  const current = { ...addition, spike_weight_g: '0.03', updated_at: '2026-11-24T12:00:00Z', weighed_by_name: 'Invented other analyst', weighed_by_display_name: 'Invented other account' };
  await start(page, { fixtures: { [batchPath]: { ...batch, spikes: [addition] } }, apiReplies: { [`PUT ${path}`]: { status: 409, body: { code: 'spike_changed', current } } } });
  await step(page, 3); await page.getByTestId('tims-capsule').nth(1).click(); const card = page.getByRole('region', { name: 'Required capsule spike' });
  await expect(card.getByLabel('Tracer calculation')).toContainText("Save the weighing to see the server's tracer calculation.");
  await card.getByRole('textbox', { name: 'Recorded spike weight (g); Decimal digits', exact: true }).fill('02'); await inspector(page).getByRole('button', { name: 'Save spike here' }).click();
  const conflict = card.getByLabel('Spike conflict'); await expect(conflict).toContainText('0.02 g'); await expect(conflict).toContainText('0.03 g'); await expect(conflict).toContainText('Invented other account');
  expect((await writes(page))[0].body.expected_updated_at).toBe(addition.updated_at);
  await expect(inspector(page).getByRole('button', { name: 'Save spike here' })).toBeDisabled();
  await conflict.getByRole('button', { name: 'Keep mine', exact: true }).click();
  await reply(page, `PUT ${path}`, 200, { ...current, spike_weight_g: '0.02' });
  await reply(page, batchPath, 200, { ...batch, spikes: [{ ...current, spike_weight_g: '0.02' }] });
  await inspector(page).getByRole('button', { name: 'Save spike here' }).click();
  await expect.poll(() => writes(page)).toHaveLength(2);
  expect((await writes(page))[1].body).toMatchObject({ expected_updated_at: current.updated_at, spike_weight_g: '0.02' });
});
test('server spike_required explains the failed status save', async ({ page }) => {
  const path = `/v1/fractions/${batch.fractions[0].id}`;
  await start(page, { fixtures: { [batchPath]: { ...batch, spikes: [{ ...batch.spikes[0], fraction_id: batch.fractions[0].id }] } }, apiReplies: { [`PATCH ${path}`]: { status: 422, body: { code: 'spike_required', detail: 'Invented missing spike' } } } });
  await page.getByTestId('tims-capsule').first().click();
  const capsule = inspector(page); await capsule.getByText('Fraction status and notes', { exact: true }).click();
  const status = capsule.getByLabel('Status', { exact: true });
  await expect(status).toHaveAccessibleDescription('');
  await expect(status.getByRole('option', { name: 'spiked', exact: true })).toHaveJSProperty('disabled', false);
  await status.selectOption('spiked');
  await expect(status).toHaveValue('spiked');
  const save = capsule.getByRole('button', { name: 'Save fraction here' });
  await expect(save).toBeEnabled();
  await save.click();
  await expect.poll(() => writes(page)).toEqual([expect.objectContaining({ path, body: expect.objectContaining({ status: 'spiked' }) })]);
  await expect(capsule).toContainText('Record a spike version and positive weight for this capsule before marking it spiked');
});
test('completion refuses missing items, then completes and can reopen', async ({ page }) => {
  const readiness = batchReadiness(batch);
  const ready = { ...readiness, capsules: readiness.capsules.map((c, i) => ({ ...c, grain: false, spike: i !== 0, missing: [] })), totals: { capsules: readiness.capsules.length, ready: readiness.capsules.length, pending: 0, spike: readiness.capsules.length - 1, grain: 0 } };
  const detail: BatchDetail = { ...batch, fractions: batch.fractions.map((f, i) => i === 0 ? { ...f, status: 'lost' } : f), fraction_step_records: [], readiness: ready };
  await start(page, { fixtures: { [batchPath]: detail }, apiReplies: { [`POST ${batchPath}/complete`]: { status: 422, body: { code: 'batch_incomplete', capsules: [{ ...ready.capsules[0], missing: ['spike'] }] } } } });
  await step(page, 5); await page.getByRole('button', { name: 'Complete batch', exact: true }).click();
  await expect(page.getByLabel('Chemistry batch')).toContainText('The batch is incomplete');
  await expect(page.getByLabel('Batch completion review')).toContainText('spike pending');
  await expect(page.getByRole('button', { name: 'Complete batch', exact: true })).toBeDisabled();
  await reply(page, batchPath, 200, detail);
  await page.getByRole('button', { name: 'Refresh batch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Complete batch', exact: true })).toBeEnabled();
  const completed = { ...detail, completed_at: '2026-11-24T12:00:00Z', completed_by_name: 'Invented analyst' };
  await reply(page, `POST ${batchPath}/complete`, 200, completed); await reply(page, batchPath, 200, completed);
  await page.getByRole('button', { name: 'Complete batch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reopen batch', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Edit batch', exact: true })).toBeDisabled();
  await reply(page, `POST ${batchPath}/reopen`, 200, detail); await reply(page, batchPath, 200, detail);
  await page.getByRole('button', { name: 'Reopen batch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit batch', exact: true })).toBeEnabled();
});
for (const [width, height] of [[1440, 900], [1280, 800], [1024, 640]]) for (const theme of ['light', 'dark']) {
  test(`TIMS regions stay within 2 px at ${width} × ${height}, ${theme}`, async ({ page }) => {
    // Covers the full assignment and disclosure walk in both browser engines.
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    const grain = { ...inventedElements.grains[0], label: 'Invented layout grain', sample: 'Synthetic-A' };
    const elements = { ...inventedElements, grains: [grain], spots: [{ ...inventedElements.spots[0], grain_id: grain.id }] };
    const added = { ...batch.fractions[0], id: 'invented-assigned', capsule_number: 3, capsule_label: 'K3', name: 'z3' };
    await start(page, { store: { theme, themeChosen: true }, fixtures: {
      '/v1/mounts/mount-demo/elements': elements,
      // This walk opens and closes history; unsupported-server hiding is tested separately.
      [`/v1/fractions/${batch.spikes[0].fraction_id}/spikes/history?limit=50`]: [],
    }, apiReplies: { 'POST /v1/fractions': { status: 201, body: added } } });
    const railBox = await rail(page).boundingBox();
    expect(railBox).not.toBeNull(); expect(railBox!.height).toBeLessThanOrEqual(54);
    await expectTimsBenchFills(page);
    const before = await timsRegionBoxes(page);
    const wellsBefore = await timsWellBoxes(page);
    if (width >= 1280) await expectPuckBoardFits(page);
    const stable = async (action: () => Promise<unknown>) => {
      await action(); await expectTimsRegionsStable(page, before);
      await expectTimsWellsStable(page, wellsBefore);
      await expectTimsBenchFills(page);
      if (width >= 1280) await expectPuckBoardFits(page);
    };
    const walkDisclosures = async () => {
      // Exclude summaries inside another disclosure, even after its parent opens.
      // Re-query on each click rather than retaining indexes into all nested summaries.
      const summaries = inspector(page).locator('details:not(details details) > summary:visible');
      for (let index = 0; index < await summaries.count(); index++) {
        const summary = summaries.nth(index);
        await stable(() => summary.click());
        await expect(summary.locator('..')).toHaveAttribute('open', '');
        await stable(() => summary.click());
        await expect(summary.locator('..')).not.toHaveAttribute('open', '');
      }
    };
    await stable(() => page.getByTestId('tims-capsule').nth(2).click());
    await stable(() => inspector(page).getByRole('radio', { name: 'TIMS only', exact: true }).click());
    await walkDisclosures();
    await stable(() => inspector(page).getByRole('radio', { name: 'Lab blank', exact: true }).click());
    await stable(() => inspector(page).getByRole('radio', { name: 'GrainAtlas', exact: true }).click());
    const picker = page.getByRole('region', { name: 'GrainAtlas picker', exact: true });
    await stable(() => picker.getByRole('combobox', { name: 'Mount', exact: true }).fill('Invented mount S'));
    await stable(() => picker.getByRole('option', { name: /Invented mount S/ }).click());
    await stable(() => picker.getByRole('button', { name: new RegExp(grain.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click());
    await stable(() => picker.getByRole('button', { name: 'Load into K3', exact: true }).click());
    await stable(() => inspector(page).getByRole('button', { name: 'Next capsule', exact: true }).click());
    await stable(() => inspector(page).getByRole('button', { name: 'Previous capsule', exact: true }).click());
    // Each available capsule disclosure is tested both ways at each size/theme.
    for (const number of [2, 3, 4]) {
      await stable(() => step(page, number));
      if (number === 3) await stable(() => page.getByTestId('tims-capsule').nth(1).click());
      await walkDisclosures();
    }
    for (const number of [1, 2, 3, 4, 5]) await stable(() => step(page, number));
    for (const name of ['Capsules', 'Batch steps', 'Step × capsule matrix', 'Capsules']) {
      await stable(() => page.getByRole('radiogroup', { name: 'Batch views', exact: true }).getByRole('radio', { name, exact: true }).click());
      const content = name === 'Batch steps' ? 'Step timeline' : name === 'Step × capsule matrix' ? 'Capsule record matrix' : 'Batch completion review';
      const panel = page.getByLabel(content, { exact: true });
      await expect(panel).toBeVisible();
      const box = (await panel.boundingBox())!, bench = (await page.locator('.bench').boundingBox())!;
      expect(box.height, `${content} uses bench height`).toBeGreaterThanOrEqual(bench.height - 20);
      expect(box.y + box.height).toBeLessThanOrEqual(bench.y + bench.height);
    }
    // Opening the picker from the inspector also returns from a chemistry view.
    await stable(() => inspector(page).getByRole('radiogroup', { name: 'Capsule navigation', exact: true }).getByRole('radio', { name: 'Sources', exact: true }).click());
    await stable(() => page.getByRole('radiogroup', { name: 'Batch views', exact: true }).getByRole('radio', { name: 'Batch steps', exact: true }).click());
    await stable(() => inspector(page).getByRole('button', { name: 'Browse GrainAtlas', exact: true }).click());
    await expect(page.getByRole('radiogroup', { name: 'Batch views' }).getByRole('radio', { name: 'Capsules', exact: true })).toHaveAttribute('aria-checked', 'true');
    await expect(picker).toBeVisible();
    await expect(rail(page).getByRole('button', { name: /^Grains,/ })).toHaveAttribute('aria-current', 'step');
    expect(await problems(page, 'TIMS guided bench')).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('.tims > .workspace').evaluate(node => node.scrollHeight <= node.clientHeight + 1)).toBe(true);
  });
}
test('take server keeps the current weighing without another write and history hides on 404', async ({ page }) => {
  const addition = { ...batch.spikes[0], spike_weight_g: '0.01' };
  const path = `/v1/tims/batches/${batch.id}/fractions/${addition.fraction_id}/steps/${addition.step_id}/spike`;
  const current = { ...addition, spike_weight_g: '0.04', updated_at: '2026-11-24T12:00:00Z' };
  await start(page, { fixtures: { [batchPath]: { ...batch, spikes: [addition] } }, apiReplies: {
    [`PUT ${path}`]: { status: 409, body: { code: 'spike_changed', current } },
    [`/v1/fractions/${addition.fraction_id}/spikes/history?limit=50`]: { status: 404, body: {} },
  } });
  await step(page, 3); await page.getByTestId('tims-capsule').nth(1).click();
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  await card.getByRole('textbox', { name: 'Recorded spike weight (g); Decimal digits', exact: true }).fill('02'); await inspector(page).getByRole('button', { name: 'Save spike here' }).click();
  await reply(page, batchPath, 200, { ...batch, spikes: [current] });
  await card.getByRole('button', { name: 'Take server’s', exact: true }).click();
  await expect(card.getByRole('textbox', { name: 'Recorded spike weight (g); Decimal digits', exact: true })).toHaveValue('04');
  await card.getByText('Spike edit history', { exact: true }).click();
  await expect(card.getByText('Spike edit history', { exact: true })).toHaveCount(0);
  expect(await writes(page)).toHaveLength(1);
});

// Exercise the paste shortcut without OS clipboard permissions in either engine.
async function pasteMass(input: Locator, text: string) {
  expect(await input.evaluate((element, reading) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => reading } });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  }, text)).toBe(true);
}
const massPart = (card: Locator, label: string, part: 'Whole grams' | 'Decimal digits') =>
  card.getByRole('textbox', { name: `${label}; ${part}`, exact: true });

test('split direct mass requires digits, rejects invalid text and pastes exact full readings into either part', async ({ page }) => {
  const path = `${batchPath}/fractions/${batch.fractions[0].id}/steps/spike-step/spike`;
  const row = { ...batch.spikes[0], fraction_id: batch.fractions[0].id, spike_version_id: publishedVersion.id,
    spike_weight_g: '00000027.004100000000', bottle_before_g: null, bottle_after_g: null };
  await start(page, { fixtures: { [batchPath]: missingSpike }, apiReplies: { [`PUT ${path}`]: { status: 200, body: row } } });
  await step(page, 3);
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  const whole = massPart(card, 'Recorded spike weight (g)', 'Whole grams');
  const decimal = massPart(card, 'Recorded spike weight (g)', 'Decimal digits');
  const save = inspector(page).getByRole('button', { name: 'Save spike here' });
  await selectVersion(card); await card.getByLabel('Balance readability (g)').fill('0.00001');
  await expect(whole).toHaveValue('0'); await expect(decimal).toHaveValue(''); await expect(save).toBeDisabled();
  await whole.fill('27'); await expect(save).toBeDisabled();
  for (const invalid of ['1e2', '0041 g', '1.2.3', '-0041', '1234567890123']) {
    await decimal.fill(invalid); await expect(save).toBeDisabled();
  }
  await decimal.fill('0'); await expect(save).toBeEnabled(); // Intentional whole mass.
  await whole.fill('0'); await expect(save).toBeDisabled(); // Zero is not positive.
  await pasteMass(whole, '0.000000000001');
  await expect(whole).toHaveValue('0'); await expect(decimal).toHaveValue('000000000001');
  await expect(save).toBeEnabled();
  await pasteMass(decimal, '27.004100000000');
  await expect(whole).toHaveValue('27'); await expect(decimal).toHaveValue('004100000000');
  await whole.fill('00000027'); await expect(save).toBeEnabled();
  await whole.fill('000000027'); await expect(save).toBeDisabled();
  await whole.fill('00000027');
  await reply(page, batchPath, 200, { ...missingSpike, spikes: [row] });
  await save.click();
  await expect.poll(() => writes(page)).toHaveLength(1);
  expect((await writes(page))[0].body).toMatchObject({ spike_weight_g: '00000027.004100000000',
    bottle_before_g: null, bottle_after_g: null, expected_updated_at: null, expected_absent: true });
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
  test(`split bottle carry-forward and one-gram crossing fit ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const sessionBottle = { bottleId: publishedVersion.subfraction_id, versionId: publishedVersion.id, label: 'Invented bottle A', before: '27.0041' };
    const steps = batch.steps.map(s => s.id === 'spike-step' ? { ...s, parameters: { ...s.parameters, spike_version: publishedVersion.id },
      notes: writeSpikingSession('', { before: '', after: '' }, [sessionBottle]) } : s);
    const detail = { ...missingSpike, steps, spike_versions: { ...batch.spike_versions, [publishedVersion.id]: publishedVersion } };
    const row = { ...batch.spikes[0], fraction_id: batch.fractions[0].id, spike_version_id: publishedVersion.id,
      spike_weight_g: '0.005700000000', bottle_before_g: '27.0041', bottle_after_g: '26.998400000000',
      created_at: '2026-11-27T12:00:00Z', updated_at: '2026-11-27T12:00:00Z' };
    const path = `${batchPath}/fractions/${row.fraction_id}/steps/spike-step/spike`;
    await start(page, { fixtures: { [batchPath]: detail }, apiReplies: { [`PUT ${path}`]: { status: 200, body: row } } });
    await step(page, 3);
    const card = page.getByRole('region', { name: 'Required capsule spike' });
    const beforeWhole = massPart(card, 'Bottle before this capsule (g)', 'Whole grams');
    const beforeDecimal = massPart(card, 'Bottle before this capsule (g)', 'Decimal digits');
    const afterWhole = massPart(card, 'Bottle after this capsule (g)', 'Whole grams');
    const afterDecimal = massPart(card, 'Bottle after this capsule (g)', 'Decimal digits');
    const save = inspector(page).getByRole('button', { name: 'Save spike here' });
    await card.getByLabel('Balance readability (g)').fill('0.00001');
    await expect(beforeWhole).toHaveValue('27'); await expect(beforeDecimal).toHaveValue('0041');
    await expect(afterWhole).toHaveValue('27'); await expect(afterDecimal).toHaveValue('');
    await expect(save).toBeDisabled();
    await afterDecimal.fill('0030'); // Only decimal digits needed while whole grams stay steady.
    await expect(card.locator('output')).toHaveText('0.0011 g'); await expect(save).toBeEnabled();
    await beforeWhole.fill('28'); await beforeWhole.fill('27'); // Before remains editable.
    await afterWhole.fill('26'); await afterDecimal.fill('998400000000');
    await expect(card.locator('output')).toHaveText('0.005700000000 g');
    const bounds = await card.evaluate(element => ({ width: element.clientWidth, scroll: element.scrollWidth }));
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await reply(page, batchPath, 200, { ...detail, spikes: [row] });
    await save.click();
    await expect.poll(() => writes(page)).toHaveLength(1);
    expect((await writes(page))[0].body).toMatchObject({ spike_weight_g: '0.005700000000', bottle_before_g: '27.0041', bottle_after_g: '26.998400000000', expected_absent: true });
    await inspector(page).getByRole('button', { name: 'Next capsule', exact: true }).click();
    await expect(beforeWhole).toHaveValue('26'); await expect(beforeDecimal).toHaveValue('998400000000');
    await expect(afterWhole).toHaveValue('26'); await expect(afterDecimal).toHaveValue('');
    await expect(save).toBeDisabled();
    await afterDecimal.fill('9970'); await expect(save).toBeEnabled();
    await inspector(page).getByRole('button', { name: 'Previous capsule', exact: true }).click();
    await expect(afterDecimal).toHaveValue('998400000000'); // The next capsule draft cannot leak back.
  });
}

test('split bottle switching and direct mode discard readings from another bottle', async ({ page }) => {
  const bottles = [
    { bottleId: publishedVersion.subfraction_id, versionId: publishedVersion.id, label: 'Invented bottle A', before: '27.0041' },
    { bottleId: version.subfraction_id, versionId: version.id, label: 'Invented bottle B', before: '14.0080' },
  ];
  const steps = batch.steps.map(s => s.id === 'spike-step' ? { ...s, parameters: { ...s.parameters, spike_version: publishedVersion.id },
    notes: writeSpikingSession('', { before: '', after: '' }, bottles) } : s);
  await start(page, { fixtures: { [batchPath]: { ...missingSpike, steps,
    spike_versions: { ...batch.spike_versions, [version.id]: { ...version, status: 'current', is_current: true }, [publishedVersion.id]: publishedVersion } } } });
  await step(page, 3);
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  const whole = massPart(card, 'Bottle after this capsule (g)', 'Whole grams');
  const decimal = massPart(card, 'Bottle after this capsule (g)', 'Decimal digits');
  const bottlePicker = card.getByRole('combobox', { name: 'Spike bottle', exact: true });
  await expect(whole).toHaveValue('27'); await decimal.fill('0030');
  await bottlePicker.selectOption({ label: 'Invented bottle B' });
  await expect(whole).toHaveValue('14'); await expect(decimal).toHaveValue('');
  await bottlePicker.selectOption('');
  await expect(whole).toHaveValue(''); await expect(decimal).toHaveValue('');
  await bottlePicker.selectOption({ label: 'Invented bottle A' });
  await expect(whole).toHaveValue('27'); await expect(decimal).toHaveValue('');
  await decimal.fill('0030');
  await card.getByLabel('Use bottle before and after').uncheck();
  await expect(massPart(card, 'Recorded spike weight (g)', 'Whole grams')).toHaveValue('0');
  await expect(massPart(card, 'Recorded spike weight (g)', 'Decimal digits')).toHaveValue('');
  await massPart(card, 'Recorded spike weight (g)', 'Decimal digits').fill('0010');
  await card.getByLabel('Use bottle before and after').check();
  await expect(whole).toHaveValue('27'); await expect(decimal).toHaveValue('');
  expect(await writes(page)).toEqual([]);
});

test('split mass preserves a whole-only legacy reading and compares refreshed conflicts without replacing the draft', async ({ page }) => {
  const addition = { ...batch.spikes[0], spike_weight_g: '27', bottle_before_g: null, bottle_after_g: null };
  const current = { ...addition, spike_weight_g: '28.000000000001', updated_at: '2026-11-27T12:00:00Z' };
  const path = `${batchPath}/fractions/${addition.fraction_id}/steps/${addition.step_id}/spike`;
  await start(page, { fixtures: { [batchPath]: { ...batch, spikes: [addition] } }, apiReplies: { [`PUT ${path}`]: { status: 200, body: addition } } });
  await step(page, 3); await page.getByTestId('tims-capsule').nth(1).click();
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  const whole = massPart(card, 'Recorded spike weight (g)', 'Whole grams');
  const decimal = massPart(card, 'Recorded spike weight (g)', 'Decimal digits');
  const save = inspector(page).getByRole('button', { name: 'Save spike here' });
  await expect(whole).toHaveValue('27'); await expect(decimal).toHaveValue(''); await expect(save).toBeEnabled();
  await save.click();
  await expect.poll(() => writes(page)).toHaveLength(1);
  expect((await writes(page))[0].body).toMatchObject({ spike_weight_g: '27', expected_updated_at: addition.updated_at, expected_absent: false });
  await whole.fill('26'); await expect(save).toBeDisabled();
  await decimal.fill('000000000001');
  await reply(page, batchPath, 200, { ...batch, spikes: [current] });
  await page.getByRole('button', { name: 'Refresh batch', exact: true }).click();
  await expect(card.getByLabel('Spike conflict')).toContainText('28.000000000001 g');
  await expect(whole).toHaveValue('26'); await expect(decimal).toHaveValue('000000000001'); await expect(save).toBeDisabled();
  await card.getByLabel('Spike conflict').getByRole('button', { name: 'Take server’s', exact: true }).click();
  await expect(whole).toHaveValue('28'); await expect(decimal).toHaveValue('000000000001');
});

test('split historical bottle readings and completed batch controls remain disabled', async ({ page }) => {
  const bottles = [{ bottleId: version.subfraction_id, versionId: version.id, label: 'Invented historic bottle', before: '27.0041' }];
  const first = { ...batch.spikes[0], spike_weight_g: '0.0057', bottle_before_g: '27.0041', bottle_after_g: '26.9984', created_at: '2026-11-27T12:00:00Z' };
  const second = { ...first, id: 'invented-later-addition', fraction_id: batch.fractions[0].id, bottle_before_g: '26.9984', bottle_after_g: '26.9970', created_at: '2026-11-27T12:01:00Z' };
  const steps = batch.steps.map(s => s.id === 'spike-step' ? { ...s, notes: writeSpikingSession('', { before: '', after: '' }, bottles) } : s);
  const detail = { ...batch, steps, spikes: [first, second] };
  await start(page, { fixtures: { [batchPath]: detail } });
  await step(page, 3); await page.getByTestId('tims-capsule').nth(1).click();
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  for (const label of ['Bottle before this capsule (g)', 'Bottle after this capsule (g)']) for (const part of ['Whole grams', 'Decimal digits'] as const) {
    await expect(massPart(card, label, part)).toBeDisabled();
  }
  await expect(card).toContainText('A later capsule uses this reading');
  await expect(card.getByLabel('Spike comment')).toBeEnabled();
  await reply(page, batchPath, 200, { ...detail, completed_at: '2026-11-27T13:00:00Z' });
  await page.getByRole('button', { name: 'Refresh batch', exact: true }).click();
  await expect(card.getByLabel('Spike comment')).toBeDisabled();
  expect(await writes(page)).toEqual([]);
});

test('split pending mass keeps its draft and blocks a refreshed metadata revision', async ({ page }) => {
  const fraction = batch.fractions[0];
  const record = { id: 'invented-pending-spike', fraction_id: fraction.id, step_id: 'spike-step',
    parameters: {}, skipped: false, outcome: '', outcome_note: '', created_at: '2026-11-27T10:00:00Z',
    updated_at: '2026-11-27T10:00:00Z', spike_metadata: { spike_version_id: publishedVersion.id, balance_readability_g: '0.00001' } };
  const detail = { ...missingSpike, fraction_step_records: [...batch.fraction_step_records, record],
    spike_versions: { ...batch.spike_versions, [publishedVersion.id]: publishedVersion } };
  await start(page, { fixtures: { [batchPath]: detail } });
  await step(page, 3);
  const card = page.getByRole('region', { name: 'Required capsule spike' });
  const decimal = massPart(card, 'Recorded spike weight (g)', 'Decimal digits');
  await decimal.fill('00100');
  await expect(inspector(page).getByRole('button', { name: 'Save spike here' })).toBeEnabled();
  await reply(page, batchPath, 200, { ...detail, fraction_step_records: [...batch.fraction_step_records,
    { ...record, updated_at: '2026-11-27T11:00:00Z', spike_metadata: { ...record.spike_metadata, balance_readability_g: '0.00002' } }] });
  await page.getByRole('button', { name: 'Refresh batch', exact: true }).click();
  await expect(decimal).toHaveValue('00100');
  await expect(card.getByLabel('Balance readability (g)')).toHaveValue('0.00001');
  await expect(card.getByRole('status')).toContainText('pending spike assignment or bottle version changed');
  await expect(inspector(page).getByRole('button', { name: 'Save spike here' })).toBeDisabled();
  expect(await writes(page)).toEqual([]);
});

for (const [width, height] of [[1440, 900], [1280, 800], [1024, 640]]) {
  for (const sampleName of ['Invented East Ridge zircon separate aliquot 2026 repeat preparation B', 'SYNTHETIC_' + 'unbroken_name_'.repeat(30) + 'DISTINCT_END']) {
    test(`selected capsule sample caption fits ${width}, ${sampleName.length} characters`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const detail = structuredClone(batch);
      detail.fractions[0].sample.name = sampleName;
      await start(page, { fixtures: { [batchPath]: detail } });
      await step(page, 2);
      await page.getByTestId('tims-capsule').first().click();
      await inspector(page).getByRole('button', { name: 'Browse GrainAtlas', exact: true }).click();
      await expect(page.getByRole('region', { name: 'GrainAtlas picker', exact: true })).toBeVisible();
      const caption = inspector(page).getByTestId('capsule-sample');
      await expect(caption).toHaveText(sampleName);
      await expect(caption).toHaveAttribute('title', sampleName);
      if (sampleName.length < 100) await expect(caption).toBeInViewport({ ratio: 0.99 });
      expect(await caption.evaluate(el => {
        const range = document.createRange(); range.selectNodeContents(el);
        const bounds = el.getBoundingClientRect();
        return [...range.getClientRects()].every(r => r.left >= bounds.left - 1 && r.right <= bounds.right + 1);
      })).toBe(true);
      const state = inspector(page).locator('.capsule-state');
      await expect(state).toHaveText('Status: dissolved during CA');
      await state.scrollIntoViewIfNeeded();
      await expect(state).toBeInViewport({ ratio: 0.99 });
      for (const name of ['Previous capsule', 'Next capsule', 'Close capsule']) {
        const button = inspector(page).getByRole('button', { name, exact: true });
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 0.99 });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await writes(page)).toEqual([]);
    });
  }
}
