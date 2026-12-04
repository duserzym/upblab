import {test,expect} from '@playwright/test';
import {openWorkbench,panelBoxes,stableBoxes,writes,readyPlots} from './workbench-helpers';
import {problems} from './problems';
import {observeAxisText,expectNumericAxes} from './plot-axes';
for(const [width,height] of [[1440,900],[1280,800],[1024,640]])for(const theme of ['light','dark'])test(`TIMS workspace ${width}x${height} ${theme}`,async({page})=>{
  await page.setViewportSize({width,height});await openWorkbench(page,{store:{theme,themeChosen:true}});await expect.poll(()=>problems(page,'TIMS Review')).toEqual([]);
  await page.getByRole('button',{name:'Maximize Concordia',exact:true}).click();await readyPlots(page,1);const plot=page.locator('[data-panel=concordia]');const before=await panelBoxes(page);
  for(const mode of ['Wetherill','Tera-Wasserburg']){await plot.getByRole('radio',{name:mode,exact:true}).click();await plot.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'}).check();await plot.getByRole('button',{name:'Decay constants and band method',exact:true}).filter({visible:true}).first().focus();await expect(plot.getByTestId('decay-caption-popover').filter({visible:true})).toContainText('λ238');await expect(plot.getByTestId('review-plot')).toHaveAttribute('data-decay-band','true');stableBoxes(before,await panelBoxes(page));await plot.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'}).uncheck();}
  const chart=plot.getByTestId('review-plot');const original=await chart.getAttribute('data-viewport');await chart.hover();await page.mouse.wheel(0,-100);await expect(chart).not.toHaveAttribute('data-viewport',original!);await chart.dblclick();await expect(chart).toHaveAttribute('data-viewport',original!);
  await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Maximize Concordia',exact:true})).toBeVisible();
  const split=page.getByRole('separator',{name:'Resize panels second.first'}),value=await split.getAttribute('aria-valuenow');await split.focus();await page.keyboard.press('ArrowRight');await expect(split).not.toHaveAttribute('aria-valuenow',value!);await split.press('Home');await expect(split).toHaveAttribute('aria-valuenow','0.55');
  await page.getByRole('button',{name:'Reset layout',exact:true}).click();expect(await writes(page)).toEqual([]);await expect.poll(()=>problems(page,'TIMS Review')).toEqual([]);
});
test('splitter drag, pan and box zoom retain a contained workspace',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openWorkbench(page);const separator=page.getByRole('separator',{name:'Resize panels root'}),box=(await separator.boundingBox())!;await page.mouse.move(box.x+3,box.y+30);await page.mouse.down();await page.mouse.move(box.x+45,box.y+30);await page.mouse.up();await expect(separator).not.toHaveAttribute('aria-valuenow','0.2');await separator.dblclick();await expect(separator).toHaveAttribute('aria-valuenow','0.2');
  await page.getByRole('button',{name:'Maximize Concordia',exact:true}).click();
  const panel=page.locator('[data-panel=concordia]'),chart=panel.getByTestId('review-plot');
  await expect(chart).toHaveAttribute('data-tool','pan');
  // Use the actual plotting surface (excluding axes), once its canvas has
  // caught up with the maximized panel; do not rely on an arbitrary delay.
  await expect.poll(async()=>{
    const outer=(await chart.boundingBox())!,canvas=(await chart.locator('.uplot').boundingBox())!;
    return Math.abs(outer.width-canvas.width)<=1&&Math.abs(outer.height-canvas.height)<=1;
  }).toBe(true);
  const surface=chart.locator('.u-over'),b=(await surface.boundingBox())!,original=await chart.getAttribute('data-viewport');
  // Pan directly from Fit all. Panning is not clamped to the data bounds.
  await page.mouse.move(b.x+b.width*.6,b.y+b.height*.5);await page.mouse.down();
  await page.mouse.move(b.x+b.width*.65,b.y+b.height*.55);await page.mouse.up();
  await expect(chart).not.toHaveAttribute('data-viewport',original!);
  const panned=await chart.getAttribute('data-viewport');
  const from=JSON.parse(original!),to=JSON.parse(panned!);
  expect(to.x[0]).toBeLessThan(from.x[0]);expect(to.y[0]).toBeGreaterThan(from.y[0]);
  for(const axis of ['x','y'])expect(to[axis][1]-to[axis][0]).toBeCloseTo(from[axis][1]-from[axis][0],12);
  await panel.getByRole('button',{name:'Box zoom',exact:true}).click();
  const z=(await surface.boundingBox())!;
  await page.mouse.move(z.x+z.width*.3,z.y+z.height*.3);await page.mouse.down();
  await page.mouse.move(z.x+z.width*.7,z.y+z.height*.7);await page.mouse.up();
  await expect(chart).not.toHaveAttribute('data-viewport',panned!);
  const zoomed=JSON.parse((await chart.getAttribute('data-viewport'))!);
  for(const axis of ['x','y'])expect(zoomed[axis][1]-zoomed[axis][0]).toBeLessThan(to[axis][1]-to[axis][0]);
  await expect.poll(()=>problems(page,'Zoomed workspace')).toEqual([]);
  expect(await writes(page)).toEqual([]);
});
for(const [width,height] of [[1440,900],[1280,800],[1024,640]])for(const theme of ['light','dark'])test(`LA Review fits ${width}x${height} ${theme}`,async({page})=>{
  const {openReview}=await import('./review-helpers');await page.setViewportSize({width,height});await openReview(page,{store:{theme,themeChosen:true}});await expect.poll(()=>problems(page,'LA Review')).toEqual([]);
  const band=page.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'});await band.check();await page.getByRole('button',{name:'Decay constants and band method',exact:true}).filter({visible:true}).first().focus();await expect(page.getByTestId('decay-caption-popover').filter({visible:true})).toContainText('λ238');await band.uncheck();expect(await writes(page)).toEqual([]);
});

for(const [width,height] of [[1440,900],[1024,640]]){
  test(`TIMS numeric canvas axes ${width}x${height}`,async({page})=>{
    await page.setViewportSize({width,height});await observeAxisText(page);await openWorkbench(page);
    await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(10);
    const charts=page.getByTestId('review-plot');await expect(charts).toHaveCount(2);
    for(const chart of await charts.all())await expectNumericAxes(chart);
    await expect.poll(async()=>{const d=JSON.parse(await page.locator('[data-panel=concordia]').getByTestId('review-plot').getAttribute('data-drawn')??'{}');return d.__reference__?.paths>0&&d.__reference__?.labels>0;}).toBe(true);
    // Pan remains default; selection and zoom-axis controls live in overflow.
    const concordia=page.locator('[data-panel=concordia]');await expect(concordia.getByTestId('review-plot')).toHaveAttribute('data-tool','pan');
    await concordia.getByRole('button',{name:'More plot controls',exact:true}).click();
    await concordia.getByRole('radio',{name:'Box select',exact:true}).click();
    await expect(concordia.getByTestId('review-plot')).toHaveAttribute('data-tool','select');await page.keyboard.press('Escape');
  });
  test(`LA numeric canvas axes ${width}x${height}`,async({page})=>{
    const {openReview}=await import('./review-helpers');await page.setViewportSize({width,height});await observeAxisText(page);await openReview(page);
    await expectNumericAxes(page.getByTestId('review-plot'));
  });
}
for(const [width,height] of [[1440,900],[1280,800]])test(`TIMS header and puck triangle fit ${width}x${height}`,async({page})=>{
  await page.setViewportSize({width,height});await openWorkbench(page);
  const header=page.locator('.run-picker'),row=(await header.boundingBox())!;
  for(const control of [page.getByRole('radiogroup',{name:'Review method'}),page.getByLabel('TIMS run',{exact:true}),page.getByRole('searchbox',{name:'Search TIMS runs'}),page.getByRole('button',{name:'Refresh runs',exact:true}),page.getByRole('button',{name:'Stack plots',exact:true}),page.getByRole('button',{name:'Reset layout',exact:true})]){
    const box=(await control.boundingBox())!;expect(box.y).toBeGreaterThanOrEqual(row.y);expect(box.y+box.height).toBeLessThanOrEqual(row.y+row.height+1);
  }
  const reset=(await page.getByRole('button',{name:'Reset layout',exact:true}).boundingBox())!;expect(reset.x+reset.width).toBeCloseTo(row.x+row.width,0);
  await expect.poll(()=>page.locator('.puck-set.miniature').evaluate(node=>{
    const outer=node.getBoundingClientRect();return [...node.querySelectorAll('.puck,.capsule-label,.caption')].every(e=>{const b=e.getBoundingClientRect();return b.left>=outer.left-1&&b.right<=outer.right+1&&b.top>=outer.top-1&&b.bottom<=outer.bottom+1;});
  })).toBe(true);
  await expect(page.locator('[data-panel=left]')).not.toContainText('Date not recorded');
});

test('TIMS workspace waits for the requested overview and stored details before layout assertions',async({page})=>{
  const {openReview}=await import('./review-helpers');
  const {workbenchFixtures,reviewBatch}=await import('./fixtures/review5b');
  const path=Object.keys(workbenchFixtures).find(path=>path.startsWith('/v1/tims/reduction/fractions?')&&path.includes('fraction_ids='))!;
  await openReview(page,{fixtures:workbenchFixtures});
  await page.evaluate(path=>(window as unknown as {__fake:{holdApi(key:string):void}}).__fake.holdApi(`GET ${path}`),path);
  const requested=page.waitForFunction(path=>(window as unknown as {__fake:{calls:[string,{path?:string}|undefined][]}}).__fake.calls.some(([command,args])=>command==='api_get'&&args?.path===path),path,{timeout:5000});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();await requested;
  await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeDisabled();
  const table=page.getByRole('table',{name:'Individual results'});await expect(table.locator('tbody tr')).toHaveCount(0);
  await page.evaluate(path=>(window as unknown as {__fake:{releaseApi(key:string):void}}).__fake.releaseApi(`GET ${path}`),path);
  await expect(table.locator('tbody tr')).toHaveCount(reviewBatch.fractions.length);
  await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
  await expect(page.getByTestId('tims-capsule')).toHaveCount(reviewBatch.capsule_set.positions);
  await readyPlots(page);expect(await writes(page)).toEqual([]);
});
