import {test,expect,type Page} from '@playwright/test';
import {installFakeTauri} from './fake-tauri';
import {fixtures,batch as original} from './fixtures/tims';
const batch={...original,fractions:original.fractions.map(f=>({...f,status:'picked' as const}))};
const bulkPath=`/v1/tims/batches/${batch.id}/bulk`;
const writes=(page:Page)=>page.evaluate(()=>(window as unknown as {__fake:{writes:{method:string;path:string;body:unknown}[]}}).__fake.writes);
const editor=(page:Page)=>page.getByRole('region',{name:'Group editor',exact:true});
async function start(page:Page){
 await page.route('**/modules/manifest.json',route=>route.fulfill({json:{modules:[]}}));
 await page.addInitScript(installFakeTauri,{signedIn:true,store:{mode:'server',serverUrl:'http://localhost:8000',lastTab:'tims'},fixtures:{...fixtures,[`/v1/tims/batches/${batch.id}`]:batch}});
 await page.goto('./');
 await page.getByRole('region',{name:'Batch list',exact:true}).getByRole('button',{name:'Krogh · 2026-11-06',exact:true}).click();
}
async function selectTwo(page:Page){await page.getByTestId('tims-capsule').nth(0).click();await page.getByTestId('tims-capsule').nth(1).click({modifiers:['ControlOrMeta']});await expect(editor(page)).toBeVisible();}

test('fraction sample weight has no invented default, rejects zero, and queues exact measured text',async({page},info)=>{
  await start(page);
  await page.getByRole('button',{name:/^K1 z1(?: · |$)/}).click();
  const weights=page.getByRole('region',{name:'Fraction sample weight'});
  await expect(weights.getByText('Not recorded',{exact:true})).toBeVisible();
  const input=weights.getByLabel('Sample weight (mg)',{exact:true});
  await expect(input).toHaveValue('');
  await input.fill('0');await weights.getByRole('button',{name:'Save sample weight',exact:true}).click();
  await expect(weights.getByRole('status')).toContainText('greater than zero');expect(await writes(page)).toEqual([]);
  await input.fill('0.010000');await weights.getByRole('checkbox',{name:/Estimated/}).uncheck();
  await weights.getByRole('button',{name:'Save sample weight',exact:true}).click();
  await expect.poll(async()=>(await writes(page)).filter(w=>w.path===`/v1/fractions/${batch.fractions[0].id}`).length).toBe(1);
  expect((await writes(page)).at(-1)).toMatchObject({method:'PATCH',body:{sample_weight_mg:'0.010000',sample_weight_estimated:false}});
  await info.attach('fraction-sample-weight',{body:await page.screenshot(),contentType:'image/png'});
});

test('sample weights preserve exact decimal text in one expected-revision bulk outbox request',async({page},info)=>{
  await start(page);await selectTwo(page);
  const weights=editor(page).getByRole('region',{name:'Selected capsule sample weights'});
  await weights.getByLabel('Sample weight (mg)',{exact:true}).fill('0.010000');
  await weights.getByRole('checkbox',{name:/Estimated/}).uncheck();
  await weights.getByRole('button',{name:'Save selected sample weights',exact:true}).click();
  await expect.poll(async()=>(await writes(page)).filter(w=>w.path===bulkPath).length).toBe(1);
  const saved=(await writes(page)).find(w=>w.path===bulkPath)!;
  expect(saved.body).toMatchObject({target:'fraction',fraction_ids:batch.fractions.map(f=>f.id),set:{sample_weight_mg:'0.010000',sample_weight_estimated:false},expected:Object.fromEntries(batch.fractions.map(f=>[f.id,f.updated_at]))});
  await info.attach('group-sample-weight',{body:await page.screenshot(),contentType:'image/png'});
});
