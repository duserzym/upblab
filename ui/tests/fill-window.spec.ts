import { test, expect, type Locator, type Page } from '@playwright/test';
import { calls, inside, openReview } from './review-helpers';
import { openWorkbench, readyPlots, writes } from './workbench-helpers';
import { roundFixtures, roundFractions } from './fixtures/tims-round';
import { fixtures, lab } from './fixtures/tims';
import { routeTimsAtlas } from './tims-atlas-helpers';
import { problems } from './problems';
import { viewerKey } from '../src/lib/workspace-layout';

/** Poll the actual workspace, since viewport changes precede ResizeObserver. */
async function fillsWindow(page: Page, grid: Locator) {
  await expect(grid).toBeVisible();
  await expect.poll(async () => {
    const box = await grid.boundingBox(), viewport = page.viewportSize()!;
    return !!box && box.width > 0 && box.height > 0 && box.x >= -1 && box.x <= 24
      && viewport.width - box.x - box.width >= -1 && viewport.width - box.x - box.width <= 24
      && viewport.height - box.y - box.height >= -1 && viewport.height - box.y - box.height <= 24;
  }, { message: 'Workspace reaches both window edges and the bottom within 24 px' }).toBe(true);
}

async function panelsFill(grid: Locator, panels: Locator, count: number) {
  await expect(panels).toHaveCount(count);
  await expect.poll(async () => {
    const bounds = await grid.boundingBox();
    if (!bounds) return false;
    const boxes = await panels.evaluateAll(nodes => nodes.map(node => {
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }));
    if (boxes.length !== count || boxes.some(r => r.width <= 0 || r.height <= 0
      || r.x < bounds.x - 1 || r.y < bounds.y - 1
      || r.x + r.width > bounds.x + bounds.width + 1 || r.y + r.height > bounds.y + bounds.height + 1)) return false;
    // Project panels onto x, merging overlaps from stacked rows. Only normal
    // inter-panel gaps are allowed anywhere across the workspace.
    const spans = boxes.map(r => [r.x, r.x + r.width]).sort((a, b) => a[0] - b[0]);
    let edge = bounds.x;
    for (const [left, right] of spans) { if (left - edge > 24) return false; edge = Math.max(edge, right); }
    return Math.abs(spans[0][0] - bounds.x) <= 1 && Math.abs(edge - bounds.x - bounds.width) <= 1
      && Math.abs(Math.max(...boxes.map(r => r.y + r.height)) - bounds.y - bounds.height) <= 1;
  }, { message: 'All panels have size, fit their workspace and span its full width and height' }).toBe(true);
}

async function plotFills(panel: Locator, content: Locator) {
  const chart = panel.getByTestId('review-plot').first();
  await expect(chart).toBeVisible();
  // These plots use uPlot canvas rather than SVG. Check the real drawing
  // surface, not the hover overlay or the small icons in the plot toolbar.
  await expect.poll(async () => {
    const area = await content.evaluate(node => {
      const css = getComputedStyle(node);
      return node.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    });
    const host = await chart.boundingBox();
    const canvas = await chart.locator('.uplot canvas').first().boundingBox();
    return area > 0 && !!host && !!canvas && canvas.width >= .85 * area
      && canvas.height > 0 && Math.abs(canvas.width - host.width) <= 1
      && Math.abs(canvas.height - host.height) <= 1;
  }, { message: 'Rendered plot fills at least 85% of panel content and follows its measured host' }).toBe(true);
}

for (const [width, height] of [[1920, 1080], [2560, 1440], [3440, 1440]]) {
  test.describe(`fill window ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, colorScheme: 'light' });
    test('LA review and SEM images follow the window on resize', async ({ page }) => {
      await openReview(page, { store: { theme: 'light', reviewSplit: true } });
      const grid = page.locator('.dock:visible');
      const panels = grid.locator('[data-review-panel]:visible');
      const plot = grid.locator('[data-review-panel=plots]');
      for (const viewport of [{ width, height }, { width: 1440, height: 900 }, { width, height }]) {
        await page.setViewportSize(viewport);
        await fillsWindow(page, grid); await panelsFill(grid, panels, 4);
        await plotFills(plot, plot.locator('.plots'));
        const images = grid.locator('[data-review-panel=images] [data-module=images]');
        await expect(images).toBeVisible(); await inside(images, grid.locator('[data-review-panel=images]'));
        await expect.poll(async () => {
          const last = (await calls(page)).filter(([c, a]) => (c === 'module_open' || c === 'module_bounds') && a?.module === 'images').pop()?.[1]?.bounds;
          return last;
        }).toEqual(await images.evaluate(node => {
          const r = node.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), viewportHeight: innerHeight };
        }));
      }
      expect(await problems(page, 'Full-window LA review')).toEqual([]);
      expect(await writes(page)).toEqual([]);
    });

    test('TIMS review restores a laptop layout and fills Concordia', async ({ page }) => {
      const key = viewerKey('http://localhost:8000', 'invented-account', 'review-tims');
      // Version 1 legacy pixel fields plus a custom proportional split tree.
      const saved = JSON.stringify({ version: 1, left: 192, right: 260, table: 170,
        tree: { axis: 'x', ratio: .24, first: 'left', second: { axis: 'y', ratio: .59,
          first: { axis: 'x', ratio: .55, first: 'concordia', second: 'ranked' },
          second: { axis: 'x', ratio: .4, first: 'right', second: 'table' } } } });
      await page.setViewportSize({ width: 1440, height: 900 });
      await openReview(page, { fixtures: roundFixtures, persistStore: true, store: { theme: 'light', viewerWorkspaces: { [key]: saved } } });
      await page.getByRole('radio', { name: 'TIMS', exact: true }).click();
      await expect(page.getByRole('table', { name: 'Individual results' }).locator('tbody tr')).toHaveCount(roundFractions.length);
      await readyPlots(page);
      const grid = page.locator('[data-viewer=review-tims]');
      const before = (await grid.locator('[data-panel=left]').boundingBox())!.width;
      await page.setViewportSize({ width, height });
      await fillsWindow(page, grid); await panelsFill(grid, grid.locator('[data-panel]:visible'), 5);
      await readyPlots(page);
      const concordia = grid.locator('[data-panel=concordia]');
      await plotFills(concordia, concordia.locator('.panel-content'));
      expect((await grid.locator('[data-panel=left]').boundingBox())!.width).toBeGreaterThan(before);
      await page.reload(); await page.getByRole('radio', { name: 'TIMS', exact: true }).click();
      await fillsWindow(page, grid); await panelsFill(grid, grid.locator('[data-panel]:visible'), 5);
      const restored = (await grid.locator('[data-panel=left]').boundingBox())!.width;
      expect(Math.abs(restored / ((await grid.boundingBox())!.width - 8) - .24)).toBeLessThan(.002);
      const stored = () => page.evaluate(k => (window as unknown as {
        __fake: { store: { viewerWorkspaces: Record<string, string> } };
      }).__fake.store.viewerWorkspaces[k], key);
      expect(await stored()).toBe(saved);
      await page.getByRole('button', { name: 'Reset layout', exact: true }).click();
      await fillsWindow(page, grid); await panelsFill(grid, grid.locator('[data-panel]:visible'), 5);
      await plotFills(concordia, concordia.locator('.panel-content'));
      await expect.poll(async () => {
        const value = JSON.parse(await stored());
        return [value.tree.ratio, value.left, value.right, value.table];
      }).toEqual([.2, 192 / 1280, 260 / 1280, 170 / 600]);
      expect(await problems(page, 'Full-window TIMS review')).toEqual([]);
      expect(await writes(page)).toEqual([]);
    });

    test('Compile fills all six panels', async ({ page }) => {
      await openWorkbench(page, { compile: true, store: { theme: 'light' } });
      const grid = page.locator('[data-viewer=compile-layout]');
      await fillsWindow(page, grid); await panelsFill(grid, grid.locator('[data-panel]:visible'), 6);
      const concordia = grid.locator('[data-panel=concordia]');
      await plotFills(concordia, concordia.locator('.panel-content'));
      expect(await problems(page, 'Full-window Compile')).toEqual([]);
    });

    test('Home, Reduce and hosted Sessions use the complete window', async ({ page }) => {
      await openReview(page, { store: { theme: 'light' } });
      await page.getByRole('tab', { name: 'Home', exact: true }).click();
      const home = page.getByTestId('home-columns');
      await fillsWindow(page, home); await panelsFill(home, home.locator('.working-column'), 4);
      expect(await problems(page, 'Full-window Home')).toEqual([]);
      await page.getByRole('tab', { name: 'Reduce', exact: true }).click();
      const reduce = page.getByTestId('reduce-workbench');
      await fillsWindow(page, reduce); await panelsFill(reduce, reduce.locator('.lane'), 2);
      await page.getByRole('radio', { name: 'Grid + details', exact: true }).click();
      await fillsWindow(page, reduce); await panelsFill(reduce, reduce.locator('.lane'), 2);
      expect(await problems(page, 'Full-window Reduce')).toEqual([]);
      await page.getByRole('tab', { name: 'Sessions', exact: true }).click();
      const sessions = page.locator('[data-module=sessions]');
      await fillsWindow(page, sessions);
      await panelsFill(page.locator('.content > .view:visible'), sessions, 1);
      await expect.poll(async () => (await calls(page)).filter(([c, a]) =>
        (c === 'module_open' || c === 'module_bounds') && a?.module === 'sessions').pop()?.[1]?.bounds
      ).toEqual({ x: 0, y: 48, width, height: height - 48, viewportHeight: height });
    });

    test('TIMS bench fills beside its navigation with three growing panels', async ({ page }) => {
      await routeTimsAtlas(page);
      await openReview(page, { fixtures: { ...fixtures, [`/v1/tims/column-protocols?limit=2&lab=${lab}`]: [] }, store: { theme: 'light' } });
      await page.getByRole('tab', { name: 'TIMS', exact: true }).click();
      await page.getByRole('region', { name: 'Batch list', exact: true }).getByRole('button', { name: 'Krogh; 2026-11-06', exact: true }).click();
      const tims = page.locator('.tims');
      await fillsWindow(page, tims);
      const bench = tims.locator('.bench');
      await expect(bench).toBeVisible();
      // TIMS has a persistent navigation column; include it in the outer
      // layout, then check the bench against the remaining content width.
      const workspace = tims.locator(':scope > .workspace');
      await expect.poll(async () => {
        const a = (await workspace.boundingBox())!, b = (await bench.boundingBox())!;
        return Math.abs(a.x - b.x) <= 1 && a.x + a.width - b.x - b.width <= 5
          && Math.abs(a.y + a.height - b.y - b.height) <= 4;
      }).toBe(true);
      await panelsFill(bench, bench.locator(':scope > .panel'), 3);
      const board = bench.locator('.board');
      const boardWidth = (await board.boundingBox())!.width;
      await page.setViewportSize({ width: width + 320, height });
      await expect.poll(async () => (await board.boundingBox())!.width).toBeGreaterThan(boardWidth + 40);
      expect(await problems(page, 'Full-window TIMS bench')).toEqual([]);
      expect(await writes(page)).toEqual([]);
    });
  });
}
