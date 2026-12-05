import { expect, test, type Locator, type Page } from '@playwright/test';
import { openWorkbench } from './workbench-helpers';
import { problems } from './problems';
import { mount, session } from './fixtures/review';

async function iconSize(icon: Locator, size: number) {
  await expect(icon).toBeVisible();
  await expect(icon).toHaveAttribute('data-variant', 'tile');
  await expect.poll(() => icon.evaluate(el => getComputedStyle(el).backgroundImage)).toContain('linear-gradient');
  const filled = icon.locator('.body, .diagram[fill="var(--mi)"]').first();
  await expect.poll(() => filled.evaluate(el => getComputedStyle(el).fill)).not.toBe('none');
  // Set C retains the app's method ink and fits the same 24-unit drawing box.
  expect(await icon.locator('.diagram').evaluateAll(shapes => shapes.flatMap(shape => {
    const css = getComputedStyle(shape), ink = getComputedStyle(shape.closest('.method-icon')!).color;
    const failures: string[] = [];
    if (css.stroke !== 'none' && css.stroke !== ink) failures.push('stroke token');
    if (css.fill !== 'none' && css.fill !== ink) failures.push('fill token');
    const box = (shape as SVGGraphicsElement).getBBox();
    const edge = css.stroke === 'none' ? 0 : parseFloat(css.strokeWidth) / 2;
    if (box.x - edge < 0 || box.y - edge < 0 || box.x + box.width + edge > 24 || box.y + box.height + edge > 24) failures.push('artwork overflow');
    return failures;
  }))).toEqual([]);
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
  for (const target of [icon, icon.locator('svg')]) {
    await expect.poll(() => target.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return [rect.width, rect.height];
    })).toEqual([size, size]);
  }
}

async function monochromeNavigation(page: Page, width: number) {
  const tabs = page.getByRole('tablist', { name: 'Modules', exact: true });
  await expect(tabs.getByRole('tab')).toHaveCount(7);
  await expect(tabs.getByRole('tab', { name: 'People & access', exact: true })).toBeVisible();
  await expect(tabs.locator('[data-variant="tile"]')).toHaveCount(0);
  for (const kind of ['compile', 'tims']) {
    await expect(tabs.locator(`[data-method-icon="${kind}"]`)).toHaveAttribute('data-variant', 'line');
  }
  for (const tab of await tabs.getByRole('tab').all()) {
    const icon = tab.locator('.tab-symbol > *');
    const svg = tab.locator('.tab-symbol svg');
    await expect(svg).toHaveCount(1);
    await expect(icon).toBeVisible();
    for (const target of [icon, svg]) {
      await expect.poll(() => target.evaluate(el => {
        const r = el.getBoundingClientRect(); return [r.width, r.height];
      })).toEqual([18, 18]);
    }
    // Navigation glyphs retain monochrome ink at every measured collapse stage.
    expect(await tab.evaluate(el => {
      const ink = getComputedStyle(el).color;
      const failures: string[] = [];
      for (const icon of el.querySelectorAll('.tab-symbol, .tab-symbol > *, .tab-symbol svg')) {
        const css = getComputedStyle(icon);
        if (css.color !== ink || css.backgroundImage !== 'none' || css.boxShadow !== 'none' || css.backgroundColor !== 'rgba(0, 0, 0, 0)') failures.push('icon tile or colour');
      }
      for (const shape of el.querySelectorAll('svg path, svg rect, svg circle')) {
        if (shape.closest('defs')) continue; // Masks erase ink; they do not paint it.
        const css = getComputedStyle(shape);
        if (css.fill !== 'none' || css.stroke !== ink || css.strokeWidth !== '1.6px') failures.push('glyph fill, stroke or weight');
      }
      return failures;
    })).toEqual([]);
  }
}

for (const [width, height] of [[1512, 945], [1440, 900], [1280, 800], [1024, 640], [1920, 1080]]) {
  for (const theme of ['light', 'dark']) {
    test(`method icons keep their intended sizes at ${width}×${height} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openWorkbench(page, { compile: true, peopleAllowed: true, store: { theme, themeChosen: true } });
      await monochromeNavigation(page, width);
      await iconSize(page.locator('.compile-header [data-method-icon="compile"]'), 24);
      const expand = page.getByRole('button', { name: 'Expand Datasets & filters', exact: true });
      if (await expand.isVisible()) await expand.click();
      await page.getByRole('button', { name: /^Add (another )?sample$/, exact: true }).click();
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
      await expect(runField.locator('.value')).toContainText('·');
      await expect.poll(() => problems(page, 'Review LA-ICP-MS')).toEqual([]);
      await scopeField.click();
      await page.getByRole('listbox', { name: 'Mounts', exact: true }).getByRole('option', { name: new RegExp(mount.label) }).click();
      await expect(scopeField.locator('.value')).toHaveText(mount.label);
      const imageScope = scopeField.locator('[data-method-icon="images"]');
      if (width === 1024) await expect(imageScope).toBeHidden();
      else await iconSize(imageScope, 16);
      await page.getByRole('radio', { name: 'TIMS', exact: true }).click();
      await iconSize(page.locator('[data-design-header="review-tims"] [data-method-icon="tims"]'), 24);
      await expect.poll(() => problems(page, 'Review')).toEqual([]);

      await page.getByRole('tab', { name: 'Home', exact: true }).click();
      await monochromeNavigation(page, width);
      await page.getByLabel('More Home actions', { exact: true }).click();
      for (const name of ['Open folder…', 'Open files…']) {
        const action = page.getByRole('button', { name, exact: true });
        await expect(action).toBeVisible();
        expect(await action.evaluate(el => {
          const svg = el.querySelector('svg')!;
          return getComputedStyle(svg).color === getComputedStyle(el).color;
        })).toBe(true);
      }
      await page.getByLabel('More Home actions', { exact: true }).click();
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
      const sessionIcon = page.getByTestId('session-card').first().locator('[data-method-icon="la"]');
      await sessionIcon.scrollIntoViewIfNeeded();
      await iconSize(sessionIcon, 16);
      const sessionText = page.getByTestId('session-card').first().locator('.main');
      const mark = (await sessionIcon.boundingBox())!, text = (await sessionText.boundingBox())!;
      expect(Math.abs(mark.y + mark.height / 2 - text.y - text.height / 2)).toBeLessThanOrEqual(1);
      expect(mark.x + mark.width).toBeLessThanOrEqual(text.x);
      await expect.poll(() => problems(page, 'Home')).toEqual([]);

      await page.getByRole('tab', { name: 'Reduce', exact: true }).click();
      for (const kind of ['la', 'tims']) {
        await iconSize(page.locator(`.method-heading [data-method-icon="${kind}"]`), 24);
      }
      await expect.poll(() => problems(page, 'Reduce')).toEqual([]);
    });
  }
}
