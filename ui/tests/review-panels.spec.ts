import {expect, test, type Page} from '@playwright/test';
import {openReview, calls, reviewLayoutChoices, plotControls, inside} from './review-helpers';
import {openWorkbench, readyPlots, writes} from './workbench-helpers';
import {problems} from './problems';

const panel = (page:Page, id:string) => page.locator(`[data-review-panel="${id}"]`);
async function panels(page:Page) {
  const trigger = page.getByRole('button',{name:'Panels',exact:true});
  if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
  const menu = page.getByRole('menu',{name:'Panels',exact:true});
  await expect(menu).toBeVisible();
  return menu;
}
async function resetLA(page:Page) {
  const layout = await reviewLayoutChoices(page);
  await layout.getByRole('button',{name:'Reset layout',exact:true}).click();
}
async function canvasFits(owner:import('@playwright/test').Locator) {
  const chart = owner.getByTestId('review-plot');
  await expect.poll(() => chart.evaluate(e => {
    const canvas=e.querySelector('.uplot'), r=e.getBoundingClientRect(), c=canvas?.getBoundingClientRect();
    return !!c && r.width > 100 && r.height > 80 && Math.abs(r.width-c.width)<=1 && Math.abs(r.height-c.height)<=1;
  })).toBe(true);
  await inside(chart,owner);
}
for (const [width,height] of [[1280,800],[1512,982]]) {
  test(`LA Review closes and restores every optional panel, saves and resets ${width}x${height}`, async ({page}) => {
    await page.setViewportSize({width,height});
    await openReview(page,{persistStore:true,store:{reviewSplit:true}});
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await canvasFits(panel(page,'plots'));
    const initial = await page.locator('[data-review-panel]:visible').evaluateAll(nodes => nodes.map(node => ({id:node.getAttribute('data-review-panel'),box:node.getBoundingClientRect().toJSON()})));
    for (const [id,title] of [['spots','Spots'],['details','Spot metadata'],['images','SEM images']]) {
      const before=await panel(page,id).boundingBox();
      await panel(page,id).getByRole('button',{name:`Close ${title}`,exact:true}).click();
      await expect(panel(page,id)).toBeHidden();
      const menu=await panels(page),item=menu.getByRole('menuitemcheckbox',{name:title,exact:true});
      await expect(item).toHaveAttribute('aria-checked','false');
      await item.click();
      await expect(item).toHaveAttribute('aria-checked','true');
      await page.keyboard.press('Escape');
      await expect(panel(page,id)).toBeVisible();
      await expect.poll(()=>panel(page,id).boundingBox()).toEqual(before);
    }
    await expect(panel(page,'plots').getByRole('button',{name:'Close Age & plots',exact:true})).toBeDisabled();
    const menu=await panels(page);
    await expect(menu.getByRole('menuitemcheckbox',{name:'Age & plots',exact:true})).toHaveAttribute('aria-disabled','true');
    const lastPlot=menu.getByRole('menuitemcheckbox',{name:'Age & plots',exact:true});
    await lastPlot.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect(lastPlot).toHaveAttribute('aria-checked','true');
    await expect(panel(page,'plots')).toBeVisible();
    await page.keyboard.press('Escape');
    for (const id of ['spots','images']) await panel(page,id).getByRole('button',{name:`Close ${id==='spots'?'Spots':'SEM images'}`,exact:true}).click();
    await expect.poll(async()=> (await panel(page,'plots').boundingBox())!.width / (await page.locator('.dock:visible').boundingBox())!.width).toBeGreaterThanOrEqual(.9);
    await canvasFits(panel(page,'plots'));
    await expect.poll(async()=> (await calls(page)).some(([command,args])=>command==='module_hide'&&args?.module==='images')).toBe(true);
    await page.reload();
    await expect(panel(page,'plots')).toBeVisible();
    await expect(panel(page,'spots')).toBeHidden();await expect(panel(page,'images')).toBeHidden();
    await expect.poll(async()=> (await panel(page,'plots').boundingBox())!.width / (await page.locator('.dock:visible').boundingBox())!.width).toBeGreaterThanOrEqual(.9);
    for (const title of ['Spots','SEM images']) await (await panels(page)).getByRole('menuitemcheckbox',{name:title,exact:true}).click();
    await page.keyboard.press('Escape');
    // Resize with another panel closed: reopening preserves that panel and the new split.
    await panel(page,'details').getByRole('button',{name:'Close Spot metadata',exact:true}).click();
    const divider=page.locator('.dock:visible [role=separator]').first();
    await divider.focus();await page.keyboard.press('ArrowRight');
    await (await panels(page)).getByRole('menuitemcheckbox',{name:'Spot metadata',exact:true}).click();
    await page.keyboard.press('Escape');
    await expect(panel(page,'details')).toBeVisible();
    await resetLA(page);
    await expect.poll(()=>page.locator('[data-review-panel]:visible').evaluateAll(nodes => nodes.map(node => ({id:node.getAttribute('data-review-panel'),box:node.getBoundingClientRect().toJSON()})))).toEqual(initial);
    await expect.poll(()=>problems(page,'Review panels')).toEqual([]);
  });

  test(`TIMS Review closes and restores all panels and protects its last plot ${width}x${height}`, async ({page}) => {
    await page.setViewportSize({width,height});await openWorkbench(page,{persistStore:true});
    const workspace=page.locator('[data-viewer="review-tims"]');
    for (const [id,title] of [['left','Capsules & chemistry'],['right','Fraction details'],['table','Individual results'],['ranked','Ranked dates (± 2σ)'],['concordia','Concordia']]) {
      const owner=workspace.locator(`[data-panel="${id}"]`),before=await owner.boundingBox();
      await owner.getByRole('button',{name:`Close ${title}`,exact:true}).click();
      await expect(owner).toBeHidden();
      const item=(await panels(page)).getByRole('menuitemcheckbox',{name:title,exact:true});
      await expect(item).toHaveAttribute('aria-checked','false');await item.click();
      await page.keyboard.press('Escape');
      await expect.poll(()=>owner.boundingBox()).toEqual(before);
    }
    await workspace.getByRole('button',{name:'Close Ranked dates (± 2σ)',exact:true}).click();
    await expect(workspace.getByRole('button',{name:'Close Concordia',exact:true})).toBeDisabled();
    await workspace.getByRole('button',{name:'Maximize Concordia',exact:true}).click();
    await expect(page.getByRole('button',{name:'Panels',exact:true})).toBeVisible();
    await page.keyboard.press('Escape');
    await page.reload();await page.getByRole('radio',{name:'TIMS',exact:true}).click();
    await expect(workspace).toBeVisible();await expect(workspace.locator('[data-panel="ranked"]')).toBeHidden();
    await page.getByRole('button',{name:'Reset layout',exact:true}).click();
    await expect(workspace.locator('[data-panel="ranked"]')).toBeVisible();
    await readyPlots(page);
    expect(await writes(page)).toEqual([]);
    await expect.poll(()=>problems(page,'TIMS panels')).toEqual([]);
  });
}

test('Panels supports arrows, Home/End, typeahead, Space and Escape with focus return', async ({page}) => {
  await openReview(page,{store:{reviewSplit:true}});
  const trigger=page.getByRole('button',{name:'Panels',exact:true});
  await trigger.focus();await page.keyboard.press('ArrowDown');
  const menu=page.getByRole('menu',{name:'Panels',exact:true});
  await expect(menu.getByRole('menuitemcheckbox',{name:'Spots',exact:true})).toBeFocused();
  await page.keyboard.press('End');await expect(menu.getByRole('menuitemcheckbox',{name:'SEM images',exact:true})).toBeFocused();
  await page.keyboard.press('Home');await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitemcheckbox',{name:'Age & plots',exact:true})).toBeFocused();
  await page.keyboard.press('s');await expect(menu.getByRole('menuitemcheckbox',{name:'Spot metadata',exact:true})).toBeFocused();
  await page.keyboard.press('Space');await expect(panel(page,'details')).toBeHidden();
  await page.keyboard.press('Space');await expect(panel(page,'details')).toBeVisible();
  await page.keyboard.press('Escape');await expect(menu).toBeHidden();await expect(trigger).toBeFocused();
});

test('Concordia fills wide and tall panels, optionally retaining data aspect through resize', async ({page}) => {
  await page.setViewportSize({width:1512,height:982});await openReview(page,{store:{reviewSplit:true},persistStore:true});
  for (const [id,title] of [['spots','Spots'],['details','Spot metadata'],['images','SEM images']]) await panel(page,id).getByRole('button',{name:`Close ${title}`,exact:true}).click();
  const owner=panel(page,'plots'),chart=owner.getByTestId('review-plot');
  await canvasFits(owner);
  const controls=await plotControls(owner),lock=controls.getByRole('checkbox',{name:'Lock aspect',exact:true});
  await expect(lock).not.toBeChecked();await lock.check();await page.keyboard.press('Escape');
  const aspect=()=>chart.evaluate(e=>{const b=JSON.parse(e.getAttribute('data-display-bounds')!) as {x:number[];y:number[]},p=JSON.parse(e.getAttribute('data-plot-pixels')!);return (b.x[1]-b.x[0])/(b.y[1]-b.y[0])*p.height/p.width;});
  await expect(chart).toHaveAttribute('data-lock-aspect','true');const before=await aspect();
  await page.setViewportSize({width:800,height:1200});await canvasFits(owner);
  await expect.poll(async()=>Math.abs((await aspect())/before-1)).toBeLessThan(.005);
  await page.setViewportSize({width:1512,height:982});await canvasFits(owner);
  await expect.poll(async()=>Math.abs((await aspect())/before-1)).toBeLessThan(.005);
  await page.reload();await expect(panel(page,'plots').getByTestId('review-plot')).toHaveAttribute('data-lock-aspect','true');
});
