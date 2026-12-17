import {expect,test,type Page} from '@playwright/test';
import {installFakeTauri,type FakeOptions} from './fake-tauri';
import {fixtures,batch,lab} from './fixtures/tims';
import {blankFixtures,blankHistory,blankStatistics,blankUse,blankStat,historyPath,seriesPath} from './fixtures/tims-blanks';
import {usageFixtures,usageToday} from './fixtures/tims-usage';
import {openWorkbench,panelBoxes,stableBoxes,writes} from './workbench-helpers';
import {reviewBatch} from './fixtures/review5b';
import {calls} from './review-helpers';
const panel=(page:Page)=>page.getByTestId('blank-history');
const plot=(page:Page)=>panel(page).getByTestId('review-plot');
const errors=new WeakMap<Page,string[]>();
test.beforeEach(({page})=>{const found:string[]=[];errors.set(page,found);page.on('pageerror',e=>found.push(e.stack||e.message));});
test.afterEach(async({page},info)=>{const found=errors.get(page)??[];if(found.length)await info.attach('Blank history browser errors',{body:found.join('\n\n'),contentType:'text/plain'});expect(found).toEqual([]);});
async function start(page:Page,options:{viewer?:boolean;theme?:string;apiReplies?:FakeOptions['apiReplies']}={}){
  await page.clock.setFixedTime(new Date(`${usageToday}T12:00:00Z`));
  await page.route('**/modules/manifest.json',r=>r.fulfill({json:{modules:[]}}));
  const base={...fixtures,...blankFixtures,...usageFixtures,'/v1/labs':[{id:lab,name:'Invented lab',my_role:'member'}]};
  const scoped:Record<string,unknown>=Object.fromEntries(Object.entries(base).map(([path,value])=>[`${path}${path.includes('?')?'&':'?'}as=invented-viewer`,value]));
  // /labs?limit=500 is normalized by the fake only in the absence of view-as.
  scoped['/v1/labs?limit=500&as=invented-viewer']=[{id:lab,name:'Invented lab',my_role:'member'}];
  scoped['/v1/tims/capsule-sets?limit=500&lab=synthetic-lab&as=invented-viewer']=[batch.capsule_set];
  await page.addInitScript(installFakeTauri,{signedIn:true,canViewAs:true,store:{mode:'server',serverUrl:'http://localhost:8000',lastTab:'tims',theme:options.theme??'light',themeChosen:true},fixtures:{...base,...scoped},apiReplies:options.apiReplies});
  await page.goto('./');
  if(options.viewer)await page.getByLabel('View as',{exact:true}).selectOption('invented-viewer');
  await page.getByRole('navigation',{name:'TIMS sections'}).getByRole('button',{name:'Capsule sets',exact:true}).click();
  await expect(panel(page)).toBeVisible();await expect(panel(page).getByText(/loaded rows/)).toBeVisible();
}
async function frame(page:Page){return panel(page).evaluate(n=>{const r=n.getBoundingClientRect(),p=n.querySelector('[data-testid=blank-plot-frame]')!.getBoundingClientRect();return{h:r.height,w:r.width,y:p.y-r.y,ph:p.height};});}
// The panels above settle over several frames on a slow machine; compare from the settled size.
async function settledFrame(page:Page){
  await page.evaluate(async()=>{await document.fonts.ready;});
  let last='',same=0;
  await expect.poll(async()=>{const now=JSON.stringify(await frame(page));same=now===last?same+1:0;last=now;return same;},{message:'Blank history keeps one size before the checks start',intervals:[100]}).toBeGreaterThanOrEqual(5);
  return JSON.parse(last) as Awaited<ReturnType<typeof frame>>;
}
async function expectPlotInViewport(page:Page,height:number){
  const layout=await panel(page).evaluate(n=>{
    const frame=n.querySelector('[data-testid="blank-plot-frame"]')!.getBoundingClientRect();
    const chart=n.querySelector('[data-testid="review-plot"]')!.getBoundingClientRect();
    const usage=document.querySelector('.capsule-sets .usage-area')!;
    const heatmap=usage.querySelector('.heatmap')!.getBoundingClientRect();
    const workspace=n.closest('.workspace')!,scroll=n.querySelector('.blank-scroll')!;
    return{top:frame.top,bottom:frame.bottom,height:frame.height,chartHeight:chart.height,heatmapTop:heatmap.top,heatmapBottom:heatmap.bottom,usageBottom:usage.getBoundingClientRect().bottom,pageScroll:document.scrollingElement!.scrollTop,workspaceScroll:workspace.scrollTop,blankScroll:scroll.scrollTop};
  });
  expect(layout.pageScroll).toBe(0);expect(layout.workspaceScroll).toBe(0);expect(layout.blankScroll).toBe(0);
  expect(layout.top).toBeGreaterThanOrEqual(48);expect(layout.top).toBeLessThan(height);
  expect(layout.bottom).toBeLessThanOrEqual(height);expect(layout.height).toBeGreaterThanOrEqual(260);
  expect(layout.chartHeight).toBeGreaterThanOrEqual(280);
  expect(layout.heatmapTop).toBeGreaterThanOrEqual(48);expect(layout.heatmapBottom).toBeLessThanOrEqual(layout.usageBottom+1);
  expect(layout.usageBottom).toBeLessThanOrEqual(layout.top);
}
// Check the live axis positions and all fixture coordinates, including bars and bands.
async function expectBlankGeometry(area:ReturnType<Page['getByTestId']>, points:[number,number][], count:number){
  const chart=area.getByTestId('review-plot');
  await expect(chart).toHaveAttribute('data-point-count',String(count));
  await expect(chart).toHaveAttribute('data-x-ticks',/.+/);
  const geometry=await chart.evaluate(n=>{
    const over=n.querySelector('.u-over')!.getBoundingClientRect();
    const ticks=JSON.parse((n as HTMLElement).dataset.xTicks!) as {text:string;left:number;right:number}[];
    return{bounds:JSON.parse((n as HTMLElement).dataset.viewport!) as {x:[number,number];y:[number,number]},width:over.width,height:over.height,ticks};
  });
  expect(geometry.ticks.length,'dated references remain visible in a narrow inspector').toBeGreaterThan(0);
  expect(geometry.ticks[0].text).toMatch(/\d{4}$/);
  let right=-Infinity;
  for(const tick of geometry.ticks){
    expect(tick.text).toMatch(/^\d{1,2} [A-Z][a-z]{2}(?: \d{4})?$/);
    expect(tick.left).toBeGreaterThanOrEqual(0);expect(tick.right).toBeLessThanOrEqual(geometry.width+1);
    expect(tick.left-right,'x tick labels have at least 8 px between them').toBeGreaterThanOrEqual(7.9);right=tick.right;
  }
  for(const [x,y] of points){
    const px=(x-geometry.bounds.x[0])/(geometry.bounds.x[1]-geometry.bounds.x[0])*geometry.width;
    const py=(y-geometry.bounds.y[0])/(geometry.bounds.y[1]-geometry.bounds.y[0])*geometry.height;
    expect(px,'date, marker and ring clear the left frame').toBeGreaterThanOrEqual(14);
    expect(px,'date, marker and ring clear the right frame').toBeLessThanOrEqual(geometry.width-14);
    expect(py,'value, uncertainty and SD band clear the frame').toBeGreaterThanOrEqual(14);
    expect(py).toBeLessThanOrEqual(geometry.height-14);
  }
  const targets=await chart.locator('.point-target').evaluateAll(nodes=>nodes.map(n=>{
    const p=n.getBoundingClientRect(),frame=n.closest('.chart')!.querySelector('.u-over')!.getBoundingClientRect();
    return{left:p.left-frame.left,right:frame.right-p.right,top:p.top-frame.top,bottom:frame.bottom-p.bottom};
  }));
  for(const target of targets)for(const gap of Object.values(target))expect(gap,'full point targets lie inside the data frame').toBeGreaterThanOrEqual(4);
}
const dateDay=(date:string)=>Date.parse(`${date}T00:00:00Z`)/86400000;
const capsuleCoordinates=blankHistory.filter(r=>r.eligibility==='eligible'&&r.pb_blank_pg!==null).flatMap(r=>{
  const x=dateDay(r.used_on),y=Number(r.pb_blank_pg),u=Number(r.uncertainty_pg??0);return [[x,y],[x,y-u],[x,y+u]] as [number,number][];
});
const statCoordinates=(rows:typeof blankStatistics)=>rows.flatMap(r=>{
  const x=dateDay(r.bin_date!),mean=Number(r.mean_pg),sd=Number(r.sd_pg),weighted=Number(r.weighted_mean_pg),u=Number(r.weighted_uncertainty_pg);
  return [[x,mean],[x,mean-sd],[x,mean+sd],[x,weighted],[x,weighted-u],[x,weighted+u]] as [number,number][];
});

const getPaths=async(page:Page)=>(await calls(page)).filter(([c])=>c==='api_get').map(([,a])=>String(a?.path));

test('source markers, stored sigma, linked keyboard selection, sorting, exclusions, filters and no writes',async({page})=>{
  await start(page);const table=panel(page).getByRole('table',{name:'Capsule blank points'});
  await expect(table.locator('tbody tr')).toHaveCount(4);await expect(table).toContainText('0.20 ± 0.02 pg (2σ)');await expect(table).toContainText('stale revision');
  await expect(plot(page)).toHaveAttribute('data-point-count','4');
  const select=table.getByRole('button',{name:'Invented blank run',exact:true});await select.click();await expect(table.locator('tr[aria-selected=true]')).toContainText('Invented blank run');
  await page.keyboard.press('End');await expect(table.locator('tbody tr').last()).toHaveAttribute('aria-selected','true');
  await table.getByRole('button',{name:'Value ± u (σ)',exact:true}).click();await expect(table.locator('thead th').nth(5)).toHaveAttribute('aria-sort','ascending');
  const target=plot(page).locator('[data-point-key="invented-measured"]');await target.focus();await page.keyboard.press('Enter');await expect(table.locator('tr[aria-selected=true]')).toContainText('Invented blank run');
  await target.hover();await expect(plot(page).locator('.tooltip')).toContainText('(2σ)');
  await panel(page).getByLabel('Show excluded',{exact:true}).check();const excluded=panel(page).getByRole('table',{name:'Excluded and unrecorded capsule uses'});
  await expect(excluded).toContainText('apatite: common Pb would inflate the apparent blank');await expect(excluded).toContainText('mineral not recorded');await expect(excluded).toContainText('No observation recorded for current capsule use.');await expect(plot(page)).toHaveAttribute('data-point-count','4');
  await panel(page).getByRole('radio',{name:'Blank runs',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(1);
  await panel(page).getByRole('radio',{name:'Zircon',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(3);
  await panel(page).getByRole('radio',{name:'Both',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(4);expect(await writes(page)).toEqual([]);
});

test('set mean, SD band, weighted mean and source counts; all-set overlay toggles only local visibility',async({page})=>{
  await start(page);const before=await settledFrame(page);
  await panel(page).getByRole('radio',{name:'Set average',exact:true}).click();await expect(panel(page).getByTestId('blank-plot-frame')).toHaveAttribute('data-sd-band','true');
  await expect(panel(page).getByTestId('blank-plot-frame')).toHaveAttribute('data-weighted','true');
  const table=panel(page).getByRole('table',{name:'Blank statistics'});await expect(table).toContainText('0.30 ± 0.10');await expect(table).toContainText('0.20 ± 0.01 pg (1σ)');await expect(table).toContainText('Reduction: 1. Measured: 1. Assumed: 1');
  await expect.poll(()=>plot(page).getAttribute('data-drawn')).toContain('"bands":1');
  await panel(page).getByRole('combobox',{name:'Bin',exact:true}).selectOption('month');await expect(table.locator('tbody tr')).toHaveCount(2);
  await panel(page).getByRole('radio',{name:'All sets',exact:true}).click();await panel(page).getByLabel('Per-set overlay',{exact:true}).check();const legend=panel(page).getByLabel('Capsule set legend',{exact:true});
  await expect(legend.getByRole('button')).toHaveCount(2);await expect(table.locator('tbody tr')).toHaveCount(6);
  await expectBlankGeometry(panel(page),statCoordinates([...blankStatistics,...blankStatistics.flatMap(r=>[blankStat({...r,set_key:batch.capsule_set_id}),blankStat({...r,set_key:'invented-other-set',mean_pg:'0.50'})])]),6);
  const count=(await getPaths(page)).filter(p=>p.includes('blank-series')||p.includes('capsule-blank-series')).length;
  await legend.getByRole('button',{name:'invented-other-set',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(4);
  expect((await getPaths(page)).filter(p=>p.includes('blank-series')||p.includes('capsule-blank-series'))).toHaveLength(count);
  await expect.poll(()=>frame(page)).toEqual(before);expect(await writes(page)).toEqual([]);
});

test('on-demand cursor pages and no eager full-history downloads',async({page})=>{
  const first=historyPath(),next=historyPath(undefined,1,'both',false,'opaque&next');
  await start(page,{apiReplies:{[first]:{status:200,body:{items:blankHistory.filter(r=>r.eligibility==='eligible')},nextCursor:'opaque&next'},[next]:{status:200,body:{items:[blankUse({row_id:'invented-next-page',fraction_name:'Invented earlier use',used_on:'2025-01-01'})]}}}});
  expect((await getPaths(page)).filter(p=>p===first)).toHaveLength(1);expect((await getPaths(page)).filter(p=>p===next)).toHaveLength(0);
  await panel(page).getByRole('button',{name:'Load more blank history',exact:true}).click();await expect(panel(page).getByRole('table',{name:'Capsule blank points'})).toContainText('Invented earlier use');await expect(panel(page).getByRole('button',{name:'Load more blank history',exact:true})).toHaveCount(0);
  expect((await getPaths(page)).filter(p=>p===next)).toHaveLength(1);expect(await writes(page)).toEqual([]);
});

test('hidden Capsule sets releases its blank canvas and restores the chosen level without writes',async({page})=>{
  await start(page);
  const area=page.getByTestId('tims-view').getByTestId('blank-history');
  await area.getByRole('radio',{name:'Set average',exact:true}).click();
  await expect(area.locator('.uplot')).toHaveCount(1);
  await page.getByRole('tab',{name:'Home',exact:true}).click();
  await expect(area.locator('.uplot')).toHaveCount(0);
  await page.getByRole('tab',{name:'TIMS',exact:true}).click();
  await expect(area.getByRole('radio',{name:'Set average',exact:true})).toHaveAttribute('aria-checked','true');
  await expect(area.locator('.uplot')).toHaveCount(1);
  await page.getByRole('navigation',{name:'TIMS sections'}).getByRole('button',{name:'Batches',exact:true}).click();
  await expect(area.locator('.uplot')).toHaveCount(0);
  expect(await writes(page)).toEqual([]);
});

test('a failed read keeps its HTTP explanation and can be retried without writes',async({page})=>{
  await start(page);
  await page.evaluate(path=>{(window as unknown as{__fake:{apiReplies:Record<string,unknown>}}).__fake.apiReplies[path]={status:503,body:{detail:'Invented stalled history'}};},historyPath(undefined,1,'both',true));
  await panel(page).getByLabel('Show excluded',{exact:true}).check();await expect(panel(page)).toContainText('503: Invented stalled history');
  await page.evaluate(({path,items})=>{(window as unknown as{__fake:{apiReplies:Record<string,unknown>}}).__fake.apiReplies[path]={status:200,body:{items}};},{path:historyPath(undefined,1,'both',true),items:blankHistory});
  await panel(page).getByRole('button',{name:'Retry blank history',exact:true}).click();await expect(panel(page).getByRole('table',{name:'Excluded and unrecorded capsule uses'})).toContainText('mineral not recorded');expect(await writes(page)).toEqual([]);
});

test('manual observation and correction keep exact POST body, sigma and a nonempty idempotency key',async({page})=>{
  await start(page,{apiReplies:{'POST /v1/tims/capsule-blank-observations':{status:201,body:{id:'invented-saved'}}}});
  await panel(page).getByRole('button',{name:'Add measured blank',exact:true}).click();const form=panel(page).getByRole('form',{name:'Add measured blank'});
  await form.getByRole('combobox',{name:'Capsule use',exact:true}).selectOption('invented-lab-blank');await expect(form).toContainText('eligible Reason: registered lab blank');
  await form.getByLabel('Pb blank (pg)',{exact:true}).fill('0.123000000000000000000001');await form.getByLabel('Uncertainty (pg)',{exact:true}).fill('0.02');await form.getByRole('combobox',{name:'Sigma',exact:true}).selectOption('2');await form.getByLabel('Measurement date (optional)',{exact:true}).fill('2026-02-02');await form.getByRole('combobox',{name:'Correction',exact:true}).selectOption('invented-measured');await form.getByLabel('Note',{exact:true}).fill('Invented corrected weighing');
  await form.getByRole('button',{name:'Save blank here',exact:true}).click();await expect.poll(async()=>(await writes(page)).filter(w=>w.path==='/v1/tims/capsule-blank-observations').length).toBe(1);
  const sent=(await writes(page)).find(w=>w.path==='/v1/tims/capsule-blank-observations')!;expect(sent.method).toBe('POST');expect(sent.idempotencyKey).toBeTruthy();expect(sent.body).toEqual({lab_id:lab,capsule_set_id:batch.capsule_set_id,position:1,batch_id:batch.id,fraction_id:'invented-lab-blank',source:'measured_lab_blank',pb_blank_pg:'0.123000000000000000000001',uncertainty_pg:'0.02',uncertainty_sigma:2,publisher:'UPb Lab',supersedes_id:'invented-measured',used_on:'2026-02-02',note:'Invented corrected weighing'});
});

test('viewer has no manual entry action and browsing never writes',async({page})=>{
  await start(page,{viewer:true});await expect(panel(page).getByRole('button',{name:'Add measured blank',exact:true})).toHaveCount(0);
  await panel(page).getByLabel('Show excluded',{exact:true}).check();await expect(panel(page).getByRole('table',{name:'Excluded and unrecorded capsule uses'})).toContainText('mineral not recorded');expect(await writes(page)).toEqual([]);
});

test('zero loaded rows show a compact empty state without an epoch axis at every level',async({page})=>{
  await page.setViewportSize({width:1512,height:982});
  const apiReplies=Object.fromEntries([historyPath(),seriesPath('set'),seriesPath('all')].map(path=>[path,{status:200,body:{items:[]}}]));
  await start(page,{apiReplies});
  for(const name of ['By capsule','Set average','All sets']){
    await panel(page).getByRole('radio',{name,exact:true}).click();
    await expect(panel(page).getByText('0 loaded rows',{exact:true})).toBeVisible();
    await expect(panel(page).getByTestId('blank-empty-state')).toBeVisible();
    await expect(plot(page)).toHaveCount(0);await expect(panel(page).locator('.uplot')).toHaveCount(0);
    await expect(panel(page)).not.toContainText('1970');
    expect((await panel(page).getByTestId('blank-plot-frame').boundingBox())!.height).toBeLessThan(150);
  }
  expect(await writes(page)).toEqual([]);
});

test('hiding the only overlay leaves its control available to restore the plot',async({page})=>{
  const overlay=blankStat({...blankStatistics[0],set_key:batch.capsule_set_id});
  await start(page,{apiReplies:{[seriesPath('all')]:{status:200,body:{items:[]}},[seriesPath('all','batch','both',true)]:{status:200,body:{items:[overlay]}}}});
  await panel(page).getByRole('radio',{name:'All sets',exact:true}).click();
  await panel(page).getByLabel('Per-set overlay',{exact:true}).check();
  const toggle=panel(page).getByLabel('Capsule set legend',{exact:true}).getByRole('button');
  await expect(toggle).toHaveCount(1);await expect(plot(page)).toHaveCount(1);
  await toggle.click();await expect(plot(page)).toHaveCount(0);
  await expect(toggle).toBeVisible();await expect(toggle).toHaveAttribute('aria-pressed','false');
  await toggle.click();await expect(plot(page)).toHaveCount(1);expect(await writes(page)).toEqual([]);
});

for(const status of [404,405])test(`older server ${status} explains optional history on all three levels`,async({page})=>{
  const replies=Object.fromEntries([historyPath(),seriesPath('set'),seriesPath('all')].map(p=>[p,{status,body:{detail:'Invented old server'}}]));
  // Start waits for loaded rows only on supported responses.
  await start(page,{apiReplies:{[historyPath()]:{status:200,body:{items:[]}},...Object.fromEntries(Object.entries(replies).filter(([p])=>p!==historyPath()))}});
  for(const name of ['Set average','All sets']){await panel(page).getByRole('radio',{name,exact:true}).click();await expect(panel(page)).toContainText('This server does not have capsule blank history yet');}
  await page.evaluate(({path,status})=>{const f=(window as unknown as{__fake:{apiReplies:Record<string,unknown>}}).__fake;f.apiReplies[path]={status,body:{detail:'Invented old server'}};},{path:historyPath(),status});
  await panel(page).getByRole('radio',{name:'By capsule',exact:true}).click();await expect(panel(page)).toContainText('This server does not have capsule blank history yet');await expect(panel(page).getByRole('button',{name:'Add measured blank',exact:true})).toHaveCount(0);expect(await writes(page)).toEqual([]);
});

for(const eligibility of ['eligible','not_eligible'] as const)test(`Review Blanks shows ${eligibility} current use with eligible capsule history and exact navigation`,async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  const selected=reviewBatch.fractions[0],items=eligibility==='eligible'?blankHistory:[blankUse({row_id:'invented-selected-ineligible',fraction_id:selected.id,mineral:'apatite',eligibility:'not_eligible',eligibility_reason:'apatite: common Pb would inflate the apparent blank'}),...blankHistory.map(r=>({...r,fraction_id:`another-${r.fraction_id}`}))];
  await openWorkbench(page,{apiReplies:{[historyPath(undefined,1,'both',true)]:{status:200,body:{items}},'/v1/labs?limit=500':{status:200,body:[{id:lab,name:'Invented lab',my_role:'member'}]},[`/v1/tims/capsule-sets?limit=500&lab=${lab}`]:{status:200,body:[batch.capsule_set]}}});
  await page.getByRole('table',{name:'Individual results'}).getByRole('button',{name:new RegExp(selected.name)}).first().click();const boxes=await panelBoxes(page);
  await page.getByRole('tab',{name:'Blanks',exact:true}).click();await expect(panel(page)).toContainText(eligibility==='eligible'?'Selected fraction: eligible':'Selected fraction: not eligible Reason: apatite: common Pb would inflate the apparent blank');
  await expectBlankGeometry(panel(page),capsuleCoordinates,4);if(eligibility==='eligible')await expect(panel(page).locator('tr.current-use').first()).toBeVisible();stableBoxes(boxes,await panelBoxes(page));expect(await writes(page)).toEqual([]);
  const reviewHistory=page.getByTestId('review-view').getByTestId('blank-history');
  await reviewHistory.getByRole('button',{name:'Open in Capsule sets',exact:true}).click();await expect(page.getByRole('tab',{name:'TIMS',exact:true})).toHaveAttribute('aria-selected','true');
  const capsuleHistory=page.getByTestId('tims-view').getByTestId('blank-history');
  await expect(capsuleHistory.getByRole('combobox',{name:'Position',exact:true})).toHaveValue('1');await expect(capsuleHistory.getByRole('combobox',{name:'Blank capsule set',exact:true})).toHaveValue(batch.capsule_set_id);
  await expect(reviewHistory.locator('.uplot')).toHaveCount(0);
});

for(const [width,height] of [[1512,945],[1440,900],[1280,800],[1024,640],[2560,1440]])for(const theme of ['light','dark'])test(`stable frame and size fit ${width}×${height} ${theme}`,async({page},info)=>{
  await page.setViewportSize({width,height});await start(page,{theme});const before=await settledFrame(page);await expectBlankGeometry(panel(page),capsuleCoordinates,4);if(width>=1280)await expectPlotInViewport(page,height);
  for(const name of ['Set average','All sets','By capsule']){await panel(page).getByRole('radio',{name,exact:true}).click();await expect(panel(page).getByText(/loaded rows/)).toBeVisible();await expectBlankGeometry(panel(page),name==='By capsule'?capsuleCoordinates:statCoordinates(blankStatistics),name==='By capsule'?4:2);await expect.poll(()=>frame(page)).toEqual(before);if(width>=1280)await expectPlotInViewport(page,height);}
  await panel(page).getByLabel('Show excluded',{exact:true}).check();await expect(panel(page).getByRole('table',{name:'Excluded and unrecorded capsule uses'})).toBeAttached();await expect.poll(()=>frame(page)).toEqual(before);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await panel(page).evaluate(n=>n.scrollWidth<=n.clientWidth)).toBe(true);expect(await panel(page).locator('.blank-scroll').evaluate(n=>n.scrollWidth<=n.clientWidth)).toBe(true);
  await panel(page).scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath(`blank-history-${width}-${height}-${theme}.png`)});expect(await writes(page)).toEqual([]);
});

for(const [width,height] of [[1512,945],[1440,900],[1280,800],[1024,640],[2560,1440]])for(const theme of ['light','dark'])test(`Review Blanks dates, frame and labelled records fit ${width}×${height} ${theme}`,async({page})=>{
  await page.setViewportSize({width,height});await openWorkbench(page,{store:{theme,themeChosen:true}});
  const expand=page.getByRole('button',{name:'Expand Fraction details',exact:true});if(await expand.isVisible())await expand.click();
  await page.getByRole('tab',{name:'Blanks',exact:true}).click();
  const area=panel(page);await expectBlankGeometry(area,capsuleCoordinates,4);
  await area.getByTestId('blank-plot-frame').scrollIntoViewIfNeeded();
  expect(await area.evaluate(n=>n.scrollWidth<=n.clientWidth)).toBe(true);
  const table=area.getByRole('table',{name:'Capsule blank points'});
  await expect(table.locator('tbody tr')).toHaveCount(4);
  if((await area.boundingBox())!.width<=560){
    const sort=area.getByRole('combobox',{name:'Sort blank history',exact:true});await expect(sort).toBeVisible();
    await sort.selectOption('used_on:asc');await expect(table.locator('tbody tr').first()).toHaveAttribute('data-blank-row','invented-stale');
    const layout=await table.locator('tbody tr').first().evaluate(n=>[...n.querySelectorAll('td')].map(td=>{
      const box=td.getBoundingClientRect(),value=td.querySelector('.record-value')!.getBoundingClientRect();
      return{label:getComputedStyle(td,'::before').content,space:box.width,valueWidth:value.width,overflow:td.scrollWidth-td.clientWidth};
    }));
    expect(layout).toHaveLength(8);
    for(const field of layout){expect(field.label).not.toBe('none');expect(field.valueWidth).toBeGreaterThan(60);expect(field.overflow).toBeLessThanOrEqual(1);}
  }
  expect(await writes(page)).toEqual([]);
});
