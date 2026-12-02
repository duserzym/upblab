import { expect, test, type Locator } from '@playwright/test';
import { openWorkbench } from './workbench-helpers';
import { problems } from './problems';
import { session } from './fixtures/review';

async function iconSize(icon: Locator, size: number) {
  await expect(icon).toBeVisible();
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
  for (const target of [icon, icon.locator('svg')]) {
    await expect.poll(() => target.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return [rect.width, rect.height];
    })).toEqual([size, size]);
  }
}

for (const [width, height] of [[1512, 945], [1440, 900], [1280, 800], [1024, 640], [1920, 1080]]) {
  for (const theme of ['light', 'dark']) {
    test(`method icons keep their intended sizes at ${width}×${height} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openWorkbench(page, { compile: true, store: { theme, themeChosen: true } });
      const compileTabIcon = page.getByRole('tab', { name: 'Compile', exact: true }).locator('[data-method-icon="compile"]');
      if (width > 1300) await iconSize(compileTabIcon, 16);
      else await expect(compileTabIcon).toBeHidden();
      await iconSize(page.locator('.compile-header [data-method-icon="compile"]'), 24);
      const expand = page.getByRole('button', { name: 'Expand Datasets & filters', exact: true });
      if (await expand.isVisible()) await expand.click();
      await page.getByRole('button', { name: 'Add another sample', exact: true }).click();
      for (const kind of ['la', 'tims']) {
        await iconSize(page.locator(`.dataset-method [data-method-icon="${kind}"]`).first(), 16);
      }
      await expect.poll(() => problems(page, 'Compile')).toEqual([]);

      await page.getByRole('tab', { name: 'Review', exact: true }).click();
      const scopeField = page.getByRole('button', { name: 'Choose review scope', exact: true });
      const runField = page.getByRole('button', { name: 'Review run', exact: true });
      // Leading symbols yield when the header container is at most 1000 px.
      // At a 1024 px viewport, padding leaves less than that for the header.
      for (const icon of [scopeField.locator('[data-method-icon="la"]'), runField.locator('[data-method-icon="run"]')]) {
        if (width === 1024) {
          await expect(icon).toBeAttached();
          await expect(icon).toBeHidden();
        } else await iconSize(icon, 16);
      }
      await expect(scopeField.locator('.value')).toBeVisible();
      await expect(scopeField.locator('.value')).toHaveText(session.session_key);
      await expect(runField.locator('.value')).toBeVisible();
      await expect(runField.locator('.value')).toContainText('Started:');
      await expect.poll(() => problems(page, 'Review LA-ICP-MS')).toEqual([]);
      await page.getByRole('radio', { name: 'TIMS', exact: true }).click();
      await iconSize(page.locator('[data-design-header="review-tims"] [data-method-icon="tims"]'), 24);
      await expect.poll(() => problems(page, 'Review')).toEqual([]);

      await page.getByRole('tab', { name: 'Home', exact: true }).click();
      for (const kind of ['images', 'la', 'tims']) {
        const icon = page.locator(`.upload-heading [data-method-icon="${kind}"]`);
        await iconSize(icon, 40);
        // Larger artwork stays inside the unchanged upload card and clear of its text.
        const card = icon.locator('xpath=ancestor::section[1]');
        const mark = (await icon.boundingBox())!, bounds = (await card.boundingBox())!;
        expect(mark.x).toBeGreaterThanOrEqual(bounds.x);
        expect(mark.y).toBeGreaterThanOrEqual(bounds.y);
        expect(mark.x + mark.width).toBeLessThanOrEqual(bounds.x + bounds.width);
        expect(mark.y + mark.height).toBeLessThanOrEqual(bounds.y + bounds.height);
        const description = (await card.locator('.upload-description').boundingBox())!;
        expect(mark.y + mark.height).toBeLessThanOrEqual(description.y);
        await iconSize(card.locator(`.upload-buttons [data-method-icon="${kind}"]`), 16);
      }
      await iconSize(page.locator('.upload-buttons [data-method-icon="log"]'), 16);
      await expect.poll(() => problems(page, 'Home')).toEqual([]);

      await page.getByRole('tab', { name: 'Reduce', exact: true }).click();
      for (const kind of ['la', 'tims']) {
        await iconSize(page.locator(`.method-heading [data-method-icon="${kind}"]`), 24);
      }
      await expect.poll(() => problems(page, 'Reduce')).toEqual([]);
    });
  }
}
