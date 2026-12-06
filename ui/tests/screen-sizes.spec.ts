import { test, expect, type Page } from '@playwright/test';
import { installFakeTauri } from './fake-tauri';
import { reviewFixtures, session } from './fixtures/review';
import { workbenchFixtures } from './fixtures/review5b';
import { fixtures, batch } from './fixtures/tims';
import { blankFixtures } from './fixtures/tims-blanks';

const sizes = [[2560,1440],[1920,1080],[1512,982],[1440,900],[1352,878],[1352,794],[1147,745],[1280,800],[1024,700],[900,640]] as const;
const account = 'Demo analyst with a deliberately long account name';

async function start(page: Page, signedIn = true) {
  await page.route('**/modules/manifest.json', route => route.fulfill({json:{modules:[]}}));
  await page.addInitScript(installFakeTauri, {
    store:{mode:'server',serverUrl:'http://localhost:8000',lastTab:'review',reviewSplit:true,reviewScope:JSON.stringify({kind:'session',id:session.id,run:'preferred'})},
    signedIn, accountName:account, canViewAs:true, peopleAllowed:true,
    fixtures:{...reviewFixtures,...fixtures,...workbenchFixtures,...blankFixtures},
    apiReplies:{'/v1/tims/reduction/runs?limit=200&q=':{status:404,body:{detail:'Invented older run catalog.'}}},
  });
  await page.goto('./');
  await expect(page.getByRole('button',{name:'Settings',exact:true})).toBeVisible();
  if (signedIn) await expect(page.locator('[data-spot-key]').first()).toBeAttached();
}

async function view(page: Page, name: string) {
  const tab = page.getByRole('tab',{name,exact:true});
  // Wait for the resize frame before choosing an inline or overflow target.
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  if (await tab.isVisible()) await tab.click();
  else {
    await page.getByRole('button',{name:'More views',exact:true}).click();
    await page.locator('#shell-navigation').getByRole('button',{name,exact:true}).click();
  }
}

async function chrome(page: Page, context: string) {
  // Poll only for ResizeObserver/rAF to settle, never use a fixed sleep.
  await expect.poll(()=>page.locator('.bar').evaluate(bar=>{
    const failures:string[]=[];
    for (const control of bar.querySelectorAll<HTMLElement>('button,select,summary')) {
      const r=control.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(control).visibility==='hidden') continue;
      const name=control.getAttribute('aria-label') || control.textContent?.trim();
      if(r.left<0 || r.top<0 || r.right>innerWidth || r.bottom>innerHeight) failures.push(`${name}: outside viewport`);
      const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      if (!hit || !(hit===control || control.contains(hit))) failures.push(`${name}: centre blocked`);
    }
    if(document.scrollingElement!.scrollWidth>innerWidth) failures.push('horizontal page scroll');
    return failures;
  }),{message:context}).toEqual([]);
  await expect(page.getByTestId('check-updates')).toBeVisible();
  await expect(page.locator('.bar .account')).toBeVisible();
  const settings=page.getByRole('button',{name:'Settings',exact:true});
  await settings.click();
  await expect(page.getByRole('heading',{name:'Settings',exact:true})).toBeVisible();
  await expect(settings).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.scrollingElement!.scrollWidth<=innerWidth)).toBe(true);
  await settings.click();
}

async function headers(page: Page, context: string) {
  await expect.poll(()=>page.locator('[data-design-header]').evaluateAll(nodes=>nodes.flatMap(header=>{
    if(!header.getBoundingClientRect().width) return [];
    const failures:string[]=[];
    if(header.scrollWidth>header.clientWidth) failures.push(`${header.getAttribute('data-design-header')}: overflow`);
    for(const control of header.querySelectorAll<HTMLElement>('button,input,select,summary')) {
      const r=control.getBoundingClientRect();
      if(!r.width || !r.height || getComputedStyle(control).visibility==='hidden') continue;
      if(r.left<0 || r.right>innerWidth) failures.push(`${control.getAttribute('aria-label')||control.textContent}: outside viewport`);
    }
    return failures;
  })),{message:context}).toEqual([]);
}

for (const [width,height] of sizes) test(`all views keep chrome reachable at ${width} × ${height}`,async({page})=>{
  await page.setViewportSize({width,height});
  await start(page);
  // A single page for each size; retain loaded view state while switching.
  for (const name of ['Home','Review','Compile','Reduce','TIMS','Sessions','People & access']) {
    await view(page,name);
    await chrome(page,name);
    await headers(page,name);
    if(name==='Review') {
      // LA's SEM panel hosts Images; it is not a separate shell tab.
      await expect(page.locator('[data-review-panel="images"]')).toBeAttached();
      await page.getByRole('radiogroup',{name:'Review method',exact:true}).getByRole('radio',{name:'TIMS',exact:true}).click();
      await expect(page.getByLabel('TIMS run',{exact:true})).toBeEnabled();
      await chrome(page,'TIMS Review');
      await headers(page,'TIMS Review');
    }
    if(name==='TIMS') {
      await page.getByRole('radiogroup',{name:'Batch list view',exact:true}).getByRole('radio',{name:'Rows',exact:true}).click();
      const list=page.getByRole('region',{name:'Batch list',exact:true});
      await list.getByRole('button',{name:'Krogh; 2026-11-06',exact:true}).click();
      await expect(page.getByRole('heading',{name:'Krogh (K)',exact:true})).toBeVisible();
      await expect(page.getByTestId('tims-capsule')).toHaveCount(batch.capsule_set.positions);
      await chrome(page,'TIMS batch');
      await headers(page,'TIMS batch');
    }
  }
  await page.getByRole('button',{name:account,exact:true}).click();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.locator('.bar').getByRole('button',{name:'Sign in',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Sign in to UPbDB',exact:true});
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(node=>{
    const r=node.getBoundingClientRect();
    return r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight && node.scrollWidth<=node.clientWidth;
  })).toBe(true);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await chrome(page,'Signed out');
});

test('measured collapse, overflow and expansion keep every view reachable below 900 px',async({page})=>{
  await start(page);
  for(const width of [890,720,600,480,320,1512]) {
    await page.setViewportSize({width,height:640});
    await view(page,'Home');
    await chrome(page,`${width}px`);
    await view(page,'Review');
    await chrome(page,`Review at ${width}px`);
  }
  await expect(page.getByRole('tab',{name:'Home',exact:true})).toBeVisible();
});

test('Individual results keeps words whole and scrolls inside its saved narrow panel at 1352 × 794',async({page})=>{
 await page.setViewportSize({width:1352,height:794});await start(page);
 await page.getByRole('radiogroup',{name:'Review method',exact:true}).getByRole('radio',{name:'TIMS',exact:true}).click();
 const table=page.getByRole('table',{name:'Individual results'});
 await expect(table).toBeVisible();
 const headers=await table.locator('th').evaluateAll(nodes=>nodes.map(node=>{const style=getComputedStyle(node);return {whiteSpace:style.whiteSpace,wordBreak:style.wordBreak,overflowWrap:style.overflowWrap,width:node.getBoundingClientRect().width,text:node.textContent};}));
 expect(headers.length).toBe(8);
 for(const header of headers){expect(header.whiteSpace).toBe('nowrap');expect(header.wordBreak).toBe('normal');expect(header.overflowWrap).toBe('normal');expect(header.width).toBeGreaterThan(48);}
 expect(headers[0].width).toBeGreaterThan(160);
 const scroller=table.locator('..');
 await expect.poll(()=>scroller.evaluate(node=>node.scrollWidth>node.clientWidth)).toBe(true);
 const first=table.locator('tbody td').first(),before=await first.boundingBox();
 await scroller.evaluate(node=>node.scrollLeft=150);
 expect((await first.boundingBox())!.x).toBeCloseTo(before!.x,0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('compact chrome keeps tab names, a recognizable account and exactly one oversight control',async({page})=>{
 await start(page);
 for(const width of [1280,1147,1024]){
  await page.setViewportSize({width,height:800});
  // Let the resize observer and its measurement frame run before inspecting
  // either the tab labels or the oversight presentation.
  await page.evaluate(async()=>{
   await document.fonts.ready;
   await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  });
  const bar=page.locator('header.bar');
  await expect.poll(()=>bar.locator('.tab-label').evaluateAll(nodes=>nodes.filter(n=>n.getBoundingClientRect().width>0).length)).toBe(7);
  await expect(bar.locator('.account-avatar')).not.toBeEmpty();
  if(width>=1280)await expect(bar.getByTestId('check-updates')).toBeVisible();
  // Read count and state atomically so a valid presentation change cannot strand a locator
  // for the previous control between isVisible() and a text assertion.
  await expect.poll(()=>bar.evaluate(el=>{
   const controls=[...el.querySelectorAll<HTMLElement>('select[aria-label="View as"],button[aria-label="More: View as…"]')].filter(node=>{
    const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(node).visibility!=='hidden';
   });
   return {count:controls.length,states:controls.map(node=>node instanceof HTMLSelectElement
    ? {text:node.selectedOptions[0]?.textContent,value:node.value}
    : {text:node.title,value:el.querySelector<HTMLSelectElement>('#shell-scope select')?.value})};
  })).toEqual({count:1,states:[{text:'View as: Self',value:''}]});
 }
});
test('a signed out narrow header does not render oversight overflow',async({page})=>{
 await page.setViewportSize({width:480,height:640});await start(page,false);
 await expect(page.locator('.scope-more')).toHaveCount(0);await expect(page.locator('.scope-in-navigation')).toHaveCount(0);
});

for(const width of [1512,1024])test(`TIMS navigation names stay on one line at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:800});await start(page);await view(page,'TIMS');
 const nav=page.getByRole('navigation',{name:'TIMS sections',exact:true});
 for(const name of ['Review by sample','Import pick notes']){
  const button=nav.getByRole('button',{name,exact:true});await expect(button).toBeVisible();
  expect(await button.evaluate(node=>{const range=document.createRange();range.selectNodeContents(node);return range.getClientRects().length;})).toBe(1);
 }
});
