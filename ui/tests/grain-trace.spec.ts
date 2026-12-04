import { test, expect } from '@playwright/test';
import { calls, openReview } from './review-helpers';
import { timsReviewFixtures,timsFraction,timsGrainFraction } from './fixtures/review';
import { atlasFixtures } from './fixtures/tims-atlas';
import { atlasStatusFixture } from './fixtures/atlas-sync';
import { routeTimsAtlas } from './tims-atlas-helpers';
for(const [width,height] of [[1440,900],[1280,800]]) {
  test(`grain trace follows registered image links and returns at ${width} × ${height}`,async({page})=>{
    await page.setViewportSize({width,height});
    await routeTimsAtlas(page);
    await openReview(page,{fixtures:{...timsReviewFixtures,...atlasFixtures,'/v1/grains/grain-1/fractions?limit=500':[timsFraction,timsGrainFraction]}});
    await page.locator('[data-spot-key="acq-1"]').click();
    const trace=page.getByTestId('grain-trace');
    await expect(trace).toBeVisible();
    await expect(trace).toContainText('LA-ICP-MS spots');
    await expect(trace).toContainText('TIMS fractions');
    await expect(trace.getByRole('button',{name:/Zircon_1/})).toBeVisible();
    // The existing viewer handshake enables the read-only open-project command.
    await page.evaluate(event=>(window as unknown as {__emit:(type:string,payload:unknown)=>void}).__emit('lab-bridge://notify',{event:{...event,mode:'view',state:'clean'},source:'grainatlas'}),atlasStatusFixture);
    await trace.getByRole('button',{name:'Open grain image',exact:true}).click();
    await expect(page.getByRole('region',{name:'Atlas viewer',exact:true})).toBeVisible();
    await expect.poll(async()=> (await calls(page)).filter(([command,args])=>command==='module_command'&&(args?.command as {type:string})?.type==='focus-grain').at(-1)?.[1]?.command).toMatchObject({project:'project-demo',grain:'atlas-grain-1'});
    await page.getByRole('button',{name:'Back to grain trace',exact:true}).click();
    await expect(page.getByTestId('review-details').getByRole('heading',{name:'Zircon_1',exact:true})).toBeVisible();
    await expect(trace).toBeVisible();
    // Selecting a registered spot in the SEM viewer reaches the same trace.
    await page.evaluate(()=>(window as unknown as {__emit:(type:string,payload:unknown)=>void}).__emit('lab-bridge://notify',{event:{type:'lab.spot.selected',project:'project-demo',spot:'atlas-1',via:'user'},source:'grainatlas'}));
    await expect(trace).toBeVisible();
    expect(await trace.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}
