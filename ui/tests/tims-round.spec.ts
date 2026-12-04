import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {openReview,calls} from './review-helpers';
import {writes,readyPlots} from './workbench-helpers';
import {roundFixtures,roundFractions,roundDates,sampleId} from './fixtures/tims-round';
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
    await details.getByRole('tab',{name:'Metadata',exact:true}).click();await expect(details.locator('[data-recipe-difference]')).toContainText('190 °C');await shot('methods');
    await details.getByRole('tab',{name:'Grain & spots',exact:true}).click();await expect(details.getByTestId('grain-trace')).toBeVisible();await shot('grain-trace');
    const la=details.getByTestId('grain-trace').getByRole('button',{name:/Zircon_1/});
    await la.click();await expect(page.getByRole('radio',{name:'LA-ICP-MS',exact:true})).toHaveAttribute('aria-checked','true');
    await page.getByRole('button',{name:'Back to grain trace',exact:true}).click();
    await expect(page.getByRole('radio',{name:'TIMS',exact:true})).toHaveAttribute('aria-checked','true');
    await expect(page.getByRole('tabpanel',{name:'Grain & spots',exact:true})).toContainText('Grain trace');
    await page.getByRole('radio',{name:'By sample',exact:true}).click();await expect(page.getByRole('list',{name:'Sample TIMS fractions',exact:true}).getByRole('listitem')).toHaveCount(10);
    await expect(page.getByRole('list',{name:'Sample TIMS fractions',exact:true})).toContainText('Invented second set');await shot('by-sample');
    const paths=(await calls(page)).filter(([command])=>command==='api_get').map(([,args])=>String(args?.path));
    expect(paths.filter(path=>path===`/v1/fractions?limit=200&sample=${sampleId}`).length).toBeLessThanOrEqual(2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await writes(page)).toEqual([]);
  });
  test(`no engine mean is invented at ${width}`,async({page})=>{await page.setViewportSize({width,height});await open(page,false);await expect(page.getByTestId('ranked-dates')).toHaveAttribute('data-engine-mean','false');await expect(page.getByTestId('engine-mean-label')).toHaveCount(0);await expect(page.locator('[data-panel=ranked]')).toContainText('No engine weighted mean for this date.');});
}
