import {test,expect} from '@playwright/test';
import {openReview} from './review-helpers';
import {viewerKey} from '../src/lib/workspace-layout';
import {realFixtures,realSaved,realSample,realLaser} from './fixtures/compile-real-shape';
const accountKey=viewerKey('http://localhost:8000','invented-account','compile-selection');
const remembered={version:1,samples:[realSample],included:realSaved.spec.datasets.map(ref=>`${ref.kind}:${ref.ref_id}`),selected:null};
async function selection(page:import('@playwright/test').Page){return page.evaluate(key=>JSON.parse((window as unknown as {__fake:{store:{viewerWorkspaces:Record<string,string>}}}).__fake.store.viewerWorkspaces[key]),accountKey);}
for(const start of ['signed-out','offline','partial'])test(`saved source choices survive ${start} startup and full sign-in restoration`,async({page})=>{
 const replies=start==='offline'?{[`/v1/samples/${realSample}/results?limit=200`]:{status:503,body:{detail:'Invented server unavailable'}},[`/v1/tims/reduction/fractions?limit=200&sample_id=${realSample}`]:{status:503,body:{detail:'Invented server unavailable'}}}:start==='partial'?{[`/v1/samples/${realSample}/results?limit=200`]:{status:200,body:{rows:realLaser.slice(0,3)},nextCursor:'invented-later-page'}}:{};
 await openReview(page,{signedIn:start!=='signed-out',waitForSpots:false,persistStore:true,fixtures:realFixtures,store:{lastTab:'compile',viewerWorkspaces:{[accountKey]:JSON.stringify(remembered)}},apiReplies:replies});
 const compile=page.getByTestId('compile-view');await expect(compile).toBeVisible();
 if(start!=='signed-out')await expect(compile.locator('.unavailable-source')).not.toHaveCount(0);else await expect(compile).toContainText('Sign in to restore remembered account sources. Saved selections are unchanged.');
 expect(await selection(page)).toEqual(remembered);
 await page.evaluate(async()=>{
   const fake=(window as unknown as {__fake:{apiReplies:Record<string,unknown>}}).__fake;
   for(const key of Object.keys(fake.apiReplies))if(key.includes('/results?')||key.includes('/reduction/fractions?'))delete fake.apiReplies[key];
   const path='/src/lib/identity.svelte.ts';const {identity}=await import(path);
   identity.state={signedIn:true,account:{id:'invented-account',username:'demo',display_name:'Invented analyst'},offline:false};identity.revision++;
 });
 await expect(compile.locator('.unavailable-source')).toHaveCount(0);
 await expect(compile.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(295);
 expect(await selection(page)).toEqual(remembered);
 const expand=compile.getByRole('button',{name:'Expand Datasets & filters',exact:true});if(await expand.isVisible())await expand.click();
 await expect(compile.getByRole('checkbox',{name:/^Include /})).toHaveCount(8);
 for(const tick of await compile.getByRole('checkbox',{name:/^Include /}).all())await expect(tick).toBeChecked();
});
