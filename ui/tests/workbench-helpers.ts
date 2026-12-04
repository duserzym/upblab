import {expect,type Page} from '@playwright/test';
import {openReview} from './review-helpers';
import {workbenchFixtures,reviewBatch} from './fixtures/review5b';
import type {FakeOptions} from './fake-tauri';
export const writes=(page:Page)=>page.evaluate(()=>(window as unknown as {__fake:{writes:{method:string;path:string;body:unknown;idempotencyKey?:string}[]}}).__fake.writes);
export async function openWorkbench(page:Page,options:{persistStore?:boolean;compile?:boolean;peopleAllowed?:boolean;apiReplies?:FakeOptions['apiReplies'];store?:Record<string,unknown>}={}){
  await openReview(page,{fixtures:workbenchFixtures,persistStore:options.persistStore,apiReplies:options.apiReplies,store:options.store,peopleAllowed:options.peopleAllowed});
  if(options.compile){await page.getByRole('tab',{name:'Compile',exact:true}).click();await expect(page.getByTestId('compile-view')).toBeVisible();}
  else{
    // Native fake API calls do not produce HTTP response events. Observe the
    // persistent call log before switching methods, then await rendered details.
    const overviewRequested=page.waitForFunction(()=>(window as unknown as {__fake:{calls:[string,{path?:string}|undefined][]}}).__fake.calls.some(([command,args])=>command==='api_get'&&args?.path?.startsWith('/v1/tims/reduction/fractions?')),undefined,{timeout:5000});
    await page.getByRole('radio',{name:'TIMS',exact:true}).click();await overviewRequested;await expect(page.getByLabel('TIMS run',{exact:true})).toBeEnabled();const table=page.getByRole('table',{name:'Individual results'});await expect(table).toBeVisible();await expect(table.locator('tbody tr')).toHaveCount(reviewBatch.fractions.length);await expect(page.getByRole('button',{name:'Refresh runs',exact:true})).toBeEnabled();await expect(page.getByTestId('tims-capsule')).toHaveCount(reviewBatch.capsule_set.positions);await readyPlots(page);}
}
export async function panelBoxes(page:Page){return page.locator('.workspace:visible .workspace-panel').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {id:n.getAttribute('data-panel'),x:r.x,y:r.y,w:r.width,h:r.height};}));}
export function stableBoxes(a:Awaited<ReturnType<typeof panelBoxes>>,b:Awaited<ReturnType<typeof panelBoxes>>){expect(b.length).toBe(a.length);for(let i=0;i<a.length;i++)for(const k of ['x','y','w','h'] as const)expect(Math.abs(a[i][k]-b[i][k])).toBeLessThanOrEqual(2);}

/** ResizeObserver/uPlot may settle after rows and capsule geometry arrive. */
export async function readyPlots(page:Page,expected=2){
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
  await expect.poll(()=>page.locator('.workspace:visible [data-testid=review-plot]').evaluateAll((nodes,expected)=>{const charts=nodes.filter(node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0;});return charts.length===expected&&charts.every(chart=>{
    const canvas=chart.querySelector('.uplot'),outer=chart.getBoundingClientRect(),inner=canvas?.getBoundingClientRect();
    const drawn=JSON.parse(chart.getAttribute('data-drawn')??'{}') as Record<string,{points?:number}>;
    return !!inner&&outer.width>0&&outer.height>0&&Math.abs(outer.width-inner.width)<=1&&Math.abs(outer.height-inner.height)<=1&&Object.values(drawn).some(series=>(series.points??0)>0);
  });},expected),{message:'Visible TIMS plots have drawn stored points at the current panel size'}).toBe(true);
}
