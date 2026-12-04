import {test,expect,type Page} from '@playwright/test';
import {openReview} from './review-helpers';
import {sampleId} from './fixtures/review5b';
import {grainFixtures,grainLaser,grainFractions} from './fixtures/grain-colour';
import {problems} from './problems';
import {writes,readyPlots} from './workbench-helpers';
async function open(page:Page){await openReview(page,{fixtures:grainFixtures,persistStore:true});}
async function compile(page:Page){
 await page.getByRole('tab',{name:'Compile',exact:true}).click();
 await page.getByLabel('Compile sample',{exact:true}).selectOption(sampleId);
 await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(18);
 await expect(page.getByRole('region',{name:'Grain legend'})).toContainText('Invented mount / G4');
 await readyPlots(page,3);
 // Inactive TIMS canvases must remove their old point identities. They cannot
 // remain as unstyled marks alongside the current compilation's targets.
 await expect(page.locator('.tims-review [data-panel=concordia] .point-target')).toHaveCount(0);
}
async function sameStyles(page:Page){
 const panel=page.locator('[data-panel=concordia]');
 const styles=await panel.locator('[data-grain-id="colour-grain-0"]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-grain-style')));
 // LA ellipse + TIMS ellipse (+ any selection highlight): one shared style.
 expect(styles.length).toBeGreaterThanOrEqual(2);expect(styles[0]).toBeTruthy();expect(new Set(styles).size).toBe(1);
 const ranked=page.locator('[data-panel=ranked] [data-grain-id="colour-grain-0"]');
 await expect(ranked.first()).toHaveAttribute('data-grain-style',styles[0]!);
 return styles[0];
}
test('Grain legends stay in movable panels without shrinking TIMS or Compile workspaces',async({page})=>{
 await page.setViewportSize({width:1280,height:800});await open(page);
 await page.getByRole('radio',{name:'TIMS',exact:true}).click();await readyPlots(page);
 const tims=page.locator('.tims-review');
 await expect(tims.locator('[data-panel=left]').getByLabel('Colour',{exact:true})).toBeVisible();
 const before=await tims.locator('.workspace').boundingBox();expect(before).toBeTruthy();
 await tims.getByLabel('Colour',{exact:true}).selectOption('grain');
 await expect(tims.getByRole('region',{name:'Grain legend'})).toContainText('Invented mount / G4');
 expect(await tims.locator('.workspace').boundingBox()).toEqual(before);
 await tims.getByRole('button',{name:'Move Capsules & chemistry',exact:true}).focus();await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Dock bottom of Ranked dates (± 2σ)',exact:true}).click();
 await expect(tims.locator('[data-panel=left]').getByLabel('Colour',{exact:true})).toHaveValue('grain');
 await compile(page);
 const root=page.getByTestId('compile-view');
 await expect(root.locator('[data-panel=right]').getByLabel('Colour',{exact:true})).toBeVisible();
 await expect(root.locator('[data-design-header=compile]').getByLabel('Compile sample',{exact:true})).toBeVisible();
 const compiled=await root.locator('.workspace').boundingBox();expect(compiled).toBeTruthy();
 await root.getByLabel('Colour',{exact:true}).selectOption('default');
 expect(await root.locator('.workspace').boundingBox()).toEqual(compiled);
 await root.getByLabel('Colour',{exact:true}).selectOption('grain');
 expect(await root.locator('.workspace').boundingBox()).toEqual(compiled);
 await root.getByRole('button',{name:'Move Legend & basis',exact:true}).focus();await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Dock bottom of Distribution',exact:true}).click();
 await expect(root.locator('[data-panel=right]').getByLabel('Colour',{exact:true})).toHaveValue('grain');
 await sameStyles(page);expect(await writes(page)).toEqual([]);
});
test('By-sample TIMS shares grain links with ranked dates and grain trace',async({page})=>{
 await open(page);await page.getByRole('radio',{name:'TIMS',exact:true}).click();
 await page.getByRole('radio',{name:'By sample',exact:true}).click();
 await expect(page.getByLabel('TIMS sample',{exact:true})).toHaveValue(sampleId);
 await page.getByLabel('Colour',{exact:true}).selectOption('grain');
 await expect(page.getByRole('region',{name:'Grain legend'})).toContainText('Invented mount / G4');
 const root=page.locator('.tims-review');
 await expect(root.locator('[data-panel=ranked] [data-grain-id="colour-grain-3"]').first()).toBeAttached();
 await root.locator('[data-panel=ranked] [data-grain-id="colour-grain-3"]').first().focus();await page.keyboard.press('Enter');
 await page.getByRole('tab',{name:'Grain & spots',exact:true}).click();
 await expect(root.getByTestId('grain-trace')).toContainText('G4');
 expect(await writes(page)).toEqual([]);
});
test('Review LA, TIMS and Compile share Grain styles, explicit missing links and restart settings',async({page})=>{
 await open(page);await page.getByLabel('Colour',{exact:true}).selectOption('grain');
 await expect(page.getByRole('region',{name:'Grain legend'})).toContainText('No grain link');
 const la=page.locator('[data-panel="plots"] [data-grain-id="colour-grain-0"], [data-testid="review-plot"] [data-grain-id="colour-grain-0"]').first();
 await expect(la).toHaveAttribute('data-grain-style',/"ink"/);const laStyle=await la.getAttribute('data-grain-style');
 await page.getByRole('radio',{name:'TIMS',exact:true}).click();
 await expect(page.getByLabel('TIMS run',{exact:true})).toBeEnabled();
 await expect(page.locator('[data-panel=concordia] [data-grain-id="colour-grain-0"]').first()).toHaveAttribute('data-grain-style',laStyle!);
 await expect(page.getByRole('region',{name:'Grain legend'})).toContainText('single registered grain link');
 await compile(page);expect(await sameStyles(page)).toBe(laStyle);
 for(const diagram of ['Wetherill','Tera-Wasserburg']){await page.locator('[data-panel=concordia]').getByRole('radio',{name:diagram,exact:true}).click();await sameStyles(page);}
 // The fake opts into localStorage-backed plugin-store so a reload really drops
 // component state, then restores the persisted viewer selection and colour.
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('__fakeStore')??'{}').viewerWorkspaces)).toBeTruthy();
 await page.reload();await expect(page.getByTestId('compile-view')).toBeVisible();
 await expect(page.getByTestId('compile-view').getByLabel('Colour',{exact:true})).toHaveValue('grain');
 await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(18);await sameStyles(page);
 expect(await writes(page)).toEqual([]);
});
for(const [width,height] of [[1280,800],[1440,900],[1920,1080]])for(const theme of ['light','dark'])test(`Grain plots fit ${width}x${height} ${theme}`,async({page})=>{
 await page.setViewportSize({width,height});await openReview(page,{fixtures:grainFixtures,store:{theme,themeChosen:true}});
 await page.getByLabel('Colour',{exact:true}).selectOption('grain');await expect.poll(()=>problems(page,'Review')).toEqual([]);
 await page.getByRole('radio',{name:'TIMS',exact:true}).click();await expect(page.getByLabel('TIMS run',{exact:true})).toBeEnabled();await readyPlots(page);
 await expect.poll(()=>problems(page,'Review TIMS')).toEqual([]);
 await compile(page);await sameStyles(page);await expect.poll(()=>problems(page,'Compile')).toEqual([]);
 const revisions=page.getByTestId('compile-view').locator('.stored-revisions');
 const actions=revisions.getByRole('button',{name:/Other stored revisions for/});
 // Closed native disclosures can retain descendant rectangles. Keep the
 // controls out of layout until expanded, then reachable in the rail scroller.
 expect(await revisions.locator('.revision-list button').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height===0))).toBe(true);
 await revisions.locator('summary').click();
 await expect(actions).toHaveCount(grainFractions.length);
 for(const action of await actions.all()){
   await action.scrollIntoViewIfNeeded();
   await expect(action).toBeInViewport();
   const rail=page.getByTestId('compile-view').locator('[data-panel=left] .panel-content');
   const box=(await action.boundingBox())!,owner=(await rail.boundingBox())!;
   expect(box.x).toBeGreaterThanOrEqual(owner.x-1);
   expect(box.x+box.width).toBeLessThanOrEqual(owner.x+owner.width+1);
   await action.click({trial:true});
 }
 await expect.poll(()=>problems(page,'Compile revisions')).toEqual([]);
 await revisions.locator('summary').click();
 expect(await revisions.locator('.revision-list button').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height===0))).toBe(true);
});
test('a late grain-link response cannot repopulate a cleared compilation',async({page})=>{
 await open(page);await page.getByLabel('Colour',{exact:true}).selectOption('grain');
 await page.getByRole('tab',{name:'Compile',exact:true}).click();
 const path=`/v1/fractions?limit=200&sample=${sampleId}`;
 await page.evaluate(path=>(window as unknown as {__fake:{holdApi:(key:string)=>void}}).__fake.holdApi(path),path);
 await page.getByLabel('Compile sample',{exact:true}).selectOption(sampleId);
 await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(18);
 await page.getByLabel('Choose compilation',{exact:true}).click();await page.getByLabel('Saved compilations',{exact:true}).selectOption('');
 await page.evaluate(path=>(window as unknown as {__fake:{releaseApi:(key:string)=>void}}).__fake.releaseApi(path),path);
 await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Grain legend'}).locator('[data-grain-id]')).toHaveCount(0);
});
