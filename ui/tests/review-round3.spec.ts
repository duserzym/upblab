import {test,expect,type Locator,type Page} from '@playwright/test';
import {openReview,inside,reviewLayoutChoices} from './review-helpers';
import {openWorkbench,writes} from './workbench-helpers';
import {viewerKey} from '../src/lib/workspace-layout';
import {sampleId} from './fixtures/review5b';
import {session,table} from './fixtures/review';
const shots=(globalThis as unknown as {process:{env:Record<string,string|undefined>}}).process.env.REVIEW_ROUND_SHOTS_DIR;
const plotPanel=(page:Page)=>page.locator('[data-review-panel=plots]');
async function box(node:Locator){const b=await node.boundingBox();expect(b).toBeTruthy();return b!;}
async function toolbar(root:Locator){
 const diagram=root.getByRole('radiogroup',{name:'Concordia diagram',exact:true});
 if(!await diagram.isVisible())await root.getByRole('button',{name:'More plot controls',exact:true}).click();
 return diagram;
}
for(const [width,height] of [[1280,800],[1512,982],[2560,1440]])test(`Review 5b plot coverage, fitted marks and rails ${width} × ${height}`,async({page},info)=>{
 await page.setViewportSize({width,height});await openReview(page,{store:{reviewSplit:true}});
 const root=plotPanel(page),chart=root.getByTestId('review-plot'),workspace=page.locator('.dock:visible');
 await expect.poll(async()=>{
  const p=await box(chart),w=await box(workspace);
  return {height:p.height>=300,area:p.width*p.height/(w.width*w.height)>=.55,panel:p.height/(await box(root)).height>=.6};
 }).toEqual({height:true,area:true,panel:true});
 await expect(root.getByRole('region',{name:'Sample legend'})).toHaveCount(0);
 await expect(root.getByTestId('decay-basis')).toHaveCount(0);
 await toolbar(root);await expect(root.locator('[role=radiogroup][aria-label="Concordia diagram"]')).toHaveCount(1);
 // Fit all retains paired/visible marks and the full ellipse; it never forces zero.
 await page.keyboard.press('Escape');await root.getByRole('button',{name:'Fit all',exact:true}).click();
 const axes=JSON.parse((await chart.getAttribute('data-viewport'))!);
 expect(axes.x[0]).toBeGreaterThan(0);expect(axes.y[0]).toBeGreaterThan(0);
 const points=root.locator('[data-point-key]');await expect(points).not.toHaveCount(0);
 for(const point of await points.all())await inside(point,chart);
 await expect(chart.locator('.offscale-arrow')).toHaveCount(0);
 const before=await box(root);await root.getByRole('button',{name:'Maximise Age & plots',exact:true}).click();
 expect((await box(root)).width).toBeGreaterThan(before.width);await page.keyboard.press('Escape');
 await expect.poll(async()=>{const restored=await box(root);return Math.abs(restored.width-before.width)<2&&Math.abs(restored.height-before.height)<2;}).toBe(true);
 for(const title of ['Spots','Spot metadata','SEM images']){
  const panel=page.getByRole('region',{name:title,exact:true});
  await panel.getByRole('button',{name:`Collapse ${title}`,exact:true}).click();
  await expect(panel).toHaveAttribute('data-collapsed','true');
  const expand=panel.getByRole('button',{name:`Expand ${title}`,exact:true});await expect(expand).toBeVisible();await expand.click();
  await expect(panel).toHaveAttribute('data-collapsed','false');
 }
 if(shots&&(width===1512||width===2560)){
  await page.screenshot({path:`${shots}/${info.project.name}-${width}x${height}-review-round3.png`});
 }
 expect(await writes(page)).toEqual([]);
});
async function colourControl(root:Locator){
 const select=root.getByRole('combobox',{name:'Colour',exact:true});
 if(!await select.isVisible())await root.getByRole('button',{name:'More plot controls',exact:true}).first().click();
 await expect(select).toBeVisible();return select;
}
async function assertVisibleFit(root:Locator){
 const chart=root.getByTestId('review-plot');await expect.poll(async()=>(await box(chart)).height).toBeGreaterThanOrEqual(300);
 await inside(chart,root);
 await expect.poll(()=>chart.evaluate(node=>{
  const plot=node.querySelector('.uplot')?.getBoundingClientRect(),host=node.getBoundingClientRect();
  return !!plot&&Math.abs(plot.width-host.width)<=1&&Math.abs(plot.height-host.height)<=1;
 })).toBe(true);
 await root.getByRole('button',{name:'Fit all',exact:true}).click();
 await expect.poll(async()=>{
  const bounds=JSON.parse((await chart.getAttribute('data-viewport'))!);
  return bounds.x[0]>0&&bounds.y[0]>0&&bounds.x[1]>bounds.x[0]&&bounds.y[1]>bounds.y[0];
 }).toBe(true);
 const points=root.locator('[data-point-key]');await expect(points).not.toHaveCount(0);
 for(const point of await points.all())await inside(point,chart);
 await expect(chart.locator('.offscale-arrow')).toHaveCount(0);
}
for(const width of [600,700,900])test(`Review ${width}px toolbar, Grain legend and fitted chart remain usable`,async({page})=>{
 await page.setViewportSize({width:1512,height:982});
 const key=viewerKey('http://localhost:8000','invented-account','review-la-split');
 await openReview(page,{store:{reviewSplit:true,viewerWorkspaces:{[key]:JSON.stringify({version:2,tree:{axis:'x',ratio:width/1504,first:{axis:'y',ratio:.01,first:'plots',second:'images'},second:{axis:'y',ratio:.58,first:'spots',second:'details'}}})}}});
 const root=plotPanel(page);await expect.poll(async()=>Math.abs((await box(root)).width-width)).toBeLessThan(16);
 for(const colour of ['default','grain']){
  await (await colourControl(root)).selectOption(colour);await page.keyboard.press('Escape');
  if(colour==='grain'){
   const legend=root.getByRole('region',{name:'Grain legend',exact:true});await expect(legend).toBeVisible();
   expect((await box(legend)).height).toBeLessThanOrEqual(54);
   expect(await legend.innerText()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  }
  for(const name of ['Wetherill','Tera-Wasserburg']){
   await expect(root.locator('[role=radiogroup][aria-label="Concordia diagram"]')).toHaveCount(1);
   const diagram=await toolbar(root);await diagram.getByRole('radio',{name,exact:true}).click();
   await expect(diagram.getByRole('radio',{name,exact:true})).toHaveAttribute('aria-checked','true');
   const band=root.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)',exact:true});
   if(!await band.isVisible())await root.getByRole('button',{name:'More plot controls',exact:true}).click();
   await expect(band).toBeVisible();
   await expect(band.locator('..')).toHaveAttribute('title',/Jaffey.*λ238.*λ235.*137.818.*Hiess/);
   await page.keyboard.press('Escape');await assertVisibleFit(root);
  }
 }
 await expect(root.getByRole('button',{name:'Decay constants and band method'})).toHaveCount(0);
});
test('a long wrapped spot tooltip measures its real box and avoids its point',async({page})=>{
 const label='Invented long spot label with mineral and provenance notes '.repeat(14);
 const results={...table,rows:table.rows.map((row,i)=>({...row,label:i===0?label:row.label}))};
 await page.setViewportSize({width:1512,height:982});
 await openReview(page,{fixtures:{[`/v1/sessions/${session.id}/results?run=preferred`]:results,[`/v1/sessions/${session.id}/results?run=run-preferred`]:results}});
 const root=plotPanel(page);await assertVisibleFit(root);
 const point=root.getByRole('button',{name:/^Select Invented long spot label/});await point.focus();
 const tooltip=root.getByTestId('plot-point-tooltip');await expect(tooltip).toContainText(label.trim());
 await expect.poll(async()=>(await box(tooltip)).height).toBeGreaterThan(100);
 await inside(tooltip,root.getByTestId('review-plot'));
 const t=await box(tooltip),p=await box(point);
 expect(Math.max(0,Math.min(t.x+t.width,p.x+p.width)-Math.max(t.x,p.x))*Math.max(0,Math.min(t.y+t.height,p.y+p.height)-Math.max(t.y,p.y))).toBe(0);
});
test('Review collapse and migration persist per account while useful layouts retain their positions',async({page})=>{
 await page.setViewportSize({width:1512,height:982});
 const key=viewerKey('http://localhost:8000','invented-account','review-la-split');
 const old={version:1,tree:{axis:'x',ratio:.17,first:'spots',second:{axis:'x',ratio:.42,first:'plots',second:{axis:'y',ratio:.45,first:'images',second:'details'}}}};
 await openReview(page,{persistStore:true,store:{reviewSplit:true,viewerWorkspaces:{[key]:JSON.stringify(old)}}});
 await expect.poll(()=>page.evaluate(k=>JSON.parse((window as unknown as {__fake:{store:{viewerWorkspaces:Record<string,string>}}}).__fake.store.viewerWorkspaces[k]).version,key)).toBe(3);
 await page.getByRole('button',{name:'Collapse SEM images',exact:true}).click();
 await expect.poll(()=>page.evaluate(k=>JSON.parse((window as unknown as {__fake:{store:{viewerWorkspaces:Record<string,string>}}}).__fake.store.viewerWorkspaces[k]).collapsed,key)).toContain('images');
 await page.reload();await expect(page.locator('[data-review-panel=images]')).toHaveAttribute('data-collapsed','true');
 const choices=await reviewLayoutChoices(page);await choices.getByRole('button',{name:'Reset layout',exact:true}).click();
 await expect(page.locator('[data-review-panel=images]')).toHaveAttribute('data-collapsed','false');
});
test('grain legend uses human names and stays within two lines in Review and TIMS',async({page})=>{
 await page.setViewportSize({width:1280,height:800});await openWorkbench(page);
 for(const method of ['LA-ICP-MS','TIMS']){
  await page.getByRole('radio',{name:method,exact:true}).click();
  const root=method==='LA-ICP-MS'?plotPanel(page):page.locator('.workspace:visible');
  await (await colourControl(root)).selectOption('grain');await page.keyboard.press('Escape');
  const legend=page.getByRole('region',{name:'Grain legend',exact:true}).first();
  await expect(legend).toBeVisible();expect((await box(legend)).height).toBeLessThanOrEqual(54);
  expect(await legend.innerText()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
 }
});
for(const [width,height] of [[1280,800],[1024,700]])test(`Compile rows, secondary plots and compact titles remain readable ${width}`,async({page})=>{
 await page.setViewportSize({width,height});await openWorkbench(page,{compile:true});
 const root=page.getByTestId('compile-view');await root.getByLabel('Compile sample',{exact:true}).selectOption(sampleId);
 const table=root.getByRole('table',{name:'Individual results',exact:true});await expect(table.locator('tbody tr').first()).toBeVisible();
 const scroll=await box(table.locator('..')),row=await box(table.locator('tbody tr').first());
 expect(Math.min(row.y+row.height,scroll.y+scroll.height)-Math.max(row.y,scroll.y)).toBeGreaterThan(20);
 for(const id of ['ranked','density']){
  const panel=root.locator(`[data-panel=${id}]`),chart=panel.getByTestId('review-plot');
  expect((await box(chart)).height).toBeGreaterThan(120);
  await expect(panel.getByRole('button',{name:'Zoom in',exact:true})).toBeVisible();
 }
 const note=root.locator('.density-note');expect(await note.evaluate(n=>n.scrollHeight<=n.clientHeight+1)).toBe(true);
 await expect(note).toContainText('Descriptive distribution; no fitted date');
 expect(await root.getByLabel('Compile sample',{exact:true}).evaluate(n=>n.getBoundingClientRect().width)).toBeGreaterThanOrEqual(120);
 for(const id of ['left','right']){
  const panel=root.locator(`[data-panel=${id}]`);
  if(await panel.evaluate(n=>n.classList.contains('collapsed'))){
   const title=panel.locator(':scope > header > h2');expect((await box(title)).height).toBeGreaterThan(70);
   expect(await title.evaluate(n=>getComputedStyle(n).whiteSpace)).toBe('nowrap');
  }
 }
});
test('Review run keeps Preferred and a usable identity at a compact width',async({page})=>{
 await page.setViewportSize({width:1024,height:700});await openReview(page);
 const run=page.getByRole('button',{name:'Review run',exact:true});await expect(run).toContainText('Preferred');
 await expect(run).not.toContainText('Started:');expect(await run.getAttribute('title')).toContain('run-preferre');
 expect(await run.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
});
