import {test,expect,type Page,type Locator} from '@playwright/test';
import {openReview} from './review-helpers';
import {openWorkbench} from './workbench-helpers';
import {workbenchFixtures} from './fixtures/review5b';
import {fixtures,batch} from './fixtures/tims';
import {blankFixtures} from './fixtures/tims-blanks';
import {problems} from './problems';

async function scale(page:Page,label:string){
 const failures=await page.evaluate(()=>{
  const issues:string[]=[];
  const visible=(e:Element)=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden';};
  for(const e of document.querySelectorAll('.bar button,.view:not(.hidden) button,.view:not(.hidden) input,.view:not(.hidden) select,.view:not(.hidden) summary.btn')){
   if(!visible(e)||e.matches('[type=checkbox],[type=radio],[type=file],[type=color],[type=range],.capsule,.day,.point-target,[role=separator]'))continue;
   const style=getComputedStyle(e),r=e.getBoundingClientRect();
   const name=e.getAttribute('aria-label')||e.textContent?.trim().slice(0,45)||e.tagName;
   if(parseFloat(style.fontSize)<13)issues.push(`${name}: ${style.fontSize} font`);
   const minimum=e.closest('.details-summary')?28:e.matches('input,select,.btn')?34:e.matches('[role=radio]')?32:28;
   if(r.height<minimum-.5)issues.push(`${name}: ${r.height}px target, needs ${minimum}`);
  }
  for(const header of document.querySelectorAll('[data-design-header]')){
   if(!visible(header))continue;
   const boxes=[...header.children].filter(visible).map(e=>e.getBoundingClientRect());
   const centers=boxes.map(r=>r.y+r.height/2);
   // Content headers may deliberately reflow after measuring their controls.
   // Keep the one-row check for headers that still fit, and retain the overflow
   // and unreachable-control checks for both arrangements. Shell chrome never wraps.
   if(header.getAttribute('data-wrapped')!=='true'&&centers.length&&Math.max(...centers)-Math.min(...centers)>2)issues.push(`${header.getAttribute('data-design-header')}: header wrapped`);
   if(header.scrollWidth>header.clientWidth+1)issues.push(`${header.getAttribute('data-design-header')}: header overflow`);
  }
  return issues;
 });
 expect(failures,label).toEqual([]);
 expect(await problems(page,label)).toEqual([]);
}
async function choose(control:Locator){await expect(control).toBeVisible();await control.click();}
for(const [width,height] of [[1512,945],[1440,900],[1280,800],[1024,640],[2560,1440]])for(const theme of ['light','dark']){
 test(`shared scale and one header fit ${width}x${height} ${theme}`,async({page})=>{
  test.slow();await page.setViewportSize({width,height});
  await openReview(page,{fixtures:{...fixtures,...workbenchFixtures,...blankFixtures},store:{theme,themeChosen:true}});
  for(const tab of ['Home','Review','Compile','Reduce','TIMS']){
   await choose(page.getByRole('tab',{name:tab,exact:true}));
   if(tab==='Review')await expect(page.getByRole('tree',{name:'Result spots',exact:true}).getByRole('checkbox',{name:'Show Samples in Review',exact:true})).toBeVisible();
   await scale(page,tab);
  }
  for(const view of ['Calendar','Lanes','Rows']){await choose(page.getByRole('radiogroup',{name:'Batch list view'}).getByRole('radio',{name:view,exact:true}));await scale(page,`TIMS batch list ${view}`);}
  const list=page.getByRole('region',{name:'Batch list',exact:true});
  await choose(list.getByRole('button',{name:'Krogh; 2026-11-06',exact:true}));
  await expect(page.getByRole('heading',{name:'Krogh (K)',exact:true})).toBeVisible();await scale(page,'TIMS capsule bench');
  for(const view of ['Batch steps','Step × capsule matrix','Reduction']){
   await choose(page.getByRole('radiogroup',{name:'Batch views'}).getByRole('radio',{name:view,exact:true}));await scale(page,`TIMS ${view}`);
  }
  await choose(page.getByRole('navigation',{name:'TIMS sections'}).getByRole('button',{name:'Capsule sets',exact:true}));
  await expect(page.getByTestId('blank-history')).toBeVisible();await scale(page,'Capsule sets and blank history');
  await choose(page.getByRole('tab',{name:'Reduce',exact:true}));
  for(const view of ['Lanes','Grid + details'])for(const density of ['Cards','Compact']){
   await choose(page.getByRole('radio',{name:view,exact:true}));await choose(page.getByRole('radio',{name:density,exact:true}));await scale(page,`Reduce ${view} ${density}`);
  }
  await choose(page.getByRole('button',{name:'Settings',exact:true}));await scale(page,'Settings');
  await choose(page.getByRole('button',{name:'Demo analyst',exact:true}));await scale(page,'Account');
  // Sessions is owned by UPbDB; verify that the shell gives it the full viewport.
  await choose(page.getByRole('tab',{name:'Sessions',exact:true}));await scale(page,'Sessions shell');
  expect(await page.locator('.content').boundingBox()).toEqual({x:0,y:48,width,height:height-48});
 });
 test(`TIMS Review details keep readable scale ${width}x${height} ${theme}`,async({page})=>{
  await page.setViewportSize({width,height});await openWorkbench(page,{store:{theme,themeChosen:true}});
  const expand=page.getByRole('button',{name:'Expand Fraction details',exact:true});if(await expand.isVisible())await expand.click();
  for(const tab of ['Capsule','Spike','Blanks','Grain & spots','Metadata','History']){
   await choose(page.getByRole('tab',{name:tab,exact:true}));if(tab==='Blanks')await expect(page.getByTestId('blank-history').locator('.read-status')).toContainText('7 loaded rows');await scale(page,`Review ${tab}`);
  }
  expect(await page.getByTestId('tims-capsule').count()).toBe(batch.capsule_set.positions);
 });
}

test('keyboard focus remains visible on disclosures, fields and scrolling surfaces with reduced motion',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await openReview(page,{fixtures:{...fixtures,...workbenchFixtures,...blankFixtures}});
 await page.getByRole('tab',{name:'Home',exact:true}).click();
 await page.keyboard.press('Tab');
 const more=page.getByTestId('open-panel');
 await more.focus();
 const ring=async(control:Locator)=>{
  await control.focus();
  expect(await control.evaluate(e=>{const s=getComputedStyle(e);return {visible:e.matches(':focus-visible')&&s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2,transition:s.transitionDuration,animation:s.animationName};})).toEqual({visible:true,transition:'0s',animation:'none'});
 };
 await ring(more);
 await ring(page.getByTestId('links-scroll'));
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await ring(page.getByRole('textbox',{name:/^Server URL/}));
});
