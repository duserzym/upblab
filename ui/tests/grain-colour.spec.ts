import {test,expect,type Page} from '@playwright/test';
import {openReview} from './review-helpers';
import {sampleId} from './fixtures/review5b';
import {grainFixtures,grainLaser} from './fixtures/grain-colour';
import {problems} from './problems';
import {writes,readyPlots} from './workbench-helpers';
async function open(page:Page){await openReview(page,{fixtures:grainFixtures,persistStore:true});}
async function compile(page:Page){
 await page.getByRole('tab',{name:'Compile',exact:true}).click();
 await page.getByLabel('Compile sample',{exact:true}).selectOption(sampleId);
 await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(18);
 await expect(page.getByRole('region',{name:'Grain legend'})).toContainText('Invented mount / G4');
 await readyPlots(page,3);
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
