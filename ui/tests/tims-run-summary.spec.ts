import {test,expect} from '@playwright/test';
import {openReview,calls} from './review-helpers';
import {writes,panelBoxes,stableBoxes} from './workbench-helpers';
import {workbenchFixtures,overview,reviewBatch,acquisitions} from './fixtures/review5b';
import type {RunSummary} from '../src/lib/tims-reduction-api';
const path='/v1/tims/reduction/runs?limit=200&q=';
const summary=(day:string,instrument='Invented TIMS'):RunSummary=>({
  id:JSON.stringify([day,instrument]),analysis_date:day,instrument,
  acquisition_count:20,fraction_count:10,samples:{count:1,items:[{id:'sample',label:'Invented'}]},
  batches:{count:0,items:[]},capsule_sets:{count:0,items:[]},current_revision_count:10,
  draft_revision_count:0,stale_revision_count:0,last_changed:'2026-11-30T12:00:00Z',
});
const newest=summary('2026-12-01'),older=summary('2026-11-30'),oldest=summary('2026-11-29');
const fractionPath=(run:RunSummary)=>`/v1/tims/reduction/fractions?${new URLSearchParams({limit:'200',run_key:run.id})}`;
for(const size of [{width:1440,height:900},{width:1280,height:800},{width:1024,height:640}]){
  test(`server run picker pages newest-first, searches and keeps proposal-state tabs stable at ${size.width}`,async({page})=>{
    await page.setViewportSize(size);
    await openReview(page,{fixtures:{...workbenchFixtures,[fractionPath(newest)]:overview,[fractionPath(older)]:overview,[fractionPath(oldest)]:overview},apiReplies:{
      [path]:{status:200,body:[newest,older],nextCursor:'opaque&next'},
      [path+'&after=opaque%26next']:{status:200,body:[oldest]},
      [path+'older']:{status:200,body:[older]},
    }});
    await page.getByRole('radio',{name:'TIMS',exact:true}).click();
    const picker=page.getByLabel('TIMS run',{exact:true});
    await expect(picker).toHaveValue(newest.id);
    await expect(picker.locator('option')).toHaveText(['Date: 1 Dec 2026. Instrument: Invented TIMS. Fractions: 10','Date: 30 Nov 2026. Instrument: Invented TIMS. Fractions: 10']);
    await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(reviewBatch.fractions.length);
    await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
    // Default colour and Capsule inspection need no sample-wide grain links.
    // (LA Review's mount-scoped fraction index, /v1/fractions?…&mount=, predates this round and is expected.)
    expect((await calls(page)).filter(([command,args])=>command==='api_get'&&(/^\/v1\/fractions\?.*\bsample=/.test(String(args?.path))||String(args?.path).includes('/loose-grains')))).toEqual([]);
    const initialBoxes=await panelBoxes(page);
    const nextPage='GET '+path+'&after=opaque%26next';
    await page.evaluate(key=>(window as unknown as {__fake:{holdApi:(key:string)=>void}}).__fake.holdApi(key),nextPage);
    await page.getByRole('button',{name:'Load more runs',exact:true}).click();
    await expect(page.locator('.tims-review [role=status]').first()).toContainText('Loading stored TIMS results');
    stableBoxes(initialBoxes,await panelBoxes(page));
    await page.evaluate(key=>(window as unknown as {__fake:{releaseApi:(key:string)=>void}}).__fake.releaseApi(key),nextPage);
    await expect(picker.locator('option')).toHaveText(['Date: 1 Dec 2026. Instrument: Invented TIMS. Fractions: 10','Date: 30 Nov 2026. Instrument: Invented TIMS. Fractions: 10','Date: 29 Nov 2026. Instrument: Invented TIMS. Fractions: 10']);
    await expect(page.getByRole('button',{name:'Load more runs',exact:true})).toHaveCount(0);
    stableBoxes(initialBoxes,await panelBoxes(page));
    await page.getByLabel('Search TIMS runs').fill('older');
    await expect(picker.locator('option')).toHaveCount(1);await expect(picker).toHaveValue(older.id);
    await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
    // Compact windows start with both rails collapsed; open the details rail first.
    const expand=page.getByRole('button',{name:'Expand Fraction details',exact:true});
    if(await expand.isVisible())await expand.click();
    const boxes=await panelBoxes(page);
    await page.getByRole('tab',{name:'Blanks',exact:true}).click();
    await expect(page.getByRole('tabpanel',{name:'Blanks',exact:true})).toContainText('Blank history');
    stableBoxes(boxes,await panelBoxes(page));
    for(const tab of ['Metadata','Spike','Capsule']){await page.getByRole('tab',{name:tab,exact:true}).click();stableBoxes(boxes,await panelBoxes(page));}
    expect((await calls(page)).filter(([command,args])=>command==='api_get'&&String(args?.path).startsWith('/v1/tims/reduction/acquisitions?'))).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await page.locator('.tims-review').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
    expect(await writes(page)).toEqual([]);
  });
}
for(const status of [404,405])test(`run summaries fall back on ${status} and page acquisitions read only`,async({page})=>{
  const firstFractions=`/v1/tims/reduction/fractions?${new URLSearchParams({limit:'200',fraction_ids:acquisitions.slice(0,5).map(a=>a.fraction_id).join(',')})}`;
  await openReview(page,{fixtures:{...workbenchFixtures,[firstFractions]:overview.slice(0,5)},apiReplies:{[path]:{status,body:{detail:'Synthetic old server'}},
    '/v1/tims/reduction/acquisitions?limit=200':{status:200,body:acquisitions.slice(0,5),nextCursor:'legacy-next'},
    '/v1/tims/reduction/acquisitions?limit=200&after=legacy-next':{status:200,body:acquisitions.slice(5)},
  }});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  const table=page.getByRole('table',{name:'Individual results'});
  await expect(table.locator('tbody tr')).toHaveCount(5);
  await page.getByRole('button',{name:'Load more runs',exact:true}).click();
  await expect(page.getByRole('button',{name:'Load more runs',exact:true})).toHaveCount(0);
  await expect(table.locator('tbody tr')).toHaveCount(10);
  const requests=(await calls(page)).filter(([command])=>command==='api_get').map(([,args])=>args?.path);
  expect(requests.filter(p=>p===path)).toHaveLength(1);
  expect(requests).toContain('/v1/tims/reduction/acquisitions?limit=200&after=legacy-next');
  expect(await writes(page)).toEqual([]);
});

test('requested grain-link failures stay in the legend while the run catalog loads',async({page})=>{
  const registry='/v1/fractions?limit=200&sample='+overview[0].sample_id;
  const loose='/v1/samples/'+overview[0].sample_id+'/loose-grains?limit=200';
  await openReview(page,{fixtures:{...workbenchFixtures,[fractionPath(newest)]:overview},apiReplies:{
    [path]:{status:200,body:[newest],nextCursor:'next'},
    [path+'&after=next']:{status:200,body:[older]},
    [registry]:{status:401,body:{detail:'Synthetic grain registry sign-in expired'}},
    [loose]:{status:401,body:{detail:'Synthetic loose registry sign-in expired'}},
  }});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
  expect((await calls(page)).filter(([command,args])=>command==='api_get'&&[registry,loose].includes(String(args?.path)))).toEqual([]);
  await page.getByLabel('Colour',{exact:true}).selectOption('grain');
  const root=page.locator('.tims-review');
  await expect(root.locator('[data-panel=left]')).toContainText('Fraction grain links unavailable');
  await expect(root.locator('[data-panel=left]')).toContainText('401');
  const next='GET '+path+'&after=next';
  await page.evaluate(key=>(window as unknown as {__fake:{holdApi(key:string):void}}).__fake.holdApi(key),next);
  await page.getByRole('button',{name:'Load more runs',exact:true}).click();
  await expect(root.locator('[role=status]').first()).toContainText('Loading stored TIMS results');
  await expect(root.locator('[role=status]').first()).not.toContainText('grain links');
  await page.evaluate(key=>(window as unknown as {__fake:{releaseApi(key:string):void}}).__fake.releaseApi(key),next);
  await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();
  expect((await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===registry)).toHaveLength(1);
  expect((await calls(page)).filter(([command,args])=>command==='api_get'&&args?.path===loose)).toHaveLength(1);
  expect(await writes(page)).toEqual([]);
});
