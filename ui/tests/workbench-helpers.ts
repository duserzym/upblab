import {expect,type Page} from '@playwright/test';
import {openReview} from './review-helpers';
import {workbenchFixtures,reviewBatch} from './fixtures/review5b';
import type {FakeOptions} from './fake-tauri';
export const writes=(page:Page)=>page.evaluate(()=>(window as unknown as {__fake:{writes:{method:string;path:string;body:unknown;idempotencyKey?:string}[]}}).__fake.writes);
export async function openWorkbench(page:Page,options:{compile?:boolean;apiReplies?:FakeOptions['apiReplies'];store?:Record<string,unknown>}={}){
  await openReview(page,{fixtures:workbenchFixtures,apiReplies:options.apiReplies,store:options.store});
  if(options.compile){await page.getByRole('tab',{name:'Compile',exact:true}).click();await expect(page.getByTestId('compile-view')).toBeVisible();}
  else{await page.getByRole('radio',{name:'TIMS',exact:true}).click();await expect(page.getByLabel('TIMS run',{exact:true})).toBeEnabled();const table=page.getByRole('table',{name:'Individual results'});await expect(table).toBeVisible();await expect(table.locator('tbody tr')).toHaveCount(reviewBatch.fractions.length);await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();await expect(page.getByTestId('tims-capsule')).toHaveCount(reviewBatch.capsule_set.positions);}
}
export async function panelBoxes(page:Page){return page.locator('.workspace:visible .workspace-panel').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {id:n.getAttribute('data-panel'),x:r.x,y:r.y,w:r.width,h:r.height};}));}
export function stableBoxes(a:Awaited<ReturnType<typeof panelBoxes>>,b:Awaited<ReturnType<typeof panelBoxes>>){expect(b.length).toBe(a.length);for(let i=0;i<a.length;i++)for(const k of ['x','y','w','h'] as const)expect(Math.abs(a[i][k]-b[i][k])).toBeLessThanOrEqual(2);}
