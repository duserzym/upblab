import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {test,expect,type Page} from '@playwright/test';
import {openWorkbench} from './workbench-helpers';
import {expectNumericAxes,observeAxisText} from './plot-axes';

test.skip(process.env.DOCS_SCREENSHOTS!=='1','Documentation images are opt-in (DOCS_SCREENSHOTS=1).');
test.skip(({browserName})=>browserName!=='chromium','Documentation images are Chromium only.');
test.beforeEach(async({},info)=>{await mkdir(process.env.REVIEW5B_SHOT_DIR??info.outputPath('shots'),{recursive:true});});
async function capture(page:Page,name:string){
  await page.evaluate(async()=>{await document.fonts.ready;});
  for(const chart of await page.getByTestId('review-plot').filter({visible:true}).all()){
    await expect.poll(()=>chart.evaluate(node=>{const c=node.getBoundingClientRect(),u=node.querySelector('.uplot')?.getBoundingClientRect();return !!u&&Math.abs(u.width-c.width)<=1&&Math.abs(u.height-c.height)<=1;})).toBe(true);
    await expectNumericAxes(chart);
  }
  await page.locator('.workspace [data-panel=left] .panel-content').evaluate(node=>node.scrollTop=0);
  await page.screenshot({path:join(process.env.REVIEW5B_SHOT_DIR??test.info().outputPath('shots'),name),animations:'disabled'});
}
test('TIMS default, cluster band and maximized concordia',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await observeAxisText(page);await openWorkbench(page);
  await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(10);
  await expect(page.getByTestId('tims-capsule')).toHaveCount(15);
  await capture(page,'review-tims.png');
  const concordia=page.locator('[data-panel=concordia]');
  const band=concordia.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'});
  if(!await band.isVisible())await concordia.getByRole('button',{name:'More plot controls',exact:true}).click();
  await band.check();
  if(!await concordia.getByRole('button',{name:'Fit cluster',exact:true}).isVisible())await concordia.getByRole('button',{name:'More plot controls',exact:true}).click();
  await page.getByRole('button',{name:'Fit cluster',exact:true}).click();
  await page.keyboard.press('Escape');
  await expect(concordia.getByTestId('review-plot')).toHaveAttribute('data-decay-band','true');
  await expect.poll(async()=>{const d=JSON.parse(await concordia.getByTestId('review-plot').getAttribute('data-drawn')??'{}');return d.__reference__?.paths>0&&d.__reference__?.labels>0;}).toBe(true);
  await capture(page,'review-tims-band.png');
  await page.getByRole('button',{name:'Maximize Concordia',exact:true}).click();
  await capture(page,'review-tims-maximized.png');
});
test('Compile with all invented SF datasets included',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await observeAxisText(page);await openWorkbench(page,{compile:true});
  await page.getByRole('button',{name:/^Add (another )?sample$/,exact:true}).click();
  const included=page.getByRole('checkbox',{name:/^Include /});await expect(included).toHaveCount(4);
  for(const checkbox of await included.all())await checkbox.check();
  await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(100);
  await capture(page,'compile.png');
  const concordia=page.locator('[data-panel=concordia]');
  const band=concordia.getByRole('checkbox',{name:'Concordia uncertainty (decay constants)'});
  if(!await band.isVisible())await concordia.getByRole('button',{name:'More plot controls',exact:true}).click();
  await band.check();
  if(!await concordia.getByRole('button',{name:'TIMS cluster',exact:true}).isVisible())await concordia.getByRole('button',{name:'More plot controls',exact:true}).click();
  await page.getByRole('button',{name:'TIMS cluster',exact:true}).click();
  await page.keyboard.press('Escape');
  await expect(concordia.getByTestId('review-plot')).toHaveAttribute('data-decay-band','true');
  await expect.poll(async()=>{const d=JSON.parse(await concordia.getByTestId('review-plot').getAttribute('data-drawn')??'{}');return d.__reference__?.paths>0&&d.__reference__?.labels>0;}).toBe(true);
  await capture(page,'compile-band.png');
});
