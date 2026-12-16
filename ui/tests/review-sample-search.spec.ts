import { test, expect, type Page } from '@playwright/test';
import { openReview } from './review-helpers';
import { session, table } from './fixtures/review';
import { olderSession, overviewRows, overviewSamples, searchFixtures, searchHit, standardSearchHit } from './fixtures/review-sample-search';

const search = (page:Page) => page.getByTestId('sample-search-input');
async function focusSearch(page:Page) {
  if (await search(page).isVisible()) await search(page).focus();
  else await page.getByRole('button',{name:'Find sample',exact:true}).click();
}
async function plotBoxes(page:Page) {
  return page.locator('[data-review-panel]').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBoundingClientRect();return {panel:n.getAttribute('data-review-panel'),x:b.x,y:b.y,width:b.width,height:b.height};}));
}
for (const q of ['cEd','archive-alias']) test(`partial case-insensitive name or alias (${q}) opens an older session with sample selected`,async({page})=>{
  await openReview(page,{fixtures:searchFixtures});
  const before=await plotBoxes(page);
  await focusSearch(page);await search(page).fill(q);
  const hit=page.getByTestId('sample-search-hit');await expect(hit).toHaveCount(1);
  // Svelte may trim whitespace at an {#if} boundary; the contract requires
  // separate material/minerals, without prescribing spaces around the dot.
  await expect(hit).toHaveAttribute('data-sample-id','search-cedar');await expect(hit).toContainText(/rock\s*·\s*zircon, apatite/);
  await search(page).press('Enter');
  await expect(page.getByRole('button',{name:'Choose review scope',exact:true})).toContainText(olderSession.session_key);
  await expect(page.getByRole('button',{name:'Sample Invented Cedar',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByTestId('sample-search-results')).toHaveCount(0);
  // Scope and chip selection finish before the dock's ResizeObserver layout.
  await expect.poll(()=>plotBoxes(page),{message:'Review panels restore their layout after opening the sample'}).toEqual(before);
});

for (const q of ['Inv','cEd','ar','e']) test(`highlight keeps the sample name contiguous (${q})`,async({page})=>{
  await openReview(page,{fixtures:searchFixtures});
  await focusSearch(page);await search(page).fill(q);
  const name=page.getByTestId('sample-search-hit').locator('.hit-name-text');
  await expect(name).toHaveText(searchHit.name);
  expect(await name.textContent()).toBe(searchHit.name);
  await expect(name.locator('mark.search-match')).toHaveCount(q==='e'?3:1);
  const gaps=await name.evaluate(el=>{
    const gaps:number[]=[];
    for(const mark of el.querySelectorAll('mark.search-match')) {
      const marked=document.createRange();marked.selectNodeContents(mark);
      const rect=marked.getBoundingClientRect();
      for(const side of ['previousSibling','nextSibling'] as const) {
        let sibling=mark[side];
        while(sibling && (sibling.nodeType!==Node.TEXT_NODE || !sibling.textContent?.length)) sibling=sibling[side];
        if(!sibling) continue;
        const adjacent=document.createRange(),length=sibling.textContent!.length;
        adjacent.setStart(sibling,side==='nextSibling'?0:length-1);
        adjacent.setEnd(sibling,side==='nextSibling'?1:length);
        const adjacentRect=adjacent.getBoundingClientRect();
        gaps.push(Math.abs(side==='nextSibling'?adjacentRect.left-rect.right:rect.left-adjacentRect.right));
      }
    }
    return gaps;
  });
  expect(gaps.length).toBeGreaterThan(0);
  for(const gap of gaps) expect(gap).toBeLessThan(1);
});

test('preview and material lines join populated fields without stray separators',async({page})=>{
  await openReview(page,{fixtures:searchFixtures});
  await focusSearch(page);await search(page).fill('previews');
  const hits=page.getByTestId('sample-search-hit');await expect(hits).toHaveCount(3);
  const previews=hits.locator('.session-preview');await expect(previews).toHaveCount(4);
  for(const text of await previews.allTextContents()) {
    expect(text.trim()).not.toMatch(/^·|·$|·\s*·/);
  }
  await expect(previews.nth(0)).toHaveText('2025-01-01 · Invented older session · 1 spot');
  await expect(previews.nth(1)).toHaveText('2025-01-01 · Invented older session');
  await expect(previews.nth(2)).toHaveText('Undated · 0 spots');
  await expect(previews.nth(3)).toHaveText('Undated');
  await expect(hits.nth(0).locator('.hit-taxonomy')).toHaveText('rock · zircon, apatite');
  await expect(hits.nth(1).locator('.hit-taxonomy')).toHaveText('zircon, apatite');
  await expect(hits.nth(2).locator('.hit-taxonomy')).toHaveText('rock');
  expect(await previews.first().evaluate(el=>getComputedStyle(el.querySelector('.s-name')!).fontFamily))
    .toBe(await hits.first().locator('.hit-name').evaluate(el=>getComputedStyle(el).fontFamily));
});

test('arrows move aria highlight, Escape clears, Command/Ctrl F and slash focus only in the intended context',async({page})=>{
  await openReview(page,{fixtures:searchFixtures});await focusSearch(page);await search(page).fill('ced');
  const hits=page.getByTestId('sample-search-hit');await expect(hits).toHaveCount(2);
  await expect(hits.nth(0)).toHaveAttribute('aria-selected','true');
  await search(page).press('ArrowDown');await expect(hits.nth(1)).toHaveAttribute('aria-selected','true');
  expect(await search(page).getAttribute('aria-activedescendant')).toBe(await hits.nth(1).getAttribute('id'));
  await search(page).press('ArrowUp');await expect(hits.nth(0)).toHaveAttribute('aria-selected','true');
  await search(page).press('Escape');await expect(search(page)).toHaveValue('');await expect(page.getByTestId('sample-search-results')).toHaveCount(0);
  for(const shortcut of ['Meta+f','Control+f']) {await page.keyboard.press(shortcut);await expect(search(page)).toBeFocused();await page.keyboard.press('Escape');}
  await page.getByRole('button',{name:'All',exact:true}).focus();await page.keyboard.press('/');await expect(search(page)).toBeFocused();await page.keyboard.press('Escape');
  // Scope-picker search is always reachable even when the Spots panel is collapsed.
  await page.getByRole('button',{name:'Choose review scope',exact:true}).click();
  const other=page.getByRole('searchbox',{name:'Search scopes',exact:true});await other.fill('');await other.press('/');
  await expect(other).toBeFocused();await expect(other).toHaveValue('/');
});

test('search marks a standard outside loaded rows using server reference materials',async({page})=>{
  await openReview(page,{fixtures:searchFixtures});
  await expect(page.getByRole('button',{name:`Sample ${standardSearchHit.name}`,exact:true})).toHaveCount(0);
  await focusSearch(page);await search(page).fill('standard');
  const hit=page.getByTestId('sample-search-hit');await expect(hit).toHaveCount(1);
  await expect(hit).toHaveAttribute('data-sample-id',standardSearchHit.id);
  await expect(hit.locator('.std-badge')).toHaveText('Standard · Invented reference');
  await search(page).fill('cEd');await expect(hit).toHaveAttribute('data-sample-id',searchHit.id);
  await expect(hit.locator('.std-badge')).toHaveCount(0);
});

test('300-sample paged overview fits the window and closing preserves the plot layout',async({page})=>{
  await page.setViewportSize({width:1512,height:982});
  await openReview(page,{fixtures:{...searchFixtures,[`/v1/sessions/${session.id}/results?run=preferred`]:{...table,rows:overviewRows}},apiReplies:{
    [`/v1/sessions/${session.id}/samples?limit=300`]:{status:200,body:overviewSamples.slice(0,200),nextCursor:'remaining'},
    [`/v1/sessions/${session.id}/samples?limit=300&cursor=remaining`]:{status:200,body:overviewSamples.slice(200)},
  }});
  const before=await plotBoxes(page);
  await page.getByTestId('sample-overview-button').first().click();const dialog=page.getByTestId('sample-overview');
  await expect(dialog).toHaveAttribute('aria-label',`Samples in ${session.session_key}`);
  await expect(page.getByTestId('sample-overview-item')).toHaveCount(300);
  await expect(dialog).toContainText('290 Unknowns · 10 Standards');
  expect(await page.evaluate(()=>document.scrollingElement!.scrollHeight<=innerHeight)).toBe(true);
  // At the contract size the dense grid fits all rows, including both groups.
  expect(await dialog.locator('.sample-groups').evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
  await expect(page.getByTestId('sample-overview-item').last()).toBeInViewport();
  await page.getByTestId('sample-overview-filter').fill('sample 005');await expect(page.getByTestId('sample-overview-item')).toHaveCount(1);
  await page.getByTestId('sample-overview-close').click();await expect(dialog).toHaveCount(0);expect(await plotBoxes(page)).toEqual(before);
  await page.getByTestId('sample-overview-button').first().click();await page.getByTestId('sample-overview-filter').fill('sample 005');await page.getByTestId('sample-overview-item').click();
  await expect(page.getByRole('button',{name:'Sample Sample 005',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Sample Sample 001',exact:true})).toHaveAttribute('aria-pressed','false');
  await page.getByTestId('sample-overview-button').first().click();await page.getByTestId('sample-overview-filter').fill('sample 006');await page.getByTestId('sample-overview-item').click({modifiers:['Meta']});
  await expect(page.getByRole('button',{name:'Sample Sample 005',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Sample Sample 006',exact:true})).toHaveAttribute('aria-pressed','true');
});

for(const [width,height] of [[1512,982],[2560,1440]]) test(`all overview sample names are readable at ${width}x${height}`,async({page})=>{
  await page.setViewportSize({width,height});
  await openReview(page,{fixtures:{...searchFixtures,
    [`/v1/sessions/${session.id}/results?run=preferred`]:{...table,rows:overviewRows},
    [`/v1/sessions/${session.id}/samples?limit=300`]:overviewSamples,
  }});
  await page.getByTestId('sample-overview-button').first().click();
  const dialog=page.getByTestId('sample-overview');
  await expect(page.getByTestId('sample-overview-item')).toHaveCount(300);
  for(const [group,count] of [['Unknowns',290],['Standards',10]] as const) {
    const names=dialog.getByRole('region',{name:group,exact:true}).locator('.ov-name');
    await expect(names).toHaveCount(count);
    const clipped=await names.evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth || el.scrollHeight>el.clientHeight || getComputedStyle(el).textOverflow==='ellipsis').map(el=>el.textContent));
    expect(clipped).toEqual([]);
  }
  await expect(dialog.getByRole('region',{name:'Standards',exact:true}).locator('.ov-name').first()).toHaveText('Sample 291 · Invented reference');
  expect(await dialog.locator('.sample-groups').evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
  await expect(page.getByTestId('sample-overview-item').last()).toBeInViewport();
});

for (const signedIn of [false,true]) test(`${signedIn?'offline':'signed-out'} sample search shows an error without crashing`,async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await openReview(page,{signedIn,waitForSpots:signedIn,apiReplies:{'/v1/samples/search?q=ced&limit=100':{status:503,body:{detail:'Invented database offline'}}}});
  await focusSearch(page);await search(page).fill('ced');
  await expect(page.getByTestId('sample-search-error')).toContainText(signedIn?'503':'Search needs the database — sign in');expect(errors).toEqual([]);
});

for(const [width,height] of [[1280,800],[1024,768]])test(`Review header fits ${width}x${height} with icon search`,async({page})=>{
  await page.setViewportSize({width,height});await openReview(page,{fixtures:searchFixtures});
  await expect(search(page)).not.toBeVisible();await expect(page.getByRole('button',{name:'Find sample',exact:true})).toBeVisible();
  await expect.poll(()=>page.locator('[data-design-header=review]').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  expect(await page.evaluate(()=>document.scrollingElement!.scrollWidth<=innerWidth&&document.scrollingElement!.scrollHeight<=innerHeight)).toBe(true);
  await focusSearch(page);await search(page).fill('cEd');await expect(page.getByTestId('sample-search-hit')).toHaveCount(1);
  const box=(await page.getByTestId('sample-search-results').boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);
  await search(page).press('Escape');
});

test('clicked session preview opens that session; mount-only search opens Images and mount overview',async({page})=>{
  const mountHit={...searchHit,id:'mount-only',sessions:[],session_count:0};
  const previewHit={...searchHit,sessions:[{...searchHit.sessions[0],id:session.id,name:session.session_key,date:session.started_at},...searchHit.sessions],session_count:2};
  await openReview(page,{fixtures:{...searchFixtures,'/v1/samples/search?q=preview&limit=100':[previewHit],'/v1/samples/search?q=mount&limit=100':[mountHit],'/v1/mounts/mount-demo/samples?limit=300':[overviewSamples[0]]}});
  await focusSearch(page);await search(page).fill('preview');await page.getByTestId('sample-search-hit').getByRole('button',{name:/2025-01-01/}).click();
  await expect(page.getByRole('button',{name:'Choose review scope',exact:true})).toContainText(olderSession.session_key);
  await focusSearch(page);await search(page).fill('mount');await expect(page.getByTestId('sample-search-hit')).toHaveCount(1);await search(page).press('Enter');
  await expect(page.getByRole('button',{name:'Choose review scope',exact:true})).toContainText('Mount');
  const images=page.locator('[data-review-panel=images]');await expect(images).toBeVisible();await images.getByTestId('sample-overview-button').click();
  await expect(page.getByTestId('sample-overview')).toHaveAttribute('aria-label',/Samples in/);await expect(page.getByTestId('sample-overview-item')).toHaveCount(1);
  await page.keyboard.press('Escape');await expect(page.getByTestId('sample-overview')).toHaveCount(0);
});
