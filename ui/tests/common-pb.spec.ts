import {test,expect} from '@playwright/test';
import {openReview,calls} from './review-helpers';
import {layoutHome,layoutFixtures} from './fixtures/home-layout';
import {session,table} from './fixtures/review';
import {workbenchFixtures,dates} from './fixtures/review5b';
import {installFakeTauri} from './fake-tauri';
import {fixtures as timsFixtures,solutions} from './fixtures/tims';
const pin={source:'measured',records:[{revision_id:'invented-pb-r4',content_hash:'invented-hash',label:'Sample with a very long name apatite leachate L12 (DS74)'}],combine:'single',resolved:{r76:.84,r76_1s:.002,n:1,mswd:null}};
const config={decision:{common_pb_method:'207'},common_pb_options:{common_pb_model:'measured',measured:pin}};
const listPath='/v1/tims/pb-compositions?sample_id=sample-0&limit=100';
const detailPath='/v1/tims/pb-compositions/invented-pb-r4';
const composition={revision_id:'invented-pb-r4',label:pin.records[0].label,method:'ds74_double_spike',leach_step:'L4',leach_step_ordinal:4,created_at:'2026-12-02T12:00:00Z',r64:18,r74:15,r84:38,cov:[[.01,0,0],[0,.04,0],[0,0,.09]],reported:{r76:.84,r76_2s:.004}};
for(const [width,height] of [[1280,800],[1440,900]])for(const theme of ['light','dark']){
 test(`sample Common Pb card and lazy history fit ${width}x${height} ${theme}`,async({page})=>{
  await page.setViewportSize({width,height});
  await layoutHome(page,true,{theme,themeChosen:true},{...layoutFixtures,[listPath]:[composition],[detailPath]:{...composition,history:[{revision_id:'invented-pb-r3',created_at:'2026-12-01'}]}});
  await page.getByRole('radio',{name:'Records; Samples and Projects',exact:true}).click();
  await expect(page.getByTestId('samples-row').first().getByRole('button')).toHaveCount(1);
  await page.getByText('Common Pb · Sample 0',{exact:true}).click();
  const card=page.getByTestId('common-pb-card');await expect(card).toContainText('18 ± 0.2 (2σ)');await expect(card).toContainText('0.84 ± 0.004 (2σ)');
  expect((await calls(page)).filter(([c,a])=>c==='api_get'&&a?.path===detailPath)).toHaveLength(0);
  await card.getByText('Revision history · invented-pb-r4',{exact:true}).click();await expect(card).toContainText('invented-pb-r3');
  expect((await calls(page)).filter(([c,a])=>c==='api_get'&&a?.path===detailPath)).toHaveLength(1);
  expect(await card.evaluate(n=>n.scrollWidth<=n.clientWidth)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
 test(`LA and TIMS stored basis and TW markers fit ${width}x${height} ${theme}`,async({page})=>{
  await page.setViewportSize({width,height});
  const timsDates=dates.map(d=>({...d,settings_canonical_json:JSON.stringify({common_pb:{model:'measured',...pin}})}));
  const storedTable={...table,run:{...table.run,parameter_document:config}};
  const fixtures={...workbenchFixtures,[`/v1/sessions/${session.id}/results?run=preferred`]:storedTable,[`/v1/sessions/${session.id}/results?run=run-preferred`]:storedTable,'/v1/reductions/run-preferred':{id:'run-preferred',parameter_document:config},'/v1/tims/reduction/date-revisions/details':{items:timsDates,remaining_ids:[]}};
  await openReview(page,{store:{theme,themeChosen:true,reviewSplit:false},fixtures});
  expect((await calls(page)).filter(([c,a])=>c==='api_get'&&a?.path==='/v1/reductions/run-preferred')).toHaveLength(0);
  await expect(page.getByRole('button',{name:'Inspect stored basis',exact:true})).toHaveCount(0);
  await expect(page.getByTestId('common-pb-basis')).toContainText('207 · measured');await expect(page.getByTestId('common-pb-basis')).toHaveAttribute('title',/revision invented-pb-r4/);expect((await calls(page)).filter(([c,a])=>c==='api_get'&&a?.path==='/v1/reductions/run-preferred')).toHaveLength(0);
  const basis=page.getByTestId('common-pb-basis'),run=page.getByTestId('spot-run').locator('.run');
  const basisBox=(await basis.boundingBox())!,runBox=(await run.boundingBox())!;
  expect(Math.abs(basisBox.y-runBox.y)).toBeLessThanOrEqual(2);
  expect(basisBox.x).toBeGreaterThanOrEqual(runBox.x+runBox.width);
  expect(basisBox.height).toBeLessThanOrEqual(runBox.height+2);
  expect(await basis.getAttribute('title')).toContain(pin.records[0].label);
  const details=page.getByTestId('review-details');
  await basis.evaluate(n=>n.scrollIntoView({block:'nearest',inline:'nearest'}));
  expect(await details.evaluate(n=>n.scrollWidth<=n.clientWidth&&n.scrollLeft===0)).toBe(true);
  expect(await basis.evaluate(n=>getComputedStyle(n).textOverflow)).toBe('ellipsis');
  await page.getByRole('radio',{name:'Tera-Wasserburg',exact:true}).click();
  const toggle=page.getByRole('button',{name:'Common Pb markers',exact:true});await expect(toggle).toHaveAttribute('aria-pressed','true');
  const chart=page.getByTestId('review-view').getByTestId('review-plot');
  await expect.poll(async()=>{const b=JSON.parse((await chart.getAttribute('data-viewport'))!);return b.x[0]<0&&b.x[1]>0&&b.y[0]<.836&&b.y[1]>.844;}).toBe(true);
  await expect(page.getByTestId('common-pb-marker')).toContainText('0.84 ± 0.004 (2σ)');
  await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','false');await toggle.click();
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();await expect(page.getByTestId('common-pb-basis')).toContainText('measured');
  await page.getByRole('radio',{name:'Tera-Wasserburg',exact:true}).click();await expect(page.getByRole('button',{name:'Common Pb markers',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
 test(`DS74 calibration group fits ${width}x${height} ${theme}`,async({page})=>{
  await page.setViewportSize({width,height});await page.route('**/modules/manifest.json',r=>r.fulfill({json:{modules:[]}}));
  const ds74={...solutions[0],id:'invented-ds74',name:'Invented DS74',spike_type:'74',isotopes:['207Pb','204Pb']};
  await page.addInitScript(installFakeTauri,{signedIn:true,store:{mode:'server',serverUrl:'http://localhost:8000',lastTab:'tims',theme,themeChosen:true},fixtures:{...timsFixtures,'/v1/tims/spikes':[...solutions,ds74]}});await page.goto('./');
  await page.getByRole('navigation',{name:'TIMS sections'}).getByRole('button',{name:'Spikes',exact:true}).click();
  const catalogue=page.getByRole('region',{name:'Spike solutions'});await expect(catalogue.getByRole('heading',{name:'U-Pb tracers',exact:true})).toBeVisible();await expect(catalogue.getByRole('heading',{name:'Pb isotope composition',exact:true})).toBeVisible();await catalogue.getByRole('button',{name:'Invented DS74',exact:true}).click();
  await expect(page.getByRole('article',{name:'Selected spike'})).toContainText('Pb isotope composition');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

test('missing stored basis stays compact and makes no run-detail request at 1024x640',async({page})=>{
 await page.setViewportSize({width:1024,height:640});
 await openReview(page);
 const basis=page.getByTestId('common-pb-basis');
 await expect(basis).toContainText('Common Pb: not recorded');
 await expect(basis).toHaveAttribute('title',/Source: stored result\/run settings.*shared 60 s cache/);
 await expect(page.getByRole('button',{name:'Inspect stored basis',exact:true})).toHaveCount(0);
 expect((await calls(page)).filter(([c,a])=>c==='api_get'&&String(a?.path).startsWith('/v1/reductions/'))).toHaveLength(0);
 expect(await basis.evaluate(n=>getComputedStyle(n).whiteSpace)).toBe('nowrap');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
