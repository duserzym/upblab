import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {openReview} from './review-helpers';
import {grainFixtures,grainLaser} from './fixtures/grain-colour';
import {sampleId} from './fixtures/review5b';
import {readyPlots} from './workbench-helpers';
test('captures invented eight-grain mixed sample for the release review',async({page},testInfo)=>{
 const out=process.env.AH22_SHOTS_DIR??'/Users/yimingzhang/Library/Application Support/Claude/side-session-notes/local_e9d5c060-5909-4bc2-9bff-301fc62d82e5/tims-view-round-2026-12-03/ah22-after';
 await mkdir(out,{recursive:true});await page.setViewportSize({width:1440,height:900});await openReview(page,{fixtures:grainFixtures});await page.getByLabel('Colour',{exact:true}).selectOption('grain');await page.getByRole('tab',{name:'Compile',exact:true}).click();await page.getByLabel('Compile sample',{exact:true}).selectOption(sampleId);await expect(page.getByRole('table',{name:'Individual results'}).locator('tbody tr')).toHaveCount(18);await readyPlots(page,3);
 expect(new Set(grainLaser.flatMap(r=>r.grain_id?[r.grain_id]:[])).size).toBe(8);
 for(const [width,height] of [[1440,900],[1920,1080]]){await page.setViewportSize({width,height});await readyPlots(page,3);await page.screenshot({path:join(out,`compile-grain-${testInfo.project.name}-${width}x${height}.png`)});}
});
