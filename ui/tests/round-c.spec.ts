import {expect,test,type Page} from '@playwright/test';
import {openReview,calls} from './review-helpers';
import {openWorkbench,writes} from './workbench-helpers';
import {problems} from './problems';
import {session} from './fixtures/review';
const context={samples:{count:3,items:[{id:'demo-s',name:'Demo sample',project:'DEMO-C',locality:'Invented locality',latitude:'0.000000',longitude:'0.000000'}]},references:{count:1,items:[{role:'primary_standard',name:'RM demo'}]}};
const laser={...session,preferred_run:{id:'demo-run',status:'completed',completed_at:'2026-11-01T12:00:00Z'},reduction_context:context,session_key:'Demo LA session',instrument:{name:'Demo laser'},project_code:'DEMO-C',analyst:'Demo analyst'};
const tims={id:'["2026-11-01","Demo TIMS"]',analysis_date:'2026-11-01',instrument:'Demo TIMS',acquisition_count:4,fraction_count:2,samples:{count:1,items:[{id:'demo-s',label:'Demo sample'}]},batches:{count:0,items:[]},capsule_sets:{count:0,items:[]},current_revision_count:1,draft_revision_count:0,stale_revision_count:0,last_changed:'2026-11-01T12:00:00Z',reduction_context:context};
async function reduce(page:Page,theme='light'){
 await openReview(page,{waitForSpots:false,store:{lastTab:'reduce',theme,themeChosen:true},apiReplies:{'/v1/sessions?limit=200&with_context=true':{status:200,body:[laser]},'/v1/tims/reduction/runs?limit=200&q=&with_context=true':{status:200,body:[tims]}}});
 await expect(page.getByTestId('reduce-view')).toBeVisible();await expect(page.getByTestId('reduce-workbench').getByTestId('reduction-card')).toHaveCount(2);
}
const frame=(page:Page)=>page.getByTestId('reduce-workbench').boundingBox();
function stable(a:Awaited<ReturnType<typeof frame>>,b:Awaited<ReturnType<typeof frame>>){expect(a).toBeTruthy();expect(b).toBeTruthy();for(const k of ['x','y','width','height'] as const)expect(Math.abs(a![k]-b![k])).toBeLessThanOrEqual(2);}
for(const [width,height] of [[1440,900],[1280,800],[1024,640]])for(const theme of ['light','dark'])test(`Reduce four compositions fit ${width} × ${height} ${theme}`,async({page})=>{
 await page.setViewportSize({width,height});await reduce(page,theme);const outer=await frame(page);
 for(const view of ['Lanes','Grid + details']){await page.getByRole('radio',{name:view,exact:true}).click();const box=await frame(page);stable(outer,box);
  for(const density of ['Cards','Compact']){await page.getByRole('radio',{name:density,exact:true}).click();stable(box,await frame(page));const card=page.getByTestId('reduce-sessions').getByTestId('reduction-card').first();await card.getByRole('button',{name:/Demo LA session/}).click();stable(box,await frame(page));await expect.poll(()=>problems(page,'Reduce')).toEqual([]);}
 }
 expect(outer!.width).toBeGreaterThan(800);expect(await writes(page)).toEqual([]);
});
test('Reduce search, filters, sort, grouping, method selection and inline details are read only',async({page})=>{
 await reduce(page);const view=page.getByTestId('reduce-view'),count=(await calls(page)).length;
 await view.getByLabel('Search reductions').fill('no matching demo');await expect(view.getByTestId('reduction-card')).toHaveCount(0);
 await view.getByRole('button',{name:'Clear filters',exact:true}).click();
 for(const [label,value] of [['Sample','Demo sample'],['Project','DEMO-C'],['Instrument','Demo laser'],['Status','current']]){await view.getByRole('combobox',{name:label,exact:true}).selectOption(value);await expect(view.getByTestId('reduce-sessions').getByTestId('reduction-card')).toHaveCount(1);}
 await view.getByLabel('Acquired from',{exact:true}).fill('2026-01-01');await view.getByLabel('Acquired to',{exact:true}).fill('2026-12-31');
 for(const sort of ['oldest','newest','name','count'])await view.getByRole('combobox',{name:'Sort',exact:true}).selectOption(sort);
 for(const group of ['sample','project','month','none'])await view.getByRole('combobox',{name:'Group',exact:true}).selectOption(group);
 await view.getByRole('button',{name:'Clear filters',exact:true}).click();await view.getByRole('radio',{name:'Grid + details',exact:true}).click();
 const details=view.getByRole('complementary',{name:'Reduction details'});await expect(details).toContainText('Demo LA session');
 await view.getByRole('radio',{name:'TIMS reduction',exact:true}).click();await expect(details).toContainText('Demo TIMS');await expect(details).not.toContainText('Demo LA session');
 expect(await writes(page)).toEqual([]);const newCalls=(await calls(page)).slice(count).filter(([command])=>command==='api_get');expect(newCalls).toEqual([]);
 // Reload the same account/server; view and density preferences survive.
 await view.getByRole('radio',{name:'Compact',exact:true}).click();await page.getByRole('tab',{name:'Home',exact:true}).click();await page.getByRole('tab',{name:'Reduce',exact:true}).click();await expect(view.getByRole('radio',{name:'Grid + details',exact:true})).toHaveAttribute('aria-checked','true');await expect(view.getByRole('radio',{name:'Compact',exact:true})).toHaveAttribute('aria-checked','true');
});
test('Compile hides panels, persists, restores and protects its last plot',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await openWorkbench(page,{compile:true});
 const workspace=page.getByTestId('compile-view');
 await workspace.locator('[data-panel=concordia]').evaluate(node=>{(window as unknown as {__roundCPanel:Element}).__roundCPanel=node;});
 await workspace.getByText('Panels',{exact:true}).click();await workspace.getByRole('menuitemcheckbox',{name:'Concordia',exact:true}).click();await workspace.getByRole('menuitemcheckbox',{name:'Ranked dates',exact:true}).click();
 const distribution=workspace.getByRole('menuitemcheckbox',{name:'Distribution',exact:true});await expect(distribution).toBeDisabled();await expect(workspace.getByText('At least one plot must stay visible.',{exact:true})).toBeVisible();
 await workspace.getByText('Panels',{exact:true}).click();await workspace.getByRole('button',{name:'Hide Legend & basis',exact:true}).click();await expect(workspace.locator('[data-panel=right]')).toBeHidden();
 expect(await workspace.locator('[data-panel=concordia]').evaluate(node=>node===(window as unknown as {__roundCPanel:Element}).__roundCPanel)).toBe(true);
 const bounds=await workspace.locator('.workspace').boundingBox();await page.getByRole('tab',{name:'Home',exact:true}).click();await page.getByRole('tab',{name:'Compile',exact:true}).click();await expect(workspace.locator('[data-panel=concordia]')).toBeHidden();expect(await workspace.locator('.workspace').boundingBox()).toEqual(bounds);
 // Compile intentionally unmounts its workspace on tab exit; capture the new instance.
 await workspace.locator('[data-panel=concordia]').evaluate(node=>{(window as unknown as {__roundCPanel:Element}).__roundCPanel=node;});
 await workspace.getByRole('button',{name:'Reset layout',exact:true}).click();for(const id of ['left','right','table','concordia','ranked','density'])await expect(workspace.locator(`[data-panel=${id}]`)).toBeVisible();expect(await workspace.locator('[data-panel=concordia]').evaluate(node=>node===(window as unknown as {__roundCPanel:Element}).__roundCPanel)).toBe(true);expect(await writes(page)).toEqual([]);
});
const upload='00000000-0000-0000-0000-000000000001';
const file={name:'demo.raw',mimeType:'application/octet-stream',buffer:Buffer.from('Invented TIMS evidence')};
test('Home TIMS queue recognizes duplicate bytes and retries a failed upload',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await openReview(page,{waitForSpots:false,store:{lastTab:'home'},apiReplies:{'/v1/labs?limit=200':{status:200,body:[{id:'lab',name:'Demo lab',my_role:'member'}]}}});
 const card=page.getByRole('region',{name:'TIMS uploads',exact:true}),queue=page.getByRole('region',{name:'TIMS upload queue',exact:true});await expect(card.getByRole('button',{name:'Upload TIMS files…',exact:true})).toBeEnabled();expect(await writes(page)).toEqual([]);
 const sha256=await page.evaluate(async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('Invented TIMS evidence'))),n=>n.toString(16).padStart(2,'0')).join(''));
 const blob={blob_id:'demo-blob',sha256,size_bytes:file.buffer.length};
 await page.evaluate(({blob})=>{(window as unknown as {__fake:{apiReplies:Record<string,unknown>}}).__fake.apiReplies['POST /v1/tims/reduction/uploads']={status:200,body:blob};},{blob});
 await card.getByLabel('TIMS files',{exact:true}).setInputFiles(file);await expect(queue.getByTestId('tims-upload-row').nth(0)).toHaveAttribute('data-state','duplicate already stored');expect((await writes(page)).filter(w=>w.method==='PUT')).toHaveLength(0);
 await page.evaluate(({upload,blob})=>{const f=(window as unknown as {__fake:{apiReplies:Record<string,unknown>}}).__fake;f.apiReplies['POST /v1/tims/reduction/uploads']={status:201,body:{id:upload,sha256:blob.sha256,size_bytes:blob.size_bytes,received_bytes:0}};f.apiReplies[`PUT /v1/tims/reduction/uploads/${upload}/bytes`]={status:503,body:{detail:'Invented upload outage'}};f.apiReplies[`/v1/tims/reduction/uploads/${upload}`]={status:200,body:{id:upload,sha256:blob.sha256,size_bytes:blob.size_bytes,received_bytes:4}};},{upload,blob});
 await card.getByLabel('TIMS files',{exact:true}).setInputFiles(file);await expect(queue).toContainText('Invented upload outage');await page.evaluate(({upload,blob})=>{(window as unknown as {__fake:{apiReplies:Record<string,unknown>}}).__fake.apiReplies[`PUT /v1/tims/reduction/uploads/${upload}/bytes`]={status:201,body:blob};},{upload,blob});await queue.getByRole('button',{name:'Retry demo.raw',exact:true}).click();await expect(queue.getByTestId('tims-upload-row').nth(1)).toHaveAttribute('data-state','stored');await expect(queue.getByRole('button',{name:'Retry demo.raw',exact:true})).toHaveCount(0);
 const puts=(await writes(page)).filter(w=>w.method==='PUT');expect(puts).toHaveLength(2);expect((puts[1].body as {range:string}).range).toBe(`bytes 4-${blob.size_bytes-1}/${blob.size_bytes}`);
 const cardFrame=await card.boundingBox();
 for(const [view,id] of [['Records; Samples and Projects','home-records'],['Overview','home-columns']]) {
  await page.getByRole('radio',{name:view,exact:true}).click();
  const bounds=(await page.getByTestId(id).boundingBox())!;
  expect(bounds.y+bounds.height).toBeLessThanOrEqual(page.viewportSize()!.height+2);
  expect(await card.boundingBox()).toEqual(cardFrame);
 }
 await queue.getByRole('button',{name:'Hide queue',exact:true}).click();await expect(queue).toHaveCount(0);
 await card.getByRole('button',{name:'Show queue',exact:true}).click();await expect(queue.getByTestId('tims-upload-row')).toHaveCount(2);

 await queue.getByRole('button',{name:'Open TIMS Reduction',exact:true}).click();await page.getByRole('radio',{name:'Grid + details',exact:true}).click();await page.getByRole('radio',{name:'LA-ICP-MS reduction',exact:true}).click();await page.getByRole('tab',{name:'Home',exact:true}).click();await queue.getByRole('button',{name:'Open TIMS Reduction',exact:true}).click();await expect(page.getByRole('radio',{name:'TIMS reduction',exact:true})).toHaveAttribute('aria-checked','true');
});

test('web Home drops original TIMS bytes and resumes after a server failure',async({page})=>{
 const body='Invented web TIMS evidence';let digest='',failed=true,creates=0;const transferred:Buffer[]=[];const mutations:string[]=[];
 await page.route('**/modules/manifest.json',r=>r.fulfill({json:{modules:[]}}));
 await page.route('**/v1/**',async route=>{
  const req=route.request(),url=new URL(req.url());const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, Content-Range, If-None-Match','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS','Access-Control-Expose-Headers':'ETag, X-Next-Cursor'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(req.method()!=='GET')mutations.push(`${req.method()} ${url.pathname}`);
  if(url.pathname==='/v1/accounts/me')return route.fulfill({headers,json:{id:'web-demo',username:'web-demo'}});
  if(url.pathname==='/v1/labs')return route.fulfill({headers,json:[{id:'lab',name:'Demo web lab',my_role:'member'}]});
  if(url.pathname==='/v1/tims/reduction/uploads'&&req.method()==='POST'){creates++;digest=req.postDataJSON().sha256;return route.fulfill({status:201,headers,json:{id:upload,sha256:digest,size_bytes:body.length,received_bytes:0}});}
  if(url.pathname===`/v1/tims/reduction/uploads/${upload}`)return route.fulfill({headers,json:{id:upload,sha256:digest,size_bytes:body.length,received_bytes:4}});
  if(url.pathname===`/v1/tims/reduction/uploads/${upload}/bytes`){transferred.push(req.postDataBuffer()!);if(failed){failed=false;return route.fulfill({status:503,headers,json:{detail:'Invented web outage'}});}expect(req.headers()['content-range']).toBe(`bytes 4-${body.length-1}/${body.length}`);return route.fulfill({status:201,headers,json:{blob_id:'web-blob',sha256:digest,size_bytes:body.length}});}
  return route.fulfill({headers,json:[]});
 });
 await page.addInitScript(()=>{localStorage.setItem('upbstudio.settings',JSON.stringify({mode:'server',lastTab:'home'}));sessionStorage.setItem('upbstudio.token:http://localhost:8000','invented-web-token');});await page.goto('./?server=http://localhost:8000');
 const card=page.getByRole('region',{name:'TIMS uploads',exact:true}),queue=page.getByRole('region',{name:'TIMS upload queue',exact:true});await expect(card.getByRole('button',{name:'Upload TIMS files…',exact:true})).toBeEnabled();expect(mutations).toEqual([]);
 const data=await page.evaluateHandle(text=>{const dt=new DataTransfer();dt.items.add(new File([text],'web-demo.raw',{type:'application/octet-stream'}));return dt;},body);
 await card.dispatchEvent('drop',{dataTransfer:data});await expect(queue).toContainText('Invented web outage');await queue.getByRole('button',{name:'Retry web-demo.raw',exact:true}).click();await expect(queue.getByTestId('tims-upload-row')).toHaveAttribute('data-state','stored');expect(creates).toBe(1);expect(transferred.map(b=>b.toString())).toEqual([body,body.slice(4)]);
});
