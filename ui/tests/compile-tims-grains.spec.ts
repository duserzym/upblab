import { test, expect, type Page } from '@playwright/test';
import { openReview } from './review-helpers';
import { writes, readyPlots } from './workbench-helpers';
import { focusedFixtures, focusedSample, focusedName, focusedGrains } from './fixtures/compile-tims-grains';
import { saved } from './fixtures/review5b';
import { problems } from './problems';
const root=(page:Page)=>page.getByTestId('compile-view');
const targets=(page:Page,panel='concordia')=>root(page).locator(`[data-panel=${panel}] .point-target`);
async function selectSample(page:Page){
 await openReview(page,{fixtures:focusedFixtures,persistStore:true,apiReplies:{'POST /v1/compilations':{status:201,body:saved}}});
 await page.getByRole('tab',{name:'Compile',exact:true}).click();
 await root(page).getByLabel('Colour',{exact:true}).selectOption('grain');
 await root(page).getByLabel('Compile sample',{exact:true}).selectOption(focusedSample);
 await expect(root(page).getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(45);
 await expect(root(page).getByRole('region',{name:'Grain legend'})).toContainText('Invented registered mount / G1');
 await readyPlots(page,3);
}
async function captureLabels(page:Page){
 const compile=root(page);return {
  legend:await compile.getByRole('region',{name:'Grain legend'}).locator('.grain-entry').allTextContents(),
  samples:await compile.locator('.sample-label').allTextContents(),
  datasets:await compile.locator('.dataset-title').allTextContents(),
  tims:await compile.locator('.dataset-method').allTextContents(),
 };
}
async function assertFocused(page:Page){
 const compile=root(page);await expect(targets(page)).toHaveCount(12);
 await expect(targets(page,'ranked')).toHaveCount(12);
 await expect(compile.getByRole('status').filter({hasText:'3 grains with TIMS dates'})).toHaveText('3 grains with TIMS dates · 9 laser spots · 3 TIMS fractions');
 const legend=compile.getByRole('region',{name:'Grain legend'});
 await expect(legend.locator('.grain-entry')).toHaveCount(3);await expect(legend).not.toContainText('No grain link');
 const inks:string[]=[];
 for(const grain of focusedGrains){
  const styles=await targets(page).evaluateAll((nodes,id)=>nodes.filter(node=>node.getAttribute('data-grain-id')===id).map(node=>JSON.parse(node.getAttribute('data-grain-style')!)),grain);
  expect(styles.length).toBeGreaterThanOrEqual(3);expect(new Set(styles.map(style=>style.ink)).size).toBe(1);inks.push(styles[0].ink);
  const legendInk=await legend.locator(`[data-grain-id="${grain}"] svg path`).getAttribute('stroke');expect(legendInk).toBe(styles[0].ink);
 }
 expect(new Set(inks).size).toBe(3);
}
async function fitRange(page:Page,panel:string,axis:'x'|'y',low:number,high:number){
 const chart=root(page).locator(`[data-panel=${panel}] [data-testid=review-plot]`);
 await expect.poll(async()=>{const bounds=JSON.parse((await chart.getAttribute('data-viewport'))!);return bounds[axis][1]-bounds[axis][0];}).toBeLessThan(high-low);
 const bounds=JSON.parse((await chart.getAttribute('data-viewport'))!);
 expect(bounds[axis][0]).toBeGreaterThan(low);expect(bounds[axis][1]).toBeLessThan(high);
}
async function csv(page:Page){
 // Observe the exact Blob delivered to the browser's download boundary.
 await page.evaluate(()=>{
  const create=URL.createObjectURL;
  (window as unknown as {__compileCsv:Promise<string>}).__compileCsv=new Promise(resolve=>{
   URL.createObjectURL=blob=>{URL.createObjectURL=create;if(blob instanceof Blob)void blob.text().then(resolve);return create(blob);};
  });
 });
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV',exact:true}).click();await download;
 return page.evaluate(()=>(window as unknown as {__compileCsv:Promise<string>}).__compileCsv);
}
for(const [width,height] of [[1512,982],[1440,900],[1280,800]])test(`TIMS-dated grain view restores full labels and fits ${width}x${height}`,async({page})=>{
 await page.setViewportSize({width,height});await selectSample(page);
 const labels=await captureLabels(page);expect(labels.samples).toEqual([focusedName]);
 expect(JSON.stringify(labels)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
 expect(labels.tims.join(' ')).not.toMatch(/Unknown analysis date|Date: Not recorded/);
 const beforeCsv=await csv(page);
 // Save as new twice keeps the form shape identical while testing the actual
 // UI write boundary. The viewer setting is deliberately absent from the spec.
 await root(page).getByLabel('Compilation name',{exact:true}).fill('Invented focused comparison');
 await root(page).getByRole('button',{name:'Save',exact:true}).click();
 await expect.poll(async()=>(await writes(page)).filter(write=>write.path==='/v1/compilations').length).toBe(1);
 const beforeSpec=(await writes(page)).find(write=>write.path==='/v1/compilations')!.body as {spec:unknown};
 const filter=root(page).getByRole('checkbox',{name:'Grains with TIMS dates',exact:true});await filter.check();await assertFocused(page);
 await fitRange(page,'concordia','x',.6,.9);await fitRange(page,'ranked','y',540,560);await fitRange(page,'density','x',540,560);
 const concordia=root(page).locator('[data-panel=concordia]');
 // A manual zoom must also reset when switching the view, in both diagrams.
 for(const diagram of ['Wetherill','Tera-Wasserburg']){
  await concordia.getByRole('radio',{name:diagram,exact:true}).click();
  await expect(targets(page)).toHaveCount(12);
  const chart=concordia.getByTestId('review-plot'),beforeZoom=await chart.getAttribute('data-viewport');
  // Point buttons intentionally overlay .u-over. Hover their shared chart so
  // the wheel can bubble from either layer without waiting for an uncovered point.
  await chart.hover();await page.mouse.wheel(0,-100);
  await expect(chart).not.toHaveAttribute('data-viewport',beforeZoom!);
  await filter.uncheck();await expect(targets(page)).toHaveCount(45);await filter.check();await assertFocused(page);
  await fitRange(page,'concordia','x',diagram==='Wetherill'?.6:10,diagram==='Wetherill'?.9:13);
 }
 await concordia.getByRole('radio',{name:'Wetherill',exact:true}).click();
 expect(await csv(page)).toBe(beforeCsv);
 await page.getByLabel('More compilation actions').click();await page.getByRole('button',{name:'Save as',exact:true}).click();
 await expect.poll(async()=>(await writes(page)).filter(write=>write.path==='/v1/compilations').length).toBe(2);
 const afterSpec=(await writes(page)).filter(write=>write.path==='/v1/compilations').at(-1)!.body as {spec:unknown};expect(afterSpec.spec).toEqual(beforeSpec.spec);
 await expect.poll(()=>problems(page,'Compile TIMS-dated')).toEqual([]);
 await expect.poll(()=>page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem('__fakeStore')??'{}').viewerWorkspaces??{}).some(([key,value])=>key.includes('compile-tims-grains')&&value==='{"version":1,"on":true}'))).toBe(true);
 // A reload drops component state and restarts the sample-list/recall race.
 await page.reload();await expect(root(page)).toBeVisible();await expect(filter).toBeChecked();await assertFocused(page);
 await filter.uncheck();await expect(targets(page)).toHaveCount(45);
 await expect.poll(()=>captureLabels(page)).toEqual(labels);
 await filter.check();await assertFocused(page);await expect.poll(()=>problems(page,'Compile TIMS restart')).toEqual([]);
 const paths=(await writes(page)).map(write=>write.path);expect(paths).toEqual([]);
});
