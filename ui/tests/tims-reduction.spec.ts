import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { installFakeTauri, type FakeOptions } from './fake-tauri';
import { fixtures, batch } from './fixtures/tims';
import { timsFraction, timsGrainFraction } from './fixtures/review';
import { calls } from './review-helpers';
import { fractionId, otherFractionId, reductionFixtures, reductionRows, unapprovedRatio, draftRatio, draftDate, dateRevision, ratioRevision } from './fixtures/tims-reduction';

// playwright.config.ts reads UPBLAB_E2E_PORT; no fixed or bound port in this spec.
// Match home.spec.ts: optional screenshot settings without Node globals in the UI config.
const screenshotEnv=(globalThis as unknown as {process:{env:Record<string,string|undefined>}}).process.env;
const fractions = [{ ...timsFraction, id: fractionId, sample_weight_mg:'0.010000',sample_weight_estimated:true }, { ...timsGrainFraction, id: otherFractionId }];
const reductionBatch = { ...batch, fractions, capsule_map: { ...batch.capsule_map, '1': fractionId, '2': otherFractionId } };
const api = {
  ...reductionFixtures,
  [`/v1/fractions/${fractionId}`]:fractions[0],
  [`/v1/tims/batches/${batch.id}`]: reductionBatch,
  '/v1/fractions?limit=500&mount=mount-demo': fractions,
  '/v1/fractions?limit=500&sample=sample-a': fractions,
};
async function start(page: Page, options: Partial<FakeOptions> = {}, expectedRows = 2) {
  await page.route('**/modules/manifest.json', route => route.fulfill({json:{modules:[]}}));
  await page.addInitScript(installFakeTauri, { signedIn:true, ...options, store:{mode:'server',serverUrl:'http://localhost:8000',lastTab:'tims',...options.store}, fixtures:{...fixtures,...api,...options.fixtures} });
  await page.goto('./');
  await page.getByRole('region',{name:'Batch list',exact:true}).getByRole('button',{name:'Krogh · 2026-11-06',exact:true}).click();
  await page.getByRole('radio',{name:'Reduction',exact:true}).click();
  await expect(page.getByTestId('reduction-row')).toHaveCount(expectedRows);
}
async function capture(page: Page, info: TestInfo, name: string) {
  const shot=await page.screenshot({animations:'disabled'});
  expect(Array.from(shot.subarray(0,8))).toEqual([137,80,78,71,13,10,26,10]);
  await info.attach(name,{body:shot,contentType:'image/png'});
  // The supervisor may establish/update pixel baselines in the browser-capable run.
  if(screenshotEnv.UPBLAB_E2E_SNAPSHOTS==='1') await expect(page).toHaveScreenshot(`${name}.png`,{animations:'disabled',maxDiffPixelRatio:0.01});
}
const overviewCalls = async (page: Page) => (await calls(page)).filter(([command,args])=>command==='api_get' && String(args?.path).startsWith('/v1/tims/reduction/fractions?'));
for (const size of [{width:1280,height:800},{width:1440,height:900}]) test(`Reduction overview fits ${size.width}, pages by scope and opens agreed links`, async({page},info)=>{
  await page.setViewportSize(size); await start(page);
  const view=page.getByTestId('tims-reduction');
  await expect(view.getByText('Stale',{exact:true}).first()).toBeVisible();
  await expect(view.getByText('Pb: attached, 1 aborted, 1 rerun')).toBeVisible();
  await expect(view.getByText('100.1235 ± 0.0123').first()).toBeVisible();
  expect(await overviewCalls(page)).toHaveLength(1);
  await page.getByTestId('reduction-row').nth(1).getByRole('button',{name:'Attach runs',exact:true}).click();
  await expect.poll(async()=>(await calls(page)).filter(([command])=>command==='tims_reduction_launch').pop()?.[1]?.url).toBe(`filament://fraction/${otherFractionId}`);
  await page.getByRole('radio',{name:'Sample',exact:true}).click();
  await page.getByLabel('Reduction sample').selectOption('sample-a');
  await expect(page.getByTestId('reduction-row')).toHaveCount(2);
  expect((await overviewCalls(page)).map(([,args])=>String(args?.path))).toContain('/v1/tims/reduction/fractions?limit=500&sample_id=sample-a');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await expect(view.getByRole('columnheader',{name:'Capsule · Fraction',exact:true})).toBeVisible();
  await expect(view.getByText('Current',{exact:true}).first()).toBeVisible();
  await expect(view.getByText('Draft',{exact:true}).first()).toBeVisible();
  await expect(view.getByText('Avery Example',{exact:true}).first()).toBeVisible();
  await expect(view.getByText('100.123456789 ± 0.0123456',{exact:true})).toHaveCount(0);
  expect(await view.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  await capture(page,info,`reduction-overview-${size.width}`);
  await view.getByRole('button',{name:'Open fraction z1',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('reduction-detail')).toBeVisible();
});
test('Fraction detail compares immutable documents and queues hash-pinned approval with an explicit conflict',async({page},info)=>{
  await start(page,{apiReplies:{[`POST /v1/tims/reduction/fractions/${fractionId}/current`]:{status:409,body:{code:'current_conflict',detail:'Current ratio changed; review the latest pointer.',current_id:draftRatio.id,parent_id:null}}}});
  await page.getByTestId('reduction-row').first().getByRole('button',{name:'Open fraction z1',exact:true}).click();
  const detail=page.getByTestId('reduction-detail');
  await expect(detail.getByRole('region',{name:'Fraction sample weight',exact:true}).getByText('0.01 mg · estimated',{exact:true})).toBeVisible();
  await expect(detail.getByText('invented-run.xls',{exact:false})).toBeVisible();
  await expect(detail.getByText(`SHA-256 ${'a'.repeat(64)}`)).toBeVisible();
  await detail.getByLabel('Inspect revision',{exact:true}).selectOption(unapprovedRatio.id);
  await detail.getByLabel('Compare revision',{exact:true}).selectOption(draftRatio.id);
  await expect(detail.getByRole('region',{name:'Revision comparison'}).getByText('Parameters /dead_time_ns')).toBeVisible();
  await expect(detail.getByText('1.2345678901234567',{exact:true})).toBeVisible();
  await detail.getByRole('button',{name:'Make current',exact:true}).click();
  await expect(detail.getByText('Needs reconciliation',{exact:false})).toBeVisible();
  const writes=await page.evaluate(()=>(window as unknown as {__fake:{writes:{method:string;path:string;body:unknown}[]}}).__fake.writes);
  expect(writes.find(write=>write.path.endsWith('/current'))).toMatchObject({method:'POST',body:{kind:'ratio',revision_id:unapprovedRatio.id,revision_hash:unapprovedRatio.revision_hash,expected_current_id:draftRatio.id,expected_parent_id:draftRatio.id}});
  await detail.getByRole('button',{name:'Discard saved request and refresh',exact:true}).click();
  await expect(detail.getByText('Needs reconciliation',{exact:false})).toHaveCount(0);
  await expect(detail.getByText('Saved here, not sent yet',{exact:false})).toHaveCount(0);
  await detail.getByRole('radio',{name:'Dates',exact:true}).click();
  await detail.getByLabel('Inspect revision',{exact:true}).selectOption(draftDate.id);
  await expect(detail.getByRole('button',{name:'Make current',exact:true})).toBeDisabled();
  await capture(page,info,'fraction-detail');
});
test('Delivered approval refreshes current and clears pending status',async({page})=>{
  await start(page,{apiReplies:{[`POST /v1/tims/reduction/fractions/${fractionId}/current`]:{status:200,body:{fraction_id:fractionId,ratio_id:unapprovedRatio.id,date_id:dateRevision.id,approval_id:'invented-approval',revision_hash:unapprovedRatio.revision_hash,date_stale:true}}}});
  await page.getByTestId('reduction-row').first().getByRole('button',{name:'Open fraction z1',exact:true}).click();
  const detail=page.getByTestId('reduction-detail');
  await detail.getByLabel('Inspect revision',{exact:true}).selectOption(unapprovedRatio.id);
  await page.evaluate(({path,row})=>{
    (window as unknown as {__fake:{fixtures:Record<string,unknown>}}).__fake.fixtures[path]=[row];
  },{path:`/v1/tims/reduction/fractions?limit=500&fraction_ids=${fractionId}`,row:{...reductionRows[0],current_ratio:{...unapprovedRatio,is_current:true,ever_approved:true},latest_ratio:{...unapprovedRatio,is_current:true,ever_approved:true}}});
  await detail.getByRole('button',{name:'Make current',exact:true}).click();
  await expect(detail.getByText('Saved by UPbDB.',{exact:true})).toBeVisible();
  await expect(detail.getByRole('button',{name:'Make current',exact:true})).toHaveCount(0);
  await expect(detail.getByText('Saved here, not sent yet',{exact:false})).toHaveCount(0);
});
test('Missing app is explained plainly without changing current revisions',async({page})=>{
  await start(page,{reductionLaunchErrors:['filament is not installed. Install it and try again.']});
  await page.getByTestId('reduction-row').nth(1).getByRole('button',{name:'Attach runs',exact:true}).click();
  await expect(page.getByText('filament is not installed. Install it and try again.')).toBeVisible();
});
test('Overview follows an opaque cursor only on Load more',async({page})=>{
  const next={...reductionRows[1],fraction_id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',name:'z3'};
  await start(page,{apiReplies:{
    '/v1/tims/reduction/fractions?limit=500&batch_id=batch-synthetic':{status:200,body:reductionRows,nextCursor:'invented-cursor'},
    '/v1/tims/reduction/fractions?limit=500&after=invented-cursor&batch_id=batch-synthetic':{status:200,body:[next]},
  }});
  expect(await overviewCalls(page)).toHaveLength(1);
  await page.getByRole('button',{name:'Load more fractions',exact:true}).click();
  await expect(page.getByTestId('reduction-row')).toHaveCount(3);
  expect(await overviewCalls(page)).toHaveLength(2);
});
test('Cached Reduction remains readable offline and pending requests are labelled separately from current',async({page})=>{
  await start(page,{cached:{asOf:'2026-11-29T12:00:00Z',reason:'unreachable'}});
  await expect(page.getByTestId('tims-reduction').getByText('100.1235 ± 0.0123').first()).toBeVisible();
  await page.getByTestId('reduction-row').first().getByRole('button',{name:'Open fraction z1',exact:true}).click();
  const detail=page.getByTestId('reduction-detail');
  await detail.getByLabel('Inspect revision',{exact:true}).selectOption(unapprovedRatio.id);
  await detail.getByRole('button',{name:'Make current',exact:true}).click();
  await expect(detail.getByText('Saved here, not sent yet',{exact:false}).first()).toBeVisible();
  expect(await page.evaluate(()=>(window as unknown as {__fake:{writes:unknown[]}}).__fake.writes.length)).toBe(0);
});

test('Latest formerly approved revision stays distinct from an older current pointer before approvals load',async({page})=>{
  const row={...reductionRows[0],current_ratio:{...ratioRevision,is_current:true,ever_approved:true},latest_ratio:{...draftRatio,is_current:false,ever_approved:true},current_date:{...dateRevision,is_stale:false},latest_date:draftDate,date_stale:false};
  await start(page,{fixtures:{'/v1/tims/reduction/fractions?limit=500&batch_id=batch-synthetic':[row,reductionRows[1]]}});
  const first=page.getByTestId('reduction-row').first();
  await expect(first.getByText('Earlier approved',{exact:true})).toBeVisible();
  await expect(first.getByText('Current',{exact:true}).first()).toBeVisible();
  await expect(first.getByText('Stale',{exact:true})).toHaveCount(1);
  expect((await calls(page)).filter(([command,args])=>command==='api_get' && String(args?.path).includes('/approvals'))).toHaveLength(0);
});
test('Table header remains visible when a large loaded page scrolls',async({page},info)=>{
  await page.setViewportSize({width:1280,height:800});
  const rows=Array.from({length:60},(_,index)=>({...reductionRows[1],fraction_id:`${String(index+100).padStart(8,'0')}-1111-4111-8111-111111111111`,name:`z${index+10}`}));
  await start(page,{fixtures:{'/v1/tims/reduction/fractions?limit=500&batch_id=batch-synthetic':rows}},60);
  const view=page.getByTestId('tims-reduction');
  await view.evaluate(element=>{element.scrollTop=element.scrollHeight;});
  await expect(view.getByRole('columnheader',{name:'Capsule · Fraction',exact:true})).toBeVisible();
  const header=await view.getByRole('columnheader',{name:'Capsule · Fraction',exact:true}).boundingBox(), box=await view.boundingBox();
  expect(header!.y).toBeGreaterThanOrEqual(box!.y-1); expect(header!.y).toBeLessThan(box!.y+40);
  expect(await view.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  await capture(page,info,'reduction-sticky-header');
});


test('completed batch Reduction loads the weight editor progressively and refreshes delivered exact edits',async({page},info)=>{
  const completed={...reductionBatch,completed_at:'2026-11-30T12:00:00Z'};
  await start(page,{fixtures:{[`/v1/tims/batches/${batch.id}`]:completed}});
  const path=`/v1/fractions/${fractionId}`;
  await page.evaluate(path=>(window as unknown as {__fake:{holdApi:(key:string)=>void}}).__fake.holdApi(`GET ${path}`),path);
  await page.getByTestId('reduction-row').first().getByRole('button',{name:'Open fraction z1',exact:true}).click();
  const detail=page.getByTestId('reduction-detail');
  await expect(detail.getByRole('region',{name:'Fraction sample weight',exact:true})).toHaveCount(0);
  await expect(detail.getByText('invented-run.xls',{exact:false})).toBeVisible();
  await page.evaluate(path=>(window as unknown as {__fake:{releaseApi:(key:string)=>void}}).__fake.releaseApi(`GET ${path}`),path);
  const weights=detail.getByRole('region',{name:'Fraction sample weight',exact:true});
  const input=weights.getByLabel('Sample weight (mg)',{exact:true});
  await expect(input).toHaveValue('0.01');
  await input.fill('0.010000');
  await expect(weights.getByRole('button',{name:'Save sample weight',exact:true})).toBeDisabled();
  await input.fill('0.000001');
  await weights.getByRole('checkbox',{name:'Estimated',exact:true}).uncheck();
  const updated={...fractions[0],sample_weight_mg:'0.000001',sample_weight_estimated:false};
  await page.evaluate(({path,updated})=>{(window as unknown as {__fake:{fixtures:Record<string,unknown>}}).__fake.fixtures[path]=updated;},{path,updated});
  const before=(await calls(page)).filter(([cmd,args])=>cmd==='api_get'&&args?.path===path).length;
  await weights.getByRole('button',{name:'Save sample weight',exact:true}).click();
  const writes=()=>page.evaluate(()=>(window as unknown as {__fake:{writes:{path:string;method:string;body:unknown}[]}}).__fake.writes);
  await expect.poll(async()=>(await writes()).filter(w=>w.path===path).length).toBe(1);
  expect((await writes()).find(w=>w.path===path)).toMatchObject({method:'PATCH',body:{sample_weight_mg:'0.000001',sample_weight_estimated:false}});
  expect(Object.keys(((await writes()).find(w=>w.path===path)!).body as object).sort()).toEqual(['sample_weight_estimated','sample_weight_mg']);
  await expect(weights.getByText('0.000001 mg · measured',{exact:true})).toBeVisible();
  await expect.poll(async()=>(await calls(page)).filter(([cmd,args])=>cmd==='api_get'&&args?.path===path).length).toBe(before+1);
  await expect(input).toHaveValue('0.000001');
  await expect(weights.getByRole('checkbox',{name:'Estimated',exact:true})).not.toBeChecked();
  await expect(weights.getByRole('button',{name:'Save sample weight',exact:true})).toBeDisabled();
  // Revalidating the same identity updates pristine fields without remounting the detail.
  const canonical={...updated,sample_weight_mg:'0.02',sample_weight_estimated:true};
  await page.evaluate(({path,canonical})=>{(window as unknown as {__fake:{fixtures:Record<string,unknown>}}).__fake.fixtures[path]=canonical;},{path,canonical});
  await detail.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(input).toHaveValue('0.02');
  await expect(weights.getByRole('checkbox',{name:'Estimated',exact:true})).toBeChecked();
  await input.fill('0.03');
  await detail.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(weights.getByText('0.02 mg · estimated',{exact:true})).toBeVisible();
  await expect(input).toHaveValue('0.03');
  await capture(page,info,'completed-reduction-sample-weight');
});
