import {test,expect,type Page} from '@playwright/test';
import {installFakeTauri,type FakeOptions} from './fake-tauri';
import {fixtures,batch as original} from './fixtures/tims';
const batch={...original,fractions:original.fractions.map(f=>({...f,status:'picked' as const}))};
const bulkPath=`/v1/tims/batches/${batch.id}/bulk`;
const writes=(page:Page)=>page.evaluate(()=>(window as unknown as {__fake:{writes:{method:string;path:string;body:unknown}[]}}).__fake.writes);
const editor=(page:Page)=>page.getByRole('region',{name:'Group editor',exact:true});
async function start(page:Page,completed=false,options:Partial<FakeOptions>={}){
 const record={...batch,completed_at:completed?'2026-11-30T12:00:00Z':null};
 await page.route('**/modules/manifest.json',route=>route.fulfill({json:{modules:[]}}));
 await page.addInitScript(installFakeTauri,{signedIn:true,...options,store:{mode:'server',serverUrl:'http://localhost:8000',lastTab:'tims'},fixtures:{...fixtures,[`/v1/tims/batches/${batch.id}`]:record,...options.fixtures}});
 await page.goto('./');
 await page.getByRole('region',{name:'Batch list',exact:true}).getByRole('button',{name:'Krogh · 2026-11-06',exact:true}).click();
}
async function selectTwo(page:Page){await page.getByTestId('tims-capsule').nth(0).click();await page.getByTestId('tims-capsule').nth(1).click({modifiers:['ControlOrMeta']});await expect(editor(page)).toBeVisible();}

test('completed fraction permits exact weight edits while chemistry stays locked',async({page},info)=>{
  await start(page,true);
  await page.getByRole('button',{name:/^K1 z1(?: · |$)/}).click();
  await expect(page.getByRole('button',{name:'Browse GrainAtlas',exact:true})).toBeDisabled();
  await page.getByText('Fraction status and notes',{exact:true}).click();
  await expect(page.getByLabel('Status',{exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Save fraction here',exact:true})).toBeDisabled();
  const weights=page.getByRole('region',{name:'Fraction sample weight'});
  await expect(weights.getByText('Not recorded',{exact:true})).toBeVisible();
  const input=weights.getByLabel('Sample weight (mg)',{exact:true});
  await expect(input).toHaveValue('');
  await input.fill('0');await weights.getByRole('button',{name:'Save sample weight',exact:true}).click();
  await expect(weights.getByRole('status')).toContainText('greater than zero');expect(await writes(page)).toEqual([]);
  await input.fill('0.010000');await weights.getByRole('checkbox',{name:/Estimated/}).uncheck();
  await weights.getByRole('button',{name:'Save sample weight',exact:true}).click();
  await expect.poll(async()=>(await writes(page)).filter(w=>w.path===`/v1/fractions/${batch.fractions[0].id}`).length).toBe(1);
  expect((await writes(page)).at(-1)).toMatchObject({method:'PATCH'});
  expect((await writes(page)).at(-1)?.body).toEqual({sample_weight_mg:'0.01',sample_weight_estimated:false});
  await info.attach('fraction-sample-weight',{body:await page.screenshot(),contentType:'image/png'});
});

test('completed group queues only canonical weight fields with expected revisions',async({page},info)=>{
  await start(page,true);await selectTwo(page);
  await expect(editor(page).getByRole('button',{name:'Preview group edit',exact:true})).toBeDisabled();
  const weights=editor(page).getByRole('region',{name:'Selected capsule sample weights'});
  await weights.getByLabel('Sample weight (mg)',{exact:true}).fill('0.010000');
  await weights.getByRole('checkbox',{name:/Estimated/}).uncheck();
  await weights.getByRole('button',{name:'Save selected sample weights',exact:true}).click();
  await expect.poll(async()=>(await writes(page)).filter(w=>w.path===bulkPath).length).toBe(1);
  const saved=(await writes(page)).find(w=>w.path===bulkPath)!;
  expect(saved.body).toEqual({target:'fraction',fraction_ids:batch.fractions.map(f=>f.id),set:{sample_weight_mg:'0.01',sample_weight_estimated:false},expected:Object.fromEntries(batch.fractions.map(f=>[f.id,f.updated_at]))});
  await info.attach('group-sample-weight',{body:await page.screenshot(),contentType:'image/png'});
});


test('equivalent padded and canonical group weights are not mixed and cannot queue a no-op',async({page})=>{
 const record={...batch,completed_at:'2026-11-30T12:00:00Z',fractions:batch.fractions.map((f,i)=>({...f,sample_weight_mg:i?'0.01':'0.010000',sample_weight_estimated:true}))};
 await start(page,true,{fixtures:{[`/v1/tims/batches/${batch.id}`]:record}});await selectTwo(page);
 const weights=editor(page).getByRole('region',{name:'Selected capsule sample weights'});
 await expect(weights).not.toContainText('mixed weights');
 await expect(weights.getByLabel('Sample weight (mg)',{exact:true})).toHaveValue('0.01');
 await weights.getByLabel('Sample weight (mg)',{exact:true}).fill('0.010000');
 await expect(weights.getByRole('button',{name:'Save selected sample weights',exact:true})).toBeDisabled();
 expect(await writes(page)).toEqual([]);
});

test('completed-batch refusal stops the weight outbox and explains atomic rejection',async({page},info)=>{
 await start(page,true,{apiReplies:{[`PATCH /v1/fractions/${batch.fractions[0].id}`]:{status:409,body:{code:'batch_completed',detail:'Mixed chemistry and weight fields refused.'}}}});
 await page.getByRole('button',{name:/^K1 z1(?: · |$)/}).click();
 const weights=page.getByRole('region',{name:'Fraction sample weight'});
 await weights.getByLabel('Sample weight (mg)',{exact:true}).fill('0.000001');
 await weights.getByRole('button',{name:'Save sample weight',exact:true}).click();
 await expect(weights).toContainText('Needs reconciliation');
 await expect(weights).toContainText('Requests mixing weight with chemistry');
 await expect(weights).toContainText('no changes were saved');
 await expect(weights).toContainText('409');
 expect((await writes(page)).filter(w=>w.path===`/v1/fractions/${batch.fractions[0].id}`)).toHaveLength(1);
 await weights.getByRole('button',{name:'Discard saved request',exact:true}).click();
 await expect(weights).not.toContainText('Needs reconciliation');
 await info.attach('completed-weight-refusal',{body:await page.screenshot(),contentType:'image/png'});
});
