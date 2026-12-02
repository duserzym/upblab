import { test, expect, type Page } from '@playwright/test';
import { installFakeTauri } from './fake-tauri';
import { fixtures, batch as original, lab, sheetSolutions, sheetVersion } from './fixtures/tims';
import { routeTimsAtlas } from './tims-atlas-helpers';
import { timsRegionBoxes, expectTimsRegionsStable, timsWellBoxes, expectTimsWellsStable } from './tims-layout';
import { type SingleBulkInput, type MultiBulkInput, type BulkResult } from '../src/lib/tims-group';
import type { BatchDetail, SpikeAddition } from '../src/lib/tims-api';
const batch: BatchDetail = { ...original, fractions: original.fractions.map(f => ({ ...f, status: 'picked' })), fraction_step_records: [], spikes: [] };
const path = `/v1/tims/batches/${batch.id}`, bulkPath = `${path}/bulk`;
const capsules = (page: Page) => page.getByTestId('tims-capsule');
const editor = (page: Page) => page.getByRole('region', { name: 'Group editor', exact: true });
const section = (page: Page, step: BatchDetail['steps'][number]) => editor(page).getByRole('group', { name: step.method_code === 'SP-TIMS-SPIKE' ? 'Spike' : step.method_name, exact: true });
const writes = (page: Page) => page.evaluate(() => (window as unknown as { __fake: { writes: { method: string; path: string; body: MultiBulkInput }[] } }).__fake.writes);
async function reply(page: Page, route: string, body: unknown, status = 200) {
  await page.evaluate(({ route, body, status }) => { (window as unknown as { __fake: { apiReplies: Record<string, unknown> } }).__fake.apiReplies[route] = { status, body }; }, { route, body, status });
}
async function start(page: Page, detail: BatchDetail = batch, extra: Record<string, unknown> = {}) {
  await routeTimsAtlas(page);
  await page.route('**/modules/manifest.json', route => route.fulfill({ json: { modules: [] } }));
  await page.addInitScript(installFakeTauri, { signedIn: true, store: { mode: 'server', serverUrl: 'http://localhost:8000', lastTab: 'tims' }, fixtures: { ...fixtures, [path]: detail, [`/v1/tims/column-protocols?limit=2&lab=${lab}`]: [], ...extra } });
  await page.goto('./');
  await page.getByRole('region', { name: 'Batch list', exact: true }).getByRole('button', { name: 'Krogh; 2026-11-06', exact: true }).click();
  await expect(capsules(page).first()).toBeVisible();
}
async function selectTwo(page: Page) {
  await capsules(page).nth(0).click();
  await capsules(page).nth(1).click({ modifiers: ['ControlOrMeta'] });
  await expect(editor(page)).toBeVisible();
}
function multi(input: SingleBulkInput): MultiBulkInput {
  const { fraction_ids, ...operation } = input;
  return { fraction_ids, operations: [operation] };
}
async function openSection(page: Page, id: string) {
  const step = batch.steps.find(s => s.id === id)!;
  const name = step.method_code === 'SP-TIMS-SPIKE' ? 'Spike' : step.method_name;
  const summary = editor(page).locator('summary').filter({ hasText: new RegExp(`^${name}( [(]edited[)])?$`) });
  if (!await summary.evaluate(e => e.parentElement?.hasAttribute('open'))) await summary.click();
}
function stepResult(input: SingleBulkInput): BulkResult {
  const updated = structuredClone(batch);
  updated.fraction_step_records = updated.fractions.map(f => ({ ...f, id: `group-${f.id}`, updated_at: '2026-11-27T12:00:00Z', fraction_id: f.id, step_id: input.step_id!, parameters: {}, performed_on: String(input.set.performed_on), operator_name: '', skipped: false, outcome: '', outcome_note: '' }));
  const previous = Object.fromEntries(batch.fractions.map(f => [f.id, { performed_on: null }]));
  return { batch: updated, previous, previous_default: null, skipped_fraction_ids: [], operations: [{ target: input.target, step_id: input.step_id ?? null, previous, previous_default: null, skipped_fraction_ids: [] }] };
}

test('plain, Cmd/Ctrl, Shift, puck, all, Space, Shift+arrows and Esc selection', async ({ page }) => {
  await start(page);
  await selectTwo(page);
  await expect(capsules(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(capsules(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await capsules(page).nth(1).click({ modifiers: ['ControlOrMeta'] });
  await expect(editor(page)).toHaveCount(0);
  await capsules(page).nth(1).click({ modifiers: ['Shift'] });
  await expect(editor(page)).toBeVisible();
  await capsules(page).nth(1).press('Space');
  await expect(capsules(page).nth(1)).toHaveAttribute('aria-pressed', 'false');
  await capsules(page).nth(0).click();
  await capsules(page).nth(0).press('Shift+ArrowRight');
  await expect(editor(page)).toBeVisible();
  await capsules(page).nth(1).press('Escape');
  await expect(page.getByText('0 capsules selected', { exact: true })).toBeVisible();
  await capsules(page).nth(0).click();
  await page.getByRole('button', { name: 'Select puck', exact: true }).click();
  await expect(page.getByText('2 capsules selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear selection', exact: true }).click();
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(page.getByText('2 capsules selected', { exact: true })).toBeVisible();
  expect(await writes(page)).toEqual([]);
});

test('chemistry partial edit, preview cancellation, exact POST and undo', async ({ page }) => {
  await start(page); await selectTwo(page);
  const step = batch.steps.find(s => s.method_code !== 'SP-TIMS-SPIKE')!;
  await openSection(page, step.id);
  await section(page, step).getByLabel('Performed on', { exact: true }).fill('2026-11-27');
  await editor(page).getByRole('button', { name: 'Preview group edit', exact: true }).click();
  await expect(editor(page).getByLabel('Group edit preview')).toContainText('Apply to 2 capsules: performed on → 27 Nov 2026');
  expect(await writes(page)).toEqual([]);
  await editor(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  const input: SingleBulkInput = { target: 'step_record', step_id: step.id, fraction_ids: batch.fractions.map(f => f.id), set: { performed_on: '2026-11-27' }, expected: Object.fromEntries(batch.fractions.map(f => [f.id, null])) };
  const result = stepResult(input);
  await reply(page, `POST ${bulkPath}`, result);
  await editor(page).getByRole('button', { name: 'Preview group edit', exact: true }).click();
  await editor(page).getByRole('button', { name: 'Confirm group edit' }).click();
  await expect(editor(page)).toContainText('Group edit saved.');
  expect((await writes(page))[0]).toMatchObject({ method: 'POST', path: bulkPath, body: multi(input) });
  expect((await writes(page))[0].body).toEqual(multi(input));
  await reply(page, `POST ${bulkPath}`, { ...result, batch, previous: {} });
  await editor(page).getByRole('button', { name: 'Undo last group edit' }).click();
  await expect(editor(page)).toContainText('Last group edit undone.');
  expect((await writes(page))[1].body).toEqual(multi({ target: 'step_record', step_id: step.id, fraction_ids: batch.fractions.map(f => f.id), set: {}, restore: result.previous,
    expected: Object.fromEntries(batch.fractions.map(f => [f.id, '2026-11-27T12:00:00Z'])) }));
});

test('Mixed values stay out of the payload; 409 requires a refreshed review', async ({ page }) => {
  const detail = structuredClone(batch);
  detail.fractions[0].notes = 'One'; detail.fractions[1].notes = 'Two';
  await start(page, detail); await selectTwo(page);
  await expect(editor(page).getByLabel('Fraction notes')).toHaveAttribute('placeholder', 'Mixed');
  await editor(page).getByRole('combobox', { name: 'Status', exact: true }).selectOption('transferred');
  await reply(page, `POST ${bulkPath}`, { code: 'bulk_changed', detail: 'Selected capsule changed.' }, 409);
  await editor(page).getByRole('button', { name: 'Preview group edit', exact: true }).click();
  await editor(page).getByRole('button', { name: 'Confirm group edit' }).click();
  await expect(editor(page)).toContainText('Refresh the batch');
  await expect(editor(page).getByRole('button', { name: 'Preview group edit', exact: true })).toBeDisabled();
  expect((await writes(page))[0].body.operations[0].set).toEqual({ status: 'transferred' });
  await reply(page, path, detail);
  await page.getByRole('button', { name: 'Refresh batch', exact: true }).click();
  await expect(editor(page).getByLabel('Fraction notes')).toBeEnabled();
});

test('group spike prefers the lab sheet, then saves metadata and Tab/Enter weights', async ({ page }) => {
  await start(page, batch, { '/v1/tims/spikes?limit=500': sheetSolutions, [`/v1/tims/spikes/versions/${sheetVersion.id}`]: sheetVersion }); await selectTwo(page);
  const step = batch.steps.find(s => s.method_code === 'SP-TIMS-SPIKE')!;
  const card = editor(page);
  await openSection(page, step.id);
  await card.getByRole('button', { name: /^(Change|Choose spike)$/ }).click();
  const picker = card.getByRole('region', { name: 'Spike version picker' });
  await picker.getByLabel('Solution', { exact: true }).selectOption(sheetVersion.solution_id);
  await expect(picker.getByLabel('Subfraction', { exact: true })).toHaveValue(sheetVersion.subfraction_id);
  await expect(picker.getByLabel('Version', { exact: true })).toHaveValue(sheetVersion.id);
  expect(await writes(page)).toEqual([]);
  await picker.getByRole('button', { name: 'Use version' }).click();
  await card.getByLabel('Weighed at (UTC)', { exact: true }).fill('2026-11-27T12:00');
  await card.getByLabel('Weighed by', { exact: true }).fill('Synthetic analyst');
  await card.getByLabel('Balance readability (g)').fill('0.00001');
  const set = { spike_version_id: sheetVersion.id, weighed_at: '2026-11-27T12:00:00.000Z', weighed_by_name: 'Synthetic analyst', weighed_by_id: null, balance_readability_g: '0.00001' };
  const input: SingleBulkInput = { target: 'spike', step_id: step.id, fraction_ids: batch.fractions.map(f => f.id), set, expected: Object.fromEntries(batch.fractions.map(f => [f.id, null])) };
  const updated = structuredClone(batch);
  updated.spike_versions[sheetVersion.id] = sheetVersion;
  updated.fraction_step_records = updated.fractions.map(f => ({ ...f, id: `pending-${f.id}`, updated_at: '2026-11-27T12:00:00Z', fraction_id: f.id, step_id: step.id, parameters: {}, skipped: false, outcome: '', outcome_note: '', spike_metadata: set }));
  await reply(page, `POST ${bulkPath}`, { batch: updated, previous: {}, previous_default: null, skipped_fraction_ids: [] });
  await card.getByRole('button', { name: 'Preview group edit', exact: true }).click();
  await expect(card.getByLabel('Group edit preview')).toContainText(`${sheetVersion.solution_name} ${sheetVersion.version}`);
  await card.getByRole('button', { name: 'Confirm group edit' }).click();
  await expect(card).toContainText('Group edit saved.');
  expect((await writes(page))[0].body).toEqual(multi(input));
  const additions: SpikeAddition[] = updated.fractions.map((f, i) => ({ ...original.spikes[0], ...set, id: `addition-${i}`, fraction_id: f.id, step_id: step.id, spike_weight_g: `0.00${i+1}`, updated_at: '2026-11-27T13:00:00Z' }));
  for (const addition of additions) await reply(page, `PUT ${path}/fractions/${addition.fraction_id}/steps/${step.id}/spike`, addition);
  await card.getByRole('button', { name: 'Enter weights', exact: true }).click();
  const entry = card.getByLabel('Selected capsule weight entry');
  const decimal = entry.getByRole('textbox', { name: 'Spike weight (g); Decimal digits', exact: true });
  const whole = entry.getByRole('textbox', { name: 'Spike weight (g); Whole grams', exact: true });
  await expect(whole).toHaveValue('0');
  await expect(decimal).toBeFocused();
  await decimal.press('Enter');
  await expect(card.getByRole('status')).toContainText('Enter a positive weight');
  expect(await writes(page)).toHaveLength(1); // Only the metadata edit, no inferred mass.
  await decimal.fill('1e2'); await decimal.press('Tab');
  await expect(entry).toContainText('K1');
  expect(await writes(page)).toHaveLength(1);
  await decimal.fill('001');
  await decimal.evaluate((input: HTMLInputElement) => input.setSelectionRange(0, 0));
  await decimal.press('ArrowLeft');
  await expect(whole).toBeFocused();
  await whole.press('Tab'); await expect(decimal).toBeFocused();
  await entry.getByRole('textbox', { name: 'Spike weight (g); Decimal digits', exact: true }).press('Tab');
  await expect(entry).toContainText('K2');
  await expect(entry.getByRole('textbox', { name: 'Spike weight (g); Decimal digits', exact: true })).toBeFocused();
  await entry.getByRole('textbox', { name: 'Spike weight (g); Decimal digits', exact: true }).press('Shift+Tab');
  await expect(entry).toContainText('K1');
  await entry.getByRole('textbox', { name: 'Spike weight (g); Decimal digits', exact: true }).press('Enter');
  await expect(entry).toContainText('K2');
  await entry.getByRole('textbox', { name: 'Spike weight (g); Decimal digits', exact: true }).fill('002');
  await entry.getByRole('textbox', { name: 'Spike weight (g); Decimal digits', exact: true }).press('Enter');
  await expect(card).toContainText('Selected capsule weights saved.');
  const requests = await writes(page);
  expect(requests[1].body).toMatchObject({ spike_weight_g: '0.001', expected_updated_at: '2026-11-27T12:00:00Z', expected_absent: true });
  expect(requests[2].body).toMatchObject({ spike_weight_g: '0.001', expected_updated_at: additions[0].updated_at, expected_absent: false });
  expect(requests[3].body).toMatchObject({ spike_weight_g: '0.002', expected_updated_at: '2026-11-27T12:00:00Z' });
});

test('completed batch group editor stays read only', async ({ page }) => {
  await start(page, { ...batch, completed_at: '2026-11-27T12:00:00Z' }); await selectTwo(page);
  await expect(editor(page)).toContainText('Completed batch. Only sample weight can be edited.');
  await expect(editor(page).getByLabel('Fraction notes')).toBeDisabled();
  await expect(editor(page).getByRole('button', { name: 'Preview group edit', exact: true })).toBeDisabled();
  expect(await writes(page)).toEqual([]);
});
for (const viewport of [{ width:1440,height:900 }, { width:1280,height:800 }, { width:1024,height:640 }]) {
  test(`no jump: one → many → clear and group step at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport); await start(page);
    const regions = await timsRegionBoxes(page), wells = await timsWellBoxes(page);
    await capsules(page).nth(0).click(); await expectTimsRegionsStable(page, regions); await expectTimsWellsStable(page, wells);
    await capsules(page).nth(1).click({ modifiers: ['ControlOrMeta'] });
    await expect(editor(page)).toBeVisible(); await expectTimsRegionsStable(page, regions); await expectTimsWellsStable(page, wells);
    await openSection(page, batch.steps[0].id);
    await expectTimsRegionsStable(page, regions); await expectTimsWellsStable(page, wells);
    await section(page, batch.steps[0]).getByLabel('Performed on', { exact: true }).fill('2026-11-27');
    const input: SingleBulkInput = { target: 'step_record', step_id: batch.steps[0].id, fraction_ids: batch.fractions.map(f => f.id), set: { performed_on: '2026-11-27' }, expected: Object.fromEntries(batch.fractions.map(f => [f.id, null])) };
    await reply(page, `POST ${bulkPath}`, stepResult(input));
    await editor(page).getByRole('button', { name: 'Preview group edit', exact: true }).click();
    await expectTimsRegionsStable(page, regions); await expectTimsWellsStable(page, wells);
    await editor(page).getByRole('button', { name: 'Confirm group edit', exact: true }).click();
    await expect(editor(page)).toContainText('Group edit saved.');
    await expect(page.getByText('2 capsules selected', { exact: true })).toBeVisible();
    await expectTimsRegionsStable(page, regions); await expectTimsWellsStable(page, wells);
    await editor(page).locator('summary').filter({ hasText: batch.steps[0].method_name }).click();
    await expectTimsRegionsStable(page, regions); await expectTimsWellsStable(page, wells);
    await page.getByRole('button', { name: 'Clear selection', exact: true }).click();
    await expectTimsRegionsStable(page, regions); await expectTimsWellsStable(page, wells);
  });
}


test('opening a section and editing before native toggle delivery keeps it open', async ({ page }) => {
  await start(page); await selectTwo(page);
  const spike = batch.steps.find(s => s.method_code === 'SP-TIMS-SPIKE')!;
  const summary = editor(page).locator('summary').filter({ hasText: /^Spike( [(]edited[)])?$/ });
  // Synthetic timing stress: input runs before the activation render or queued toggle delivery.
  // Normal mouse and keyboard interaction is covered separately below.
  await editor(page).getByLabel('Weighed by', { exact: true }).evaluate(element => {
    const input = element as HTMLInputElement;
    input.closest('details')!.querySelector('summary')!.click();
    input.value = 'Synthetic analyst';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(section(page, spike).getByLabel('Weighed by', { exact: true })).toBeVisible();
  await expect(section(page, spike).getByLabel('Weighed by', { exact: true })).toHaveValue('Synthetic analyst');
  // Native summary keyboard activation must still collapse and reopen the section.
  await summary.press('Enter');
  await expect(section(page, spike).getByLabel('Weighed by', { exact: true })).toBeHidden();
  await summary.press('Space');
  await expect(section(page, spike).getByLabel('Weighed by', { exact: true })).toBeVisible();
  expect(await writes(page)).toEqual([]);
});

for (const activation of ['mouse', 'Enter', 'Space'] as const) {
  test(`opening a section with ${activation} and typing immediately keeps it open`, async ({ page }) => {
    await start(page); await selectTwo(page);
    const summary = editor(page).locator('summary').filter({ hasText: /^Spike( [(]edited[)])?$/ });
    const input = editor(page).getByLabel('Weighed by', { exact: true });
    const activate = () => activation === 'mouse' ? summary.click() : summary.press(activation);
    await activate();
    await input.pressSequentially('Synthetic analyst');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('Synthetic analyst');
    await expect(summary).toHaveText('Spike (edited)');
    // Edited sections must still close and reopen with the same activation method.
    await activate();
    await expect(input).toBeHidden();
    await activate();
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('Synthetic analyst');
    expect(await writes(page)).toEqual([]);
  });
}

test('several sections share one exact POST, preview and undo; selection and sections persist', async ({ page }) => {
  await start(page); await selectTwo(page);
  const step = batch.steps.find(s => s.method_code !== 'SP-TIMS-SPIKE')!;
  const spike = batch.steps.find(s => s.method_code === 'SP-TIMS-SPIKE')!;
  await openSection(page, step.id); await openSection(page, spike.id);
  await section(page, step).getByLabel('Performed on', { exact: true }).fill('2026-11-27');
  await editor(page).getByLabel('Weighed by', { exact: true }).fill('Synthetic analyst');
  await editor(page).getByLabel('Fraction notes', { exact: true }).fill('Combined note');
  const fraction_ids = batch.fractions.map(f => f.id);
  const input: MultiBulkInput = { fraction_ids, operations: [
    { target: 'step_record', step_id: step.id, set: { performed_on: '2026-11-27' }, expected: Object.fromEntries(fraction_ids.map(id => [id, null])) },
    { target: 'spike', step_id: spike.id, set: { weighed_by_name: 'Synthetic analyst', weighed_by_id: null }, expected: Object.fromEntries(fraction_ids.map(id => [id, null])) },
    { target: 'fraction', set: { notes: 'Combined note' }, expected: Object.fromEntries(batch.fractions.map(f => [f.id, f.updated_at])) },
  ] };
  const updated = stepResult({ ...input.operations[0], fraction_ids }).batch;
  updated.fraction_step_records.push(...batch.fractions.map(f => ({ ...f, id: `spike-${f.id}`, fraction_id: f.id, step_id: spike.id, parameters: {}, skipped: false, outcome: '', outcome_note: '', updated_at: '2026-11-27T12:00:00Z', spike_metadata: input.operations[1].set })));
  updated.fractions = updated.fractions.map(f => ({ ...f, notes: 'Combined note', updated_at: '2026-11-27T12:00:00Z' }));
  const result: BulkResult = { batch: updated, previous: {}, previous_default: null, skipped_fraction_ids: [], operations: input.operations.map(op => ({
    target: op.target, step_id: op.step_id ?? null, previous: Object.fromEntries(fraction_ids.map(id => [id, op.target === 'fraction' ? { notes: '' } : op.target === 'spike' ? { weighed_by_name: null, weighed_by_id: null } : { performed_on: null }])), previous_default: null, skipped_fraction_ids: [],
  })) };
  await reply(page, `POST ${bulkPath}`, result);
  await editor(page).getByRole('button', { name: 'Preview group edit', exact: true }).click();
  const preview = editor(page).getByLabel('Group edit preview');
  await expect(preview).toContainText(`${step.method_name}: Apply to 2 capsules: performed on → 27 Nov 2026`);
  await expect(preview).toContainText('Spike: Apply to 2 capsules: weighed by name → Synthetic analyst');
  await expect(preview).toContainText('Fraction info: Apply to 2 capsules: notes → Combined note');
  await editor(page).getByRole('button', { name: 'Confirm group edit', exact: true }).click();
  await expect(editor(page)).toContainText('Group edit saved.');
  expect((await writes(page))[0].body).toEqual(input);
  await expect(capsules(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(capsules(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('2 capsules selected', { exact: true })).toBeVisible();
  await expect(section(page, step).getByLabel('Performed on', { exact: true })).toBeVisible();
  await expect(editor(page).getByLabel('Weighed by', { exact: true })).toBeVisible();
  // A second edit can begin immediately on the same selection.
  await editor(page).getByLabel('Fraction notes', { exact: true }).fill('Next draft');
  await expect(editor(page).getByRole('button', { name: 'Preview group edit', exact: true })).toBeEnabled();
  await reply(page, `POST ${bulkPath}`, { ...result, batch });
  await editor(page).getByRole('button', { name: 'Undo last group edit', exact: true }).click();
  await expect(editor(page)).toContainText('Last group edit undone.');
  expect((await writes(page))[1].body).toEqual({ fraction_ids, operations: result.operations!.map(op => ({ target: op.target, ...(op.step_id ? { step_id: op.step_id } : {}), set: {}, restore: op.previous, expected: Object.fromEntries(fraction_ids.map(id => [id, '2026-11-27T12:00:00Z'])) })) });
});
