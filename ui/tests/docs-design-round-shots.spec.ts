/** Copy this file alone into v0.1.22 for before shots. Only existing helpers
 * and invented fixtures are imported. SHOTS_DIR enables the opt-in capture. */
import {test, expect, type Page, type Locator} from '@playwright/test';
import {mkdir, readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve, join, extname, sep} from 'node:path';
import {homedir} from 'node:os';
import {installFakeTauri} from './fake-tauri';
import {reviewFixtures, session} from './fixtures/review';
import {layoutFixtures} from './fixtures/home-layout';
import {fixtures as timsFixtures, batch} from './fixtures/tims';
import {workbenchFixtures} from './fixtures/review5b';
import {blankFixtures} from './fixtures/tims-blanks';
import {usageFixtures,usageToday} from './fixtures/tims-usage';
import {reductionFixtures} from './fixtures/tims-reduction';
import {demoApi} from './fixtures/demo-upbdb';
import {routeTimsAtlas} from './tims-atlas-helpers';

const output=process.env.SHOTS_DIR;
const upbdb=process.env.UPBDB_DIST??resolve(homedir(),'Github/upbdb/ui/dist');
const sizes=[[1512,945],[2560,1440]] as const;
const states=[
 ['home','overview'],['home','records'],['sessions','timeline'],
 ['review','la-concordia'],['review','la-geochemistry'],['review','la-depth'],['review','la-details'],
 ['review','tims-capsule'],['review','tims-spike'],['review','tims-blanks'],
 ['compile','datasets'],
 ['reduce','lanes-cards'],['reduce','lanes-compact'],['reduce','grid-cards'],['reduce','grid-compact'],
 ['tims','batches'],['tims','calendar'],['tims','lanes'],['tims','batch-editor'],['tims','capsule-bench'],
 ['tims','steps'],['tims','matrix'],['tims','reduction'],['tims','capsule-sets'],['tims','blank-history'],
 ['settings','appearance'],['account','profile'],
] as const;
const captures=states.flatMap(([tab,state])=>sizes.map(([width,height])=>({tab,state,width,height,dark:false})));
for(const [tab,state] of [['home','overview'],['review','la-concordia'],['review','tims-blanks'],['compile','datasets']] as const)
 captures.push({tab,state,width:1512,height:945,dark:true});

test.skip(!output,'Set SHOTS_DIR to capture invented design-round states.');
test.skip(({browserName})=>browserName!=='chromium','One deterministic screenshot set; fit tests cover both engines.');
test.beforeAll(async()=>{if(output)await mkdir(output,{recursive:true});});

async function required(control:Locator,description:string){
 const present=await control.waitFor({state:'visible',timeout:3000}).then(()=>true,()=>false);
 test.skip(!present,`${description} is unavailable in this version/fixture.`);
 await control.click();
}
async function boot(page:Page,tab:string,dark:boolean){
 await page.clock.setFixedTime(new Date(`${usageToday}T12:00:00Z`));
 const fixtures={...demoApi,...layoutFixtures,...reviewFixtures,...timsFixtures,...workbenchFixtures,...blankFixtures,...usageFixtures,...reductionFixtures,
  '/v1/sessions?limit=200&with_context=true':[{...session,preferred_run:{id:'invented-preferred',status:'completed',completed_at:'2026-11-30T12:00:00Z'}}],
  '/v1/tims/reduction/runs?limit=200&q=&with_context=true':[{id:'["2026-11-30","Invented TIMS"]',analysis_date:'2026-11-30',instrument:'Invented TIMS',acquisition_count:2,fraction_count:2,samples:{count:1,items:[{id:'sample-a',name:'Synthetic-A'}]},batches:{count:1,items:[{id:batch.id,label:'Invented batch'}]},capsule_sets:{count:1,items:[{id:batch.capsule_set_id,label:batch.capsule_set.name}]},current_revision_count:1,draft_revision_count:0,stale_revision_count:0,last_changed:'2026-11-30T12:00:00Z'}],
 };
 // Sessions is the actual hosted UPbDB UI with its API routed to invented data.
 await page.route('http://localhost:8000/**',async route=>{
  const url=new URL(route.request().url());
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(url.pathname.startsWith('/app/')){
   const path=resolve(upbdb,decodeURIComponent(url.pathname.slice(5))||'index.html');
   if(path.startsWith(resolve(upbdb)+sep)&&existsSync(path)){
    const types:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};
    return route.fulfill({body:await readFile(path),contentType:types[extname(path)]??'application/octet-stream',headers});
   }
  }
  const body=fixtures[url.pathname+url.search]??fixtures[url.pathname];
  return route.fulfill({status:body===undefined?404:200,json:body??{detail:'Not in invented design fixture'},headers});
 });
 await routeTimsAtlas(page);
 await page.route('**/modules/manifest.json',route=>route.fulfill({json:{modules:[]}}));
 await page.addInitScript(installFakeTauri,{signedIn:true,renderModules:tab==='sessions',
  store:{mode:'server',serverUrl:'http://localhost:8000',lastTab:tab,theme:dark?'dark':'light',themeChosen:true,
   reviewScope:JSON.stringify({kind:'session',id:session.id,run:'preferred'})},fixtures,
  apiReplies:{'/v1/tims/reduction/runs?limit=200&q=':{status:404,body:{detail:'Synthetic older run catalog.'}}}});
 await page.goto('./');
 await page.waitForFunction(()=>(window as unknown as {__fake:{listeners:Map<string,unknown>}}).__fake.listeners.has('lab-bridge://notify'));
 if(tab==='settings')await page.getByRole('button',{name:'Settings',exact:true}).click();
 if(tab==='account')await page.getByRole('button',{name:'Demo analyst',exact:true}).click();
 await expect(page.locator('.view:visible').first()).toBeVisible();
}

for(const shot of captures)test(`${shot.tab} ${shot.state} ${shot.width}x${shot.height}${shot.dark?' dark':''}`,async({page},info)=>{
 test.setTimeout(45000);
 if(shot.tab==='sessions')test.skip(!existsSync(join(upbdb,'index.html')),'UPBDB_DIST is needed for the real hosted Sessions screen.');
 await page.setViewportSize({width:shot.width,height:shot.height});
 await boot(page,shot.tab,shot.dark);
 if(shot.tab==='home'){
  await expect(page.getByTestId('session-card').first()).toBeVisible();
  if(shot.state==='records')await required(page.getByRole('radio',{name:/^Records(?: ·|;) Samples and Projects$/}),'Records');
 }
 if(shot.tab==='review'){
  await expect(page.locator('[data-spot-key]').first()).toBeAttached();
  if(shot.state.startsWith('tims')){
   await required(page.getByRole('radio',{name:'TIMS',exact:true}),'TIMS Review');
   await expect(page.getByRole('table',{name:'Individual results'})).toBeVisible();
   const expand=page.getByRole('button',{name:'Expand Fraction details',exact:true});if(await expand.isVisible())await expand.click();
   const tab=shot.state==='tims-blanks'?'Blanks':shot.state==='tims-spike'?'Spike':'Capsule';
   await required(page.getByRole('tab',{name:tab,exact:true}),`Fraction ${tab}`);
  }else{
   if(shot.state==='la-geochemistry')await required(page.getByRole('radio',{name:'Geochemistry',exact:true}),'Geochemistry');
   if(shot.state==='la-depth')await required(page.getByRole('radio',{name:'Depth profile',exact:true}),'Depth profile');
   if(shot.state==='la-details'){
    await required(page.locator('[data-spot-key="acq-2"]'),'Spot details');
    const maximize=page.getByRole('button',{name:'Maximise Spot metadata',exact:true});if(await maximize.isVisible())await maximize.click();
   }
  }
 }
 if(shot.tab==='compile'){
  const expand=page.getByRole('button',{name:'Expand Datasets & filters',exact:true});if(await expand.isVisible())await expand.click();
  await required(page.getByRole('button',{name:/^Add (another )?sample$/,exact:true}),'Compile sample');
  await expect(page.getByRole('checkbox',{name:/^Include /}).first()).toBeVisible();
  for(const control of await page.getByRole('checkbox',{name:/^Include /}).all())await control.check();
 }
 if(shot.tab==='reduce'){
  await expect(page.getByTestId('reduction-card').first()).toBeVisible();
  await required(page.getByRole('radio',{name:shot.state.startsWith('grid')?'Grid + details':'Lanes',exact:true}),'Reduce view');
  await required(page.getByRole('radio',{name:shot.state.endsWith('compact')?'Compact':'Cards',exact:true}),'Reduce density');
 }
 if(shot.tab==='tims'){
  const nav=page.getByRole('navigation',{name:'TIMS sections'});
  await expect(page.getByRole('region',{name:'Batch list',exact:true})).toBeVisible();
  if(shot.state==='capsule-sets'||shot.state==='blank-history'){
   await required(nav.getByRole('button',{name:'Capsule sets',exact:true}),'Capsule sets');
   if(shot.state==='blank-history'){
    await expect(page.getByTestId('blank-history')).toBeVisible();
    await page.getByTestId('blank-history').scrollIntoViewIfNeeded();
   }
   const calendar=page.getByRole('group',{name:/usage heatmap/}).first();
   await expect(calendar).toBeVisible();
   await expect(calendar.locator('[data-day="2026-11-24"]')).toHaveAttribute('data-level','4');
   await expect(page.getByRole('region',{name:'Capsule usage',exact:true})).not.toContainText('Error:');
  }else if(shot.state==='calendar'||shot.state==='lanes'){
   await required(page.getByRole('radiogroup',{name:'Batch list view'}).getByRole('radio',{name:shot.state==='calendar'?'Calendar':'Lanes',exact:true}),'Batch list view');
  }else if(shot.state!=='batches'){
   await required(page.getByRole('region',{name:'Batch list',exact:true}).getByRole('button',{name:/^Krogh(?: ·|;) 2026-11-06$/}),'Invented batch');
   await expect(page.getByRole('region',{name:'Chemistry batch',exact:true})).toBeVisible();
   if(shot.state==='batch-editor')await required(page.getByRole('button',{name:'Edit batch',exact:true}),'Batch editor');
   if(shot.state==='steps'||shot.state==='matrix'||shot.state==='reduction')await required(page.getByRole('radiogroup',{name:'Batch views'}).getByRole('radio',{name:shot.state==='steps'?'Batch steps':shot.state==='matrix'?'Step × capsule matrix':'Reduction',exact:true}),'Batch workspace view');
   if(shot.state==='capsule-bench')await required(page.getByTestId('tims-capsule').first(),'Capsule bench');
  }
 }
 await page.waitForLoadState('networkidle');
 if(shot.tab==='sessions')await expect(page.locator('iframe:visible').first()).toBeVisible();
 await expect.poll(()=>page.locator('.view:not(.hidden) [data-testid=review-plot]').evaluateAll(nodes=>nodes.filter(node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0;}).every(node=>{const outer=node.getBoundingClientRect(),inner=node.querySelector('.uplot')?.getBoundingClientRect();return !!inner&&Math.abs(outer.width-inner.width)<=1&&Math.abs(outer.height-inner.height)<=1;})),{message:'Visible charts settle before capture'}).toBe(true);
 await page.evaluate(async()=>{
  await document.fonts.ready;
  await Promise.all([...document.images].filter(image=>image.complete).map(image=>image.decode().catch(()=>{})));
  await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
 });
 await page.screenshot({path:join(output!,`${shot.tab}-${shot.state}-${shot.width}x${shot.height}${shot.dark?'-dark':''}.png`),animations:'disabled'});
 await info.attach('fixture',{body:`Invented fixtures only. ${batch.capsule_set.name}.`,contentType:'text/plain'});
});
