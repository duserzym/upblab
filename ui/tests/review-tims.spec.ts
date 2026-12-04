import {test,expect} from '@playwright/test';
import {openReview} from './review-helpers';
import {openWorkbench,writes,panelBoxes,stableBoxes} from './workbench-helpers';
import {batch} from './fixtures/tims';
import {reviewBatch,workbenchFixtures,overview,dates} from './fixtures/review5b';
test('method switches keep LA selection, filters, diagram and zoom without duplicate plot controls',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await openReview(page,{fixtures:workbenchFixtures});
  await page.getByRole('button',{name:'Sample Sample A',exact:true}).click({modifiers:['Alt']});
  await page.locator('[data-spot-key="acq-2"]').click();
  await page.getByLabel('Filter spots').fill('Zircon');
  await page.getByRole('radio',{name:'Tera-Wasserburg',exact:true}).click();
  const chart=page.getByTestId('review-view').getByTestId('review-plot');
  const initial=await chart.getAttribute('data-viewport');
  await chart.hover();await page.mouse.wheel(0,-100);
  await expect(chart).not.toHaveAttribute('data-viewport',initial!);
  const zoom=await chart.getAttribute('data-viewport');
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  await expect(page.locator('[role="radiogroup"][aria-label="Concordia diagram"]')).toHaveCount(1);
  await expect(page.getByTestId('decay-basis').filter({visible:true})).toHaveCount(1);
  await expect(page.getByTestId('review-details')).toHaveCount(0);
  await page.getByRole('radio',{name:'LA-ICP-MS',exact:true}).click();
  await expect(page.getByLabel('Filter spots')).toHaveValue('Zircon');
  await expect(page.getByRole('treeitem',{name:/Zircon_2/})).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('radio',{name:'Tera-Wasserburg',exact:true})).toBeChecked();
  await expect(chart).toHaveAttribute('data-viewport',zoom!);
  await expect(page.getByTestId('decay-basis').filter({visible:true})).toHaveCount(1);
  expect(await writes(page)).toEqual([]);
});
test('TIMS method, capsule/plot/table selection and every inspector tab are read-only',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await openWorkbench(page);
  const table=page.getByRole('table',{name:'Individual results'}),second=batch.fractions[1];
  await table.getByRole('button',{name:new RegExp(second.name)}).click();
  await expect(table.locator('tr[aria-selected=true]')).toContainText(second.name);
  await expect(page.locator('.tims-review [data-panel=right] .identity')).toContainText(second.name);
  await expect(page.getByTestId('tims-capsule').and(page.getByRole('button',{name:new RegExp(second.name)}))).toHaveAttribute('aria-pressed','true');
  const puck=page.getByTestId('tims-capsule').and(page.getByRole('button',{name:new RegExp(`^${batch.fractions[0].capsule_label} ${batch.fractions[0].name}(?:;|$)`)}));await puck.click();await expect(table.locator('tr[aria-selected=true]')).toContainText(batch.fractions[0].name);
  const ranked=page.locator('[data-panel=ranked] [data-point-key]').first();await ranked.click();const rankedKey=await ranked.getAttribute('data-point-key');await expect(table.locator('tr[aria-selected=true]')).toHaveAttribute('data-key',rankedKey!);
  await expect(page.locator('[data-panel=left] [data-testid=tims-capsule][aria-pressed=true]')).toHaveCount(1);
  const before=await panelBoxes(page);
  for(const name of ['Capsule','Spike','Blanks','Grain & spots','Metadata','History']){await page.getByRole('tab',{name,exact:true}).click();await expect(page.getByRole('tabpanel',{name,exact:true})).toBeVisible();stableBoxes(before,await panelBoxes(page));}
  await page.getByRole('tab',{name:'Blanks',exact:true}).click();await expect(page.getByTestId('blank-history')).toBeVisible();
  // The eight clustered fractions intentionally overlap at Fit all; click the isolated inheritance outlier.
  const target=page.locator(`[data-panel=concordia] [data-point-key="${reviewBatch.fractions[8].id}"]`);await target.click();const selected=await target.getAttribute('data-point-key');await expect(table.locator('tr[aria-selected=true]')).toHaveAttribute('data-key',selected!);
  await table.focus();await page.keyboard.press('End');await expect(table.locator('tr[aria-selected=true]')).toContainText(reviewBatch.fractions.at(-1)!.name);
  expect(await writes(page)).toEqual([]);
});
test('older server disables the TIMS run picker without breaking LA Review',async({page})=>{
  await openReview(page,{fixtures:workbenchFixtures,apiReplies:{'/v1/tims/reduction/acquisitions?limit=200':{status:404,body:{detail:'Not found'}}}});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();await expect(page.getByText('This server does not have TIMS results yet',{exact:true})).toBeVisible();await expect(page.getByLabel('TIMS run',{exact:true})).toBeDisabled();
  await page.getByRole('radio',{name:'LA-ICP-MS',exact:true}).click();await expect(page.getByTestId('review-details')).toBeVisible();expect(await writes(page)).toEqual([]);
});

test('one TIMS workspace retains current and newer draft states with detail navigation and exact sample weight',async({page},info)=>{
  const current=dates[0],draft={...current,id:'invented-date-newer',is_current:false,ever_approved:false,is_stale:true};
  const selector=Object.keys(workbenchFixtures).find(key=>key.startsWith('/v1/tims/reduction/fractions?')&&key.includes('fraction_ids='))!;
  const items=overview.map((row,i)=>i===0?{...row,latest_date:draft,date_revision_count:2}:row);
  await openReview(page,{fixtures:{...workbenchFixtures,[selector]:items}});
  await page.getByRole('radio',{name:'TIMS',exact:true}).click();
  const states=page.getByRole('region',{name:'TIMS revision states'});
  await expect(states.getByText('Current',{exact:true})).toBeVisible();
  await expect(states.getByText('Draft',{exact:true})).toBeVisible();
  await expect(states.getByText('Stale',{exact:true})).toBeVisible();
  await expect(page.getByTestId('review-tims-reduction')).toHaveCount(0);
  await expect(page.getByRole('tabpanel',{name:'Capsule'})).toContainText('0.01 mg (estimated)');
  await states.getByRole('button',{name:`Review fraction ${reviewBatch.fractions[0].name}`,exact:true}).click();
  await expect(page.getByTestId('reduction-detail')).toBeVisible();
  expect(await writes(page)).toEqual([]);
  await info.attach('merged-tims-review',{body:await page.screenshot(),contentType:'image/png'});
});
