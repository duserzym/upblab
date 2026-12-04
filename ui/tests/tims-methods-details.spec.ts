import { test, expect } from '@playwright/test';
import { openWorkbench, panelBoxes, stableBoxes, writes } from './workbench-helpers';
import { reviewBatch } from './fixtures/review5b';

for (const [width, height] of [[1440, 900], [1280, 800]]) for (const theme of ['light', 'dark']) {
  test(`TIMS details and saved recipe methods fit ${width}x${height} ${theme}`, async ({ page }) => {
    const batch = structuredClone(reviewBatch), ca = batch.steps.find(step => step.method_code === 'SP-TIMS-CA')!;
    batch.recipe_snapshot = [{ method_code: ca.method_code, parameters: { temperature_c: 190, duration_h: 12, acid: '29 M HF' } }];
    ca.parameters = { temperature_c: 190, duration_h: 12, acid: '29 M HF' };
    batch.fraction_step_records = [{ ...batch.fraction_step_records[0], fraction_id: batch.fractions[0].id, step_id: ca.id, parameters: { temperature_c: 200 }, performed_on: '2026-11-28', operator_name: 'Invented analyst with a realistically long registered display name' }];
    await page.setViewportSize({ width, height });
    await openWorkbench(page, { store: { theme, themeChosen: true }, apiReplies: { [`/v1/tims/batches/${batch.id}`]: { status: 200, body: batch } } });
    const expand = page.getByRole('button', { name: 'Expand Fraction details', exact: true });
    if (await expand.isVisible()) await expand.click();
    const panel = page.locator('.tims-review [data-panel=right]');
    const boxes = await panelBoxes(page);
    for (const name of ['Capsule', 'Spike', 'Blanks', 'Grain & spots', 'Metadata', 'History']) {
      await panel.getByRole('tab', { name, exact: true }).click();
      const body = panel.getByRole('tabpanel', { name, exact: true });
      await expect(body).toBeVisible();
      stableBoxes(boxes, await panelBoxes(page));
      expect(await panel.evaluate(node => {
        const tabs = node.querySelector('[role=tablist]')!.getBoundingClientRect(), body = node.querySelector('[role=tabpanel]')!.getBoundingClientRect();
        const buttons = [...node.querySelectorAll<HTMLElement>('[role=tab]')];
        return tabs.bottom <= body.top + 1 && buttons.every(button => {
          const box = button.getBoundingClientRect(); return box.top >= tabs.top && box.bottom <= tabs.bottom + 1 && button.scrollHeight <= button.clientHeight + 1;
        }) && node.scrollWidth <= node.clientWidth + 1;
      })).toBe(true);
      expect(await body.locator('.revision').evaluateAll(nodes => nodes.every(node => {
        const children = [...node.children].map(child => child.getBoundingClientRect());
        return children.every((a, i) => children.every((b, j) => i === j || Math.min(a.right, b.right) <= Math.max(a.left, b.left) + 1 || Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top) + 1));
      }))).toBe(true);
    }
    await panel.getByRole('tab', { name: 'Metadata', exact: true }).click();
    const methods = panel.getByRole('region', { name: 'Recorded methods', exact: true });
    await expect(methods).toContainText('200 °C');
    await expect(methods).toContainText('12 h');
    await expect(methods).toContainText('29 M HF');
    await expect(methods.locator('[data-recipe-difference]')).toHaveText('Differs from recipe: 190 °C');
    await expect(methods).toContainText('28 Nov 2026');
    await expect(methods).toContainText('Invented analyst with a realistically long registered display name');
    await expect(methods).toContainText('Total dissolution');
    expect(await methods.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(await writes(page)).toEqual([]);
  });
}
