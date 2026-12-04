import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {openReview,calls} from './review-helpers';
import {writes,readyPlots} from './workbench-helpers';
import {roundFixtures,roundFractions,roundDates,roundOverview,roundBatch,sampleId} from './fixtures/tims-round';
const after=process.env.TIMS_ROUND_SHOTS_DIR??'/Users/yimingzhang/Library/Application Support/Claude/side-session-notes/local_e9d5c060-5909-4bc2-9bff-301fc62d82e5/tims-view-round-2026-12-03/after';
async function open(page:Page,mean=true){
  const fixtures={...roundFixtures,...(!mean?{'/v1/tims/reduction/date-revisions/details':{items:roundDates.map(date=>({...date,canonical_results:JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(date.canonical_results)).filter(([key])=>key!=='weighted_mean')))})),missing_ids:[],remaining_ids:[],too_large_ids:[],partial:false}}:{})};
  await openReview(page,{fixtures});await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(roundFractions.length);
  for(const name of ['Capsules & chemistry','Fraction details']){const expand=page.getByRole('button',{name:`Expand ${name}`,exact:true});if(await expand.isVisible())await expand.click();}
  await readyPlots(page);
}
for(const [width,height] of [[1440,900],[1280,800]]){
  test(`ranked TIMS axes, sample grouping and trace round at ${width}`,async({page},info)=>{
    await page.setViewportSize({width,height});await open(page);
    const shot=async(name:string)=>{await mkdir(after,{recursive:true});await page.screenshot({path:join(after,`${info.project.name}-${width}-${name}.png`)});};
    await shot('pucks');
    const plot=page.getByTestId('ranked-dates'),selector=page.getByLabel('Ranked date axis');
    await expect(selector.locator('option')).toHaveCount(6);
    await expect(selector).toHaveValue('206Pb/238U date');
    await expect(plot).toHaveAttribute('data-error-bars','10');await expect(plot).toHaveAttribute('data-engine-mean','true');
    await expect(page.getByTestId('engine-mean-label')).toContainText('n = 8; MSWD = 1.1');
    const order=(await plot.getAttribute('data-fraction-order'))!.split(',');expect(order[0]).toBe(roundFractions[9].id);expect(order.at(-1)).toBe(roundFractions[8].id);
    expect((await plot.getAttribute('data-excluded'))!.split(',')).toEqual([roundFractions[9].id,roundFractions[8].id]);
    await page.getByRole('button',{name:'Maximize Ranked dates (± 2σ)',exact:true}).click();
    for(const [index,value] of (await selector.locator('option').evaluateAll(nodes=>nodes.map(node=>(node as HTMLOptionElement).value))).entries()){
      await selector.selectOption(value);await expect(plot).toHaveAttribute('data-error-bars','10');
      await expect(plot).toHaveAttribute('data-engine-mean',value==='206Pb/238U date'?'true':'false');
      if(value!=='206Pb/238U date')await expect(page.getByTestId('engine-mean-label')).toHaveCount(0);
      const drawing=page.locator('[data-panel=ranked] [data-testid=review-plot]');await expect.poll(async()=>Object.values(JSON.parse(await drawing.getAttribute('data-drawn')??'{}') as Record<string,{paths?:number}>).reduce((count,series)=>count+(series.paths??0),0)).toBeGreaterThanOrEqual(10);
      await expect(drawing).toHaveAttribute('data-decay-band',value==='206Pb/238U date'?'true':'false');
      await shot(`ranked-axis-${index+1}`);
    }
    await page.getByRole('button',{name:'Restore Ranked dates (± 2σ)',exact:true}).click();
    const details=page.locator('.tims-review [data-panel=right]');
    for(const name of ['Capsule','Spike','Blanks','Grain & spots','Metadata','History']){
      await details.getByRole('tab',{name,exact:true}).click();await expect(details.getByRole('tabpanel',{name,exact:true})).toBeVisible();await shot(`details-${name.toLowerCase().replaceAll(/[^a-z]+/g,'-')}`);
    }
    await details.getByRole('tab',{name:'Metadata',exact:true}).click();await details.getByRole('button',{name:'Maximize Fraction details',exact:true}).click();await expect(details.locator('[data-recipe-difference]')).toContainText('190 °C');await details.locator('[data-recipe-difference]').first().scrollIntoViewIfNeeded();await shot('methods');await details.getByRole('button',{name:'Restore Fraction details',exact:true}).click();
    await details.getByRole('tab',{name:'Grain & spots',exact:true}).click();await expect(details.getByTestId('grain-trace')).toBeVisible();await shot('grain-trace');
    const la=details.getByTestId('grain-trace').getByRole('button',{name:/Zircon_1/});
    await la.click();await expect(page.getByRole('radio',{name:'LA-ICP-MS',exact:true})).toHaveAttribute('aria-checked','true');
    await page.getByRole('button',{name:'Back to grain trace',exact:true}).click();
    await expect(page.getByRole('radio',{name:'TIMS',exact:true})).toHaveAttribute('aria-checked','true');
    await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
    await expect(page.locator(`tr[data-key="${roundFractions[0].id}"]`)).toHaveAttribute('aria-selected','true');
    await expect(page.getByRole('tabpanel',{name:'Grain & spots',exact:true})).toContainText('Grain trace');
    await page.getByRole('radio',{name:'By sample',exact:true}).click();await expect(page.getByRole('list',{name:'Sample TIMS fractions',exact:true}).getByRole('listitem')).toHaveCount(10);
    await expect(page.getByRole('list',{name:'Sample TIMS fractions',exact:true})).toContainText('Invented second set');await shot('by-sample');
    const paths=(await calls(page)).filter(([command])=>command==='api_get').map(([,args])=>String(args?.path));
    expect(paths.filter(path=>path===`/v1/fractions?limit=200&sample=${sampleId}`).length).toBeLessThanOrEqual(2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await writes(page)).toEqual([]);
  });
  test(`no engine mean is invented at ${width}`,async({page})=>{await page.setViewportSize({width,height});await open(page,false);await expect(page.getByTestId('ranked-dates')).toHaveAttribute('data-engine-mean','false');await expect(page.getByTestId('engine-mean-label')).toHaveCount(0);await expect(page.locator('[data-panel=ranked]')).toContainText('No engine weighted mean for this date.');});
}

// Restore a linked fraction that is deliberately not the first result. Gate the
// catalog to exercise both cached/fast and later-arriving run selection; a
// competing reload used to acknowledge the trace, then select the unlinked row.
for(const delayedCatalog of [false,true])test(`trace Back owns one run load, delayed catalog ${delayedCatalog}`,async({page})=>{
  const {acquisitions}=await import('./fixtures/review5b');
  const overviewPath=`/v1/tims/reduction/fractions?${new URLSearchParams({limit:'200',fraction_ids:acquisitions.map(a=>a.fraction_id).join(',')})}`;
  const catalogPath='/v1/tims/reduction/acquisitions?limit=200';
  const reordered=[roundOverview[2],...roundOverview.filter((_,index)=>index!==2)];
  await page.setViewportSize({width:1440,height:900});
  await openReview(page,{fixtures:{...roundFixtures,[overviewPath]:reordered}});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
  const details=page.locator('.tims-review [data-panel=right]');
  await page.locator(`tr[data-key="${roundFractions[0].id}"] button`).click();
  await details.getByRole('tab',{name:'Grain & spots',exact:true}).click();
  await details.getByTestId('grain-trace').getByRole('button',{name:/Zircon_1/}).click();
  await expect(page.getByRole('radio',{name:'LA-ICP-MS',exact:true})).toHaveAttribute('aria-checked','true');
  const before=(await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===overviewPath).length;
  const catalogBefore=(await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===catalogPath).length;
  if(delayedCatalog)await page.evaluate(path=>(window as unknown as {__fake:{holdApi(key:string):void}}).__fake.holdApi(`GET ${path}`),catalogPath);
  const restoreStarted=Date.now();
  await page.getByRole('button',{name:'Back to grain trace',exact:true}).click();
  if(delayedCatalog){
    await expect.poll(async()=>(await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===catalogPath).length).toBe(catalogBefore+1);
    await page.evaluate(path=>(window as unknown as {__fake:{releaseApi(key:string):void}}).__fake.releaseApi(`GET ${path}`),catalogPath);
  }
  await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
  await expect(page.locator(`tr[data-key="${roundFractions[0].id}"]`)).toHaveAttribute('aria-selected','true');
  await expect(details.getByTestId('grain-trace')).toBeVisible();
  await expect(details.getByRole('tabpanel',{name:'Grain & spots',exact:true})).not.toContainText('No registered grain link.');
  const overviewReads=(await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===overviewPath).length-before;
  expect(overviewReads).toBe(1);
  console.info(`Trace Back, delayed catalog ${delayedCatalog}: ${overviewReads} bounded overview read; ${Date.now()-restoreStarted} ms mocked browser restore.`);
  expect(await writes(page)).toEqual([]);
});

test('trace Back restores the overview identity before batch details arrive',async({page})=>{
  const {acquisitions}=await import('./fixtures/review5b');
  const overviewPath=`/v1/tims/reduction/fractions?${new URLSearchParams({limit:'200',fraction_ids:acquisitions.map(a=>a.fraction_id).join(',')})}`;
  const batchPath=`/v1/tims/batches/${roundBatch.id}`;
  const reordered=[roundOverview[2],...roundOverview.filter((_,index)=>index!==2)];
  await page.setViewportSize({width:1440,height:900});
  await openReview(page,{fixtures:{...roundFixtures,[overviewPath]:reordered}});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  const details=page.locator('.tims-review [data-panel=right]');
  await page.locator(`tr[data-key="${roundFractions[0].id}"] button`).click();
  await details.getByRole('tab',{name:'Grain & spots',exact:true}).click();
  await details.getByTestId('grain-trace').getByRole('button',{name:/Zircon_1/}).click();
  await expect(page.getByRole('radio',{name:'LA-ICP-MS',exact:true})).toHaveAttribute('aria-checked','true');
  const before=(await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===overviewPath).length;
  await page.evaluate(path=>(window as unknown as {__fake:{holdApi(key:string):void}}).__fake.holdApi(`GET ${path}`),batchPath);
  await page.getByRole('button',{name:'Back to grain trace',exact:true}).click();
  await expect(page.locator(`tr[data-key="${roundFractions[0].id}"]`)).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
  expect((await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===`/v1/fractions/${roundFractions[0].id}`)).toHaveLength(0);
  await page.evaluate(path=>(window as unknown as {__fake:{releaseApi(key:string):void}}).__fake.releaseApi(`GET ${path}`),batchPath);
  await expect(details.getByTestId('grain-trace')).toBeVisible();
  await expect(page.locator(`tr[data-key="${roundFractions[0].id}"]`)).toHaveAttribute('aria-selected','true');
  expect((await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===overviewPath).length-before).toBe(1);
  expect(await writes(page)).toEqual([]);
});
