import {test,expect} from '@playwright/test';
import {openWorkbench,writes,panelBoxes,stableBoxes} from './workbench-helpers';
import {saved,savedSpec,compileLaserRows,laserSessions,sampleId} from './fixtures/review5b';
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
async function savedChoices(page:import('@playwright/test').Page){
  const picker=page.getByLabel('Choose compilation',{exact:true});
  if(await picker.getAttribute('aria-expanded')!=='true')await picker.click();
  const select=page.getByLabel('Saved compilations');await expect(select).toBeVisible();return select;
}
async function chooseSaved(page:import('@playwright/test').Page,id:string){await (await savedChoices(page)).selectOption(id);}
async function addSources(page:import('@playwright/test').Page){await page.getByRole('button',{name:/^Add (another )?sample$/,exact:true}).click();await expect(page.getByRole('checkbox',{name:`Include ${session.session_key}`,exact:true})).toBeVisible();await page.getByRole('checkbox',{name:`Include ${session.session_key}`,exact:true}).check();const tims=page.getByRole('checkbox',{name:/Include .*2026-11-30/}).first();await tims.check();}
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
  await chooseSaved(page,saved.id);await page.getByRole('button',{name:'Inspect',exact:true}).click();await expect(page.getByRole('list',{name:'Basis notes'})).toContainText('re-reduced since saved');await page.getByRole('radio',{name:'Results',exact:true}).click();await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(31);await page.getByLabel('Compilation name',{exact:true}).fill('Mine');await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.locator('.conflict')).toContainText('Mine');await expect(page.locator('.conflict')).toContainText('Theirs');
  await page.evaluate(({saved})=>{(window as unknown as {__fake:{apiReplies:Record<string,unknown>}}).__fake.apiReplies[`PATCH /v1/compilations/${saved.id}`]={status:200,body:{...saved,revision:4,name:'Mine'}};},{saved});
  await page.getByRole('button',{name:'Keep mine',exact:true}).click();await expect.poll(async()=>(await writes(page)).filter(w=>w.method==='PATCH').length).toBe(2);expect((await writes(page)).filter(w=>w.method==='PATCH').at(-1)?.body).toMatchObject({expected_revision:3,name:'Mine'});
});
test('local-only fallback stores references and can reopen without server writes',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openWorkbench(page,{compile:true,apiReplies:{'/v1/compilations?limit=200':{status:404,body:{detail:'Not found'}}}});await expect(page.getByText(/On this computer only. Private./)).toBeVisible();await addSources(page);await page.getByLabel('Compilation name',{exact:true}).fill('Local comparison');await page.getByRole('button',{name:'Save',exact:true}).click();const choices=await savedChoices(page);await expect(choices).toContainText('Local comparison');const id=await choices.inputValue();expect(id).toMatch(/^local-/);await chooseSaved(page,'');await chooseSaved(page,id);await expect(page.getByLabel('Compilation name',{exact:true})).toHaveValue('Local comparison');expect(await writes(page)).toEqual([]);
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
  await addSources(page);await page.keyboard.press('Escape');await expect.poll(()=>problems(page,'Compile')).toEqual([]);await page.getByRole('button',{name:'Maximize Concordia',exact:true}).click();const plot=page.locator('[data-panel=concordia]'),before=await panelBoxes(page);
  for(const diagram of ['Wetherill','Tera-Wasserburg']){await plot.getByRole('radio',{name:diagram,exact:true}).click();await plot.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'}).check();await expect(plot.locator('label.band-option')).toHaveAttribute('title',/Jaffey.*137.818.*Hiess/);await expect(plot.getByTestId('decay-basis')).toHaveCount(0);stableBoxes(before,await panelBoxes(page));await plot.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'}).uncheck();}
  await page.keyboard.press('Escape');expect(await writes(page)).toEqual([]);
});

for(const [width,height] of [[1440,900],[1024,640]])test(`Compile numeric canvas axes ${width}x${height}`,async({page})=>{
  await page.setViewportSize({width,height});await observeAxisText(page);await openWorkbench(page,{compile:true});
  const expand=page.getByRole('button',{name:'Expand Datasets & filters',exact:true});if(await expand.isVisible())await expand.click();
  await page.getByRole('button',{name:/^Add (another )?sample$/,exact:true}).click();
  const datasets=page.getByRole('checkbox',{name:/^Include /});await expect(datasets).toHaveCount(4);
  for(const checkbox of await datasets.all())await checkbox.check();
  await page.keyboard.press('Escape');
  const charts=page.getByTestId('review-plot').filter({visible:true});await expect(charts).toHaveCount(3);
  for(const chart of await charts.all())await expectNumericAxes(chart);
});

for(const [width,height] of [[1512,945],[1440,900],[1280,800],[1024,640]])for(const theme of ['light','dark'])test(`Compile dataset names are complete ${width}x${height} ${theme}`,async({page})=>{
  const names=[
    'Invented_SF_LA_campaign_one_with_a_long_name',
    'Invented-SF-LA-campaign-two.with.a.long.name',
    'Saved_dataset; verbatim.name-with_mixed_separators',
  ];
  const rows=compileLaserRows.map(row=>({...row,session_key:names[laserSessions.findIndex(s=>s.id===row.session_id)]}));
  await page.setViewportSize({width,height});
  await openWorkbench(page,{compile:true,store:{theme,themeChosen:true},apiReplies:{[`/v1/samples/${sampleId}/results?limit=200`]:{status:200,body:{rows}}}});
  const expand=page.getByRole('button',{name:'Expand Datasets & filters',exact:true});
  if(await expand.isVisible())await expand.click();
  await page.getByRole('button',{name:/^Add (another )?sample$/,exact:true}).click();
  const rail=page.getByRole('region',{name:'Datasets & filters',exact:true});
  await expect(rail.getByTestId('dataset-name')).toHaveCount(4);
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
  const completeText=async(node:import('@playwright/test').Locator)=>{
    await node.scrollIntoViewIfNeeded();
    await expect(node).toBeInViewport({ratio:0.99});
    expect(await node.evaluate(el=>{
      const box=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);
      const style=getComputedStyle(el);
      return el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1 &&
        style.textOverflow!=='ellipsis' && !['hidden','clip'].includes(style.overflowY) &&
        (style.webkitLineClamp==='none'||style.webkitLineClamp==='') &&
        [...range.getClientRects()].every(r=>r.left>=box.left-1&&r.right<=box.right+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1);
    })).toBe(true);
  };
  const heading=rail.locator('header h2');await expect(heading).toHaveText('Datasets & filters');await completeText(heading);
  for(const name of [...names,'TIMS']){
    const node=rail.getByTestId('dataset-name').filter({hasText:name});
    await expect(node).toHaveText(name);await completeText(node);
    await expect(node.locator('[title]')).toHaveAttribute('title',name);
  }
  // Finish reading the temporarily maximized source panel before checking its neighbour.
  await page.keyboard.press('Escape');
  const legend=page.getByRole('region',{name:'Legend & basis',exact:true});
  await expect(legend.getByRole('heading',{name:'Legend & basis',exact:true})).toHaveCount(1);
  expect(await problems(page,'Compile full dataset names')).toEqual([]);
  expect(await writes(page)).toEqual([]);
});

// The desktop host is mocked; no real Studio installation is used.
test('saved compilation passes its link and arguments to the Studio launcher',async({page})=>{
  const {openReview,calls}=await import('./review-helpers');
  const {workbenchFixtures}=await import('./fixtures/review5b');
  await openReview(page,{fixtures:workbenchFixtures,studioFound:true,store:{studioPath:'/Applications/UPbRPy Studio.app'}});
  await page.getByRole('tab',{name:'Compile',exact:true}).click();
  await chooseSaved(page,saved.id);
  await page.getByLabel('More compilation actions').click();
  const open=page.getByRole('button',{name:'Open in Studio',exact:true});await expect(open).toBeEnabled();await open.click();
  await expect.poll(async()=>(await calls(page)).filter(([c])=>c==='studio_launch').length).toBe(1);
  const args=(await calls(page)).find(([c])=>c==='studio_launch')![1]!;
  expect(args.config).toEqual({path:'/Applications/UPbRPy Studio.app',checkout:null});
  const url=new URL(args.url as string);expect(url.protocol).toBe('upbr:');expect(url.host).toBe('compilation');expect(url.pathname).toBe('/'+saved.id);
  expect(url.searchParams.get('server')).toBe('http://localhost:8000');expect(url.searchParams.get('via')).toBe('upblab');expect(url.searchParams.get('code')).toBeTruthy();
  await expect(page.getByTestId('compile-view')).toBeVisible();
});

test('unsaved and local-only compilations explain the save-first requirement',async({page})=>{
  const {calls}=await import('./review-helpers');
  await openWorkbench(page,{compile:true,apiReplies:{'/v1/compilations?limit=200':{status:404,body:{detail:'Not found'}}}});
  await page.getByLabel('More compilation actions').click();
  const action=page.getByRole('button',{name:'Save the compilation to the lab server first',exact:true});await expect(action).toBeDisabled();
  await page.getByLabel('More compilation actions').click();await addSources(page);
  await page.getByRole('button',{name:'Save',exact:true}).click();await expect(await savedChoices(page)).not.toHaveValue('');await page.getByLabel('Choose compilation',{exact:true}).click();
  await page.getByLabel('More compilation actions').click();await expect(action).toBeDisabled();
  expect((await calls(page)).filter(([c])=>c==='studio_launch')).toHaveLength(0);
});

test('compilation launcher failure is shown in Compile',async({page})=>{
  const {openReview}=await import('./review-helpers');
  const {workbenchFixtures}=await import('./fixtures/review5b');
  await openReview(page,{fixtures:workbenchFixtures,studioFound:true,studioLaunchErrors:['Invented launcher failure']});
  await page.getByRole('tab',{name:'Compile',exact:true}).click();await chooseSaved(page,saved.id);
  await page.getByLabel('More compilation actions').click();await page.getByRole('button',{name:'Open in Studio',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Open in Studio failed'})).toContainText('Invented launcher failure');
  await expect(page.getByTestId('compile-view')).toBeVisible();
});
