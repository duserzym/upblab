import {test,expect,type Page,type Locator} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {openReview,inside} from './review-helpers';
import {openWorkbench,readyPlots,writes} from './workbench-helpers';
import {roundFixtures,roundFractions} from './fixtures/tims-round';
import {viewerKey} from '../src/lib/workspace-layout';
const shots=process.env.TIMS_ROUND_SHOTS_DIR??'/Users/yimingzhang/Library/Application Support/Claude/side-session-notes/local_e9d5c060-5909-4bc2-9bff-301fc62d82e5/tims-view-round-2026-12-03/after';
const key=(view:string)=>viewerKey('http://localhost:8000','invented-account',view);
async function shot(page:Page,project:string,width:number,name:string){await mkdir(shots,{recursive:true});await page.screenshot({path:join(shots,`${project}-${width}-round2-${name}.png`)});}
async function tims(page:Page,store:Record<string,unknown>={}){
  await openReview(page,{fixtures:roundFixtures,store,persistStore:true});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(roundFractions.length);
  await readyPlots(page);
}
const panel=(page:Page,id:string)=>page.locator(`.tims-review [data-panel=${id}]`);
async function position(node:Locator){const b=await node.boundingBox();expect(b).toBeTruthy();return b!;}
async function lowerRight(page:Page){
  const table=await position(panel(page,'table')),details=await position(panel(page,'right')),ranked=await position(panel(page,'ranked'));
  expect(table.x).toBeGreaterThan(details.x);expect(table.y).toBeGreaterThan(ranked.y);
  for(const id of ['left','concordia','ranked','right','table']){await expect(panel(page,id)).toBeVisible();await inside(panel(page,id),page.locator('.workspace:visible'));}
}
async function moveByPointer(page:Page,header:Locator,target:Locator){
  const a=await position(header),b=await position(target);
  await page.mouse.move(a.x+Math.min(a.width/2,70),a.y+a.height/2);await page.mouse.down();
  await page.mouse.move(b.x+b.width-18,b.y+b.height/2,{steps:12});
  await expect(page.locator('.drop-edge')).toBeVisible();await expect(page.locator('.drop-target')).not.toHaveCount(0);
  await page.mouse.up();
}
async function assertCaption(page:Page,root:Locator,collapsed:boolean){
  const caption=root.getByTestId('decay-basis');
  await expect(caption).toHaveAttribute('data-collapsed',String(collapsed));
  if(collapsed){
    const trigger=caption.getByRole('button',{name:'Decay constants and band method',exact:true});
    await trigger.hover();await expect(caption.getByTestId('decay-caption-popover')).toBeVisible();
    await page.mouse.move(1,1);await expect(caption.getByTestId('decay-caption-popover')).not.toBeVisible();
    await trigger.focus();await page.keyboard.press('Enter');await expect(trigger).toHaveAttribute('aria-expanded','true');
    const popup=caption.getByTestId('decay-caption-popover');await expect(popup).toBeVisible();
    await expect(popup).toContainText('137.818 (held fixed)');await expect(popup).toContainText('first-order propagation at fixed x');
    expect(await popup.locator('p').count()).toBe(4);expect(await popup.locator('sup').count()).toBe(6);expect(await popup.locator('sub').count()).toBe(2);
    expect(await popup.evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1)).toBe(true);
    const r=await position(popup);const v=page.viewportSize()!;expect(r.x).toBeGreaterThanOrEqual(0);expect(r.y).toBeGreaterThanOrEqual(0);expect(r.x+r.width).toBeLessThanOrEqual(v.width);expect(r.y+r.height).toBeLessThanOrEqual(v.height);
  }else{
    const lines=caption.getByTestId('decay-caption-lines');await expect(lines).toBeVisible();
    expect(await lines.locator('p').count()).toBe(4);expect(await lines.evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await inside(lines,root);
  }
}
for(const [width,height] of [[1440,900],[1280,800]]){
  test(`TIMS panel drag, keyboard move, resize, defaults and reset ${width}`,async({page},info)=>{
    await page.setViewportSize({width,height});await tims(page);await lowerRight(page);await shot(page,info.project.name,width,'default-tims');
    const initial=await position(panel(page,'table'));
    await moveByPointer(page,panel(page,'table').locator('header h2'),panel(page,'concordia'));
    const moved=await position(panel(page,'table'));expect(Math.abs(moved.y-initial.y)+Math.abs(moved.x-initial.x)).toBeGreaterThan(20);
    await shot(page,info.project.name,width,'rearranged-tims');
    await panel(page,'table').getByRole('button',{name:'Move Individual results',exact:true}).focus();await page.keyboard.press('Enter');
    await page.getByRole('button',{name:'Dock bottom of Ranked dates (± 2σ)',exact:true}).click();
    expect((await position(panel(page,'table'))).y).toBeGreaterThan((await position(panel(page,'ranked'))).y);
    await page.getByRole('button',{name:'Reset layout',exact:true}).click();await lowerRight(page);
    const separators=page.locator('.workspace:visible [role=separator]');await expect(separators).toHaveCount(4);
    for(const splitter of await separators.all()){
      const before=Number(await splitter.getAttribute('aria-valuenow'));
      const horizontal=await splitter.getAttribute('aria-orientation')==='horizontal';
      await splitter.focus();await splitter.press(horizontal?'ArrowUp':'ArrowLeft');
      await expect.poll(async()=>Number(await splitter.getAttribute('aria-valuenow'))).not.toBe(before);
    }
    const last=separators.first(),box=await position(last);await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+25,box.y+box.height/2,{steps:5});await page.mouse.up();
    for(const id of ['left','concordia','ranked','right','table'])await inside(panel(page,id),page.locator('.workspace:visible'));
    await page.getByRole('button',{name:'Reset layout',exact:true}).click();await lowerRight(page);expect(await writes(page)).toEqual([]);
  });
  test(`settings persist through reload with version migration ${width}`,async({page})=>{
    await page.setViewportSize({width,height});
    await tims(page,{viewerWorkspaces:{[key('review-tims-usage')]:JSON.stringify({version:0,rankedAxis:'207Pb/235U date',sort:'oldest',ratios:true}),[key('review-tims')]:JSON.stringify({version:99,tree:{axis:'x',ratio:.2,first:'left',second:'ranked'},stacked:false})}});
    await expect(page.getByLabel('Ranked date axis')).toHaveValue('207Pb/235U date');await expect(page.getByLabel('Ranked sort order')).toHaveValue('oldest');
    await expect(page.getByRole('button',{name:'Ratios',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Reset layout',exact:true}).click();
    await panel(page,'table').getByRole('button',{name:'Move Individual results',exact:true}).click();await page.getByRole('button',{name:'Dock right of Concordia',exact:true}).click();
    await page.getByLabel('Ranked date axis').selectOption('207Pb/206Pb date');
    const before=await position(panel(page,'table'));
    await expect.poll(async()=>{
      const raw=await page.evaluate(k=>(window as unknown as {__fake:{store:{viewerWorkspaces?:Record<string,string>}}}).__fake.store.viewerWorkspaces?.[k],key('review-tims-usage'));
      return JSON.parse(raw??'{}').rankedAxis;
    }).toBe('207Pb/206Pb date');
    await page.reload();await page.getByRole('radio',{name:'TIMS',exact:true}).click();
    await expect(page.getByLabel('Ranked date axis')).toHaveValue('207Pb/206Pb date');await expect(page.getByLabel('Ranked sort order')).toHaveValue('oldest');
    expect(Math.abs((await position(panel(page,'table'))).x-before.x)).toBeLessThan(2);
    await page.getByRole('radio',{name:'By sample',exact:true}).click();await expect(page.getByRole('list',{name:'Sample TIMS fractions',exact:true})).toBeVisible();
    await page.reload();await page.getByRole('radio',{name:'TIMS',exact:true}).click();await expect(page.getByRole('radio',{name:'By sample',exact:true})).toHaveAttribute('aria-checked','true');
  });
  test(`large saved layouts reflow on a smaller window ${width}`,async({page})=>{
    await page.setViewportSize({width:1920,height:1200});await tims(page);
    for(const [source,target] of [['table','Concordia'],['concordia','Ranked dates (± 2σ)'],['table','Concordia']]){
      await panel(page,source).getByRole('button',{name:/^Move /}).click();
      await page.getByRole('button',{name:`Dock bottom of ${target}`,exact:true}).click();
    }
    const saved=()=>page.evaluate(k=>(window as unknown as {__fake:{store:{viewerWorkspaces:Record<string,string>}}}).__fake.store.viewerWorkspaces[k],key('review-tims'));
    // Wait for the third move's save, not just the first one.
    await expect.poll(saved).toContain('"first":"concordia","second":"table"');const before=await saved();
    await page.setViewportSize({width,height});
    // setViewportSize resolves before ResizeObserver/Svelte apply the new
    // dimensions. Require the actual fallback, then its full lower-right layout.
    await expect(page.getByRole('button',{name:'Panels arranged to fit this window',exact:true})).toBeVisible();
    await lowerRight(page);
    expect(await saved()).toBe(before);
  });
  for(const view of ['tims','review','compile'])test(`full and small decay caption ${view} ${width}`,async({page},info)=>{
    await page.setViewportSize({width,height});
    let root:Locator;
    if(view==='tims'){await tims(page);root=panel(page,'concordia');}
    else if(view==='review'){await openReview(page);root=page.locator('[data-review-panel=plots]');}
    else {await openWorkbench(page,{compile:true});root=page.locator('[data-panel=concordia]');}
    await root.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)',exact:true}).check();
    const maximize=root.getByRole('button',{name:view==='review'?'Maximise Age & plots':'Maximize Concordia',exact:true});await maximize.click();
    await assertCaption(page,root,false);await shot(page,info.project.name,width,`${view}-caption-normal`);
    await root.getByRole('button',{name:view==='review'?'Restore Age & plots':'Restore Concordia',exact:true}).click();
    // Exercise a genuinely small resized panel through its real splitter.
    if(view==='review'){
      const divider=page.locator('.dock:visible [role=separator][aria-orientation=vertical]').first();await divider.focus();for(let i=0;i<20;i++)await divider.press('Shift+ArrowRight');
    }else{
      const divider=page.locator('.workspace:visible [role=separator][aria-orientation=horizontal]').first();await divider.focus();for(let i=0;i<8;i++)await divider.press('ArrowUp');
    }
    await assertCaption(page,root,true);await shot(page,info.project.name,width,`${view}-caption-collapsed`);
    await page.keyboard.press('Escape');await expect(root.getByTestId('decay-caption-popover')).not.toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await writes(page)).toEqual([]);
  });
}
