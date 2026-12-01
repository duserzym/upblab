import {test,expect} from '@playwright/test';
import {openWorkbench,writes,panelBoxes,stableBoxes} from './workbench-helpers';
import {saved,savedSpec} from './fixtures/review5b';
import {session} from './fixtures/review';
import {problems} from './problems';
import {observeAxisText,expectNumericAxes} from './plot-axes';
test('inactive Compile renders no workspace controls and retains the draft when reopened',async({page})=>{
  await openWorkbench(page);
  await expect(page.getByTestId('compile-view')).toHaveCount(0);
  await expect(page.locator('[data-panel=concordia]')).toHaveCount(1);
  await page.getByRole('tab',{name:'Compile',exact:true}).click();
  await page.getByLabel('Compilation name',{exact:true}).fill('Unsaved draft');
  await page.getByRole('tab',{name:'Review',exact:true}).click();
  await expect(page.getByTestId('compile-view')).toHaveCount(0);
  await expect(page.locator('[data-panel=concordia]')).toHaveCount(1);
  await page.getByRole('tab',{name:'Compile',exact:true}).click();
  await expect(page.getByLabel('Compilation name',{exact:true})).toHaveValue('Unsaved draft');
  expect(await writes(page)).toEqual([]);
});
async function addSources(page:import('@playwright/test').Page){await page.getByRole('button',{name:'Add another sample',exact:true}).click();await expect(page.getByRole('checkbox',{name:`Include ${session.session_key}`,exact:true})).toBeVisible();await page.getByRole('checkbox',{name:`Include ${session.session_key}`,exact:true}).check();const tims=page.getByRole('checkbox',{name:/Include .*2026-11-30/}).first();await tims.check();}
test('builds mixed sources, linked selection, filters, basis warnings, legend and reference-only save',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openWorkbench(page,{compile:true,apiReplies:{'POST /v1/compilations':{status:201,body:{...saved,name:'My compilation'}}}});await addSources(page);
  await expect(page.locator('.warning-strip')).toContainText('Common Pb');await page.getByRole('button',{name:'Inspect',exact:true}).click();await expect(page.getByRole('list',{name:'Basis notes'})).toContainText('Common Pb differs');await page.getByRole('radio',{name:'Results',exact:true}).click();await expect(page.locator('.legend-item')).toHaveCount(2);await expect(page.locator('.legend-item svg')).toHaveCount(2);const before=await panelBoxes(page);
  const legend=page.locator('.legend-item').first();await legend.click();await expect(legend).toHaveAttribute('aria-pressed','false');stableBoxes(before,await panelBoxes(page));await legend.click();
  const table=page.getByRole('table',{name:'Individual results'});await table.locator('tbody button').first().click();const selected=await table.locator('tr[aria-selected=true]').getAttribute('data-key');await expect(page.locator('[data-panel=concordia] [data-point-key]').filter({hasNot:page.locator('[hidden]')}).first()).toBeAttached();await expect(page.locator(`[data-panel=ranked] [data-point-key="${selected}"]`)).toHaveAttribute('data-selected','true');
  await page.getByRole('spinbutton',{name:`Discordance limit ${session.session_key}`}).fill('0');await expect(table.locator('tbody tr')).toHaveCount(10);await page.getByRole('spinbutton',{name:`Discordance limit ${session.session_key}`}).fill('10');
  expect(await writes(page)).toEqual([]);await page.getByLabel('Compilation name',{exact:true}).fill('My compilation');await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect.poll(async()=>(await writes(page)).filter(w=>w.path==='/v1/compilations').length).toBe(1);
  const body=(await writes(page)).find(w=>w.path==='/v1/compilations')!.body as {name:string;spec:{datasets:unknown[]}};expect(body.name).toBe('My compilation');expect(body.spec.datasets).toHaveLength(11);expect(JSON.stringify(body.spec)).not.toContain('550.12');
});
test('reopens changed sources, handles 409 with both versions, keeps mine at the current revision',async({page})=>{
  await openWorkbench(page,{compile:true,apiReplies:{[`PATCH /v1/compilations/${saved.id}`]:{status:409,body:{code:'stale_revision',detail:'Changed',current:{...saved,revision:3,name:'Theirs'}}}}});
  await page.getByLabel('Saved compilations').selectOption(saved.id);await page.getByRole('button',{name:'Inspect',exact:true}).click();await expect(page.getByRole('list',{name:'Basis notes'})).toContainText('re-reduced since saved');await page.getByRole('radio',{name:'Results',exact:true}).click();await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(31);await page.getByLabel('Compilation name',{exact:true}).fill('Mine');await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.locator('.conflict')).toContainText('Mine');await expect(page.locator('.conflict')).toContainText('Theirs');
  await page.evaluate(({saved})=>{(window as unknown as {__fake:{apiReplies:Record<string,unknown>}}).__fake.apiReplies[`PATCH /v1/compilations/${saved.id}`]={status:200,body:{...saved,revision:4,name:'Mine'}};},{saved});
  await page.getByRole('button',{name:'Keep mine',exact:true}).click();await expect.poll(async()=>(await writes(page)).filter(w=>w.method==='PATCH').length).toBe(2);expect((await writes(page)).filter(w=>w.method==='PATCH').at(-1)?.body).toMatchObject({expected_revision:3,name:'Mine'});
});
test('local-only fallback stores references and can reopen without server writes',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openWorkbench(page,{compile:true,apiReplies:{'/v1/compilations?limit=200':{status:404,body:{detail:'Not found'}}}});await expect(page.getByText(/On this computer only · private/)).toBeVisible();await addSources(page);await page.getByLabel('Compilation name',{exact:true}).fill('Local comparison');await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByLabel('Saved compilations')).toContainText('Local comparison');const id=await page.getByLabel('Saved compilations').inputValue();expect(id).toMatch(/^local-/);await page.getByLabel('Saved compilations').selectOption('');await page.getByLabel('Saved compilations').selectOption(id);await expect(page.getByLabel('Compilation name',{exact:true})).toHaveValue('Local comparison');expect(await writes(page)).toEqual([]);
});
test('retrying an unchanged save retains its idempotency key',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openWorkbench(page,{compile:true,apiReplies:{'POST /v1/compilations':{status:500,body:{detail:'Invented temporary failure'}}}});await addSources(page);
  await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Invented temporary failure'})).toBeVisible();
  await page.evaluate(({saved})=>{(window as unknown as {__fake:{apiReplies:Record<string,unknown>}}).__fake.apiReplies['POST /v1/compilations']={status:201,body:saved};},{saved});
  await page.getByRole('button',{name:'Save',exact:true}).click();await expect.poll(async()=>(await writes(page)).filter(w=>w.path==='/v1/compilations').length).toBe(2);
  const attempts=(await writes(page)).filter(w=>w.path==='/v1/compilations');expect(attempts[0].idempotencyKey).toBeTruthy();expect(attempts[1].idempotencyKey).toBe(attempts[0].idempotencyKey);
});
for(const [width,height] of [[1440,900],[1280,800],[1024,640]])for(const theme of ['light','dark'])test(`Compile fits ${width}x${height} ${theme}`,async({page})=>{
  await page.setViewportSize({width,height});await openWorkbench(page,{compile:true,store:{theme,themeChosen:true}});
  // At compact widths the source rail is deliberately collapsed.
  const expand=page.getByRole('button',{name:'Expand Datasets & filters',exact:true});if(await expand.isVisible())await expand.click();
  await addSources(page);await expect.poll(()=>problems(page,'Compile')).toEqual([]);await page.getByRole('button',{name:'Maximize Concordia',exact:true}).click();const plot=page.locator('[data-panel=concordia]'),before=await panelBoxes(page);
  for(const diagram of ['Wetherill','Tera-Wasserburg']){await plot.getByRole('radio',{name:diagram,exact:true}).click();await plot.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'}).check();await expect(plot.getByTestId('decay-basis')).toContainText('held fixed');stableBoxes(before,await panelBoxes(page));await plot.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'}).uncheck();}
  await page.keyboard.press('Escape');expect(await writes(page)).toEqual([]);
});

for(const [width,height] of [[1440,900],[1024,640]])test(`Compile numeric canvas axes ${width}x${height}`,async({page})=>{
  await page.setViewportSize({width,height});await observeAxisText(page);await openWorkbench(page,{compile:true});
  const expand=page.getByRole('button',{name:'Expand Datasets & filters',exact:true});if(await expand.isVisible())await expand.click();
  await page.getByRole('button',{name:'Add another sample',exact:true}).click();
  const datasets=page.getByRole('checkbox',{name:/^Include /});await expect(datasets).toHaveCount(4);
  for(const checkbox of await datasets.all())await checkbox.check();
  const charts=page.getByTestId('review-plot').filter({visible:true});await expect(charts).toHaveCount(3);
  for(const chart of await charts.all())await expectNumericAxes(chart);
});
