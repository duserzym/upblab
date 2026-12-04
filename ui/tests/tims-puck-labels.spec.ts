import {test, expect} from '@playwright/test';
import {openReview} from './review-helpers';
import {workbenchFixtures, reviewBatch} from './fixtures/review5b';

// Synthetic capsule identifiers only. Exercise the compact Review rail where
// the original 22 px boxes hid K10–K15 behind an ellipsis.
for (const [width, height] of [[1440, 900], [1280, 800]]) {
  for (const longNames of [false, true]) {
    test(`complete puck names at ${width} × ${height}, long names ${longNames}`, async ({page}) => {
      await page.setViewportSize({width, height});
      const labels = Array.from({length: 15}, (_, i) => longNames ? `AB${String(i + 1).padStart(2, '0')}-3` : `K${i + 1}`);
      const batch = {...reviewBatch, capsule_set: {...reviewBatch.capsule_set, capsule_labels: labels}};
      await openReview(page, {fixtures: {...workbenchFixtures, [`/v1/tims/batches/${batch.id}`]: batch}});
      await page.getByRole('radio', {name: 'TIMS', exact: true}).click();
      const expand = page.getByRole('button', {name: 'Expand Capsules & chemistry', exact: true});
      if (await expand.isVisible()) await expand.click();
      const board = page.locator('.tims-review [data-panel=left] .puck-set');
      await expect(board.getByTestId('tims-capsule')).toHaveCount(15);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expect(board.locator('.capsule-label strong')).toHaveText(labels);
      await expect.poll(()=>board.evaluate(node=>{
        const outer=node.getBoundingClientRect(),pucks=[...node.querySelectorAll('.puck')].map(p=>p.getBoundingClientRect());
        return pucks.length===3&&pucks[0].top<pucks[1].top&&Math.abs(pucks[1].top-pucks[2].top)<=1
          &&pucks[1].left<pucks[2].left&&pucks.every(p=>p.left>=outer.left-1&&p.right<=outer.right+1&&p.top>=outer.top-1&&p.bottom<=outer.bottom+1);
      })).toBe(true);
      for (const name of labels) {
        const label = board.locator('.capsule-label strong').filter({hasText: new RegExp(`^${name}$`)});
        await label.scrollIntoViewIfNeeded();
        const fits = await label.evaluate(node => {
          const css = getComputedStyle(node), box = node.getBoundingClientRect();
          const range = document.createRange(); range.selectNodeContents(node);
          const text = range.getBoundingClientRect();
          return css.textOverflow !== 'ellipsis' && css.overflow !== 'hidden'
            && node.scrollWidth <= node.clientWidth + 1 && text.width <= box.width + 1
            && text.height <= box.height + 1;
        });
        expect(fits, `${name} has its complete readable name`).toBe(true);
      }
      const collisions = await board.evaluate(node => {
        const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5;
        const labels = [...node.querySelectorAll('.capsule-label')].map(n => n.getBoundingClientRect());
        const wells = [...node.querySelectorAll('.well')].map(n => n.getBoundingClientRect());
        return labels.some((label, i) => labels.slice(i + 1).some(other => overlaps(label, other)) || wells.some(well => overlaps(label, well)));
      });
      expect(collisions).toBe(false);
      expect(await board.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}
