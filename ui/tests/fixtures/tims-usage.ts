import { batch, lab } from './tims';
import { usageWindow } from '../../src/lib/tims-capsule-usage';
import { viewQuery } from '../../src/lib/tims-batch-list';
import { emptyBatchFilters } from '../../src/lib/tims-model';
import { listPath } from '../../src/lib/api-list';

// Invented step records, with a fixed date so screenshot calendars do not drift.
export const usageToday = '2026-12-01';
export const usageFixtures = Object.fromEntries([13, 26, 52].map(weeks => {
  const path = listPath('/v1/tims/batches', undefined, viewQuery(lab, emptyBatchFilters(), 'calendar', usageWindow(usageToday, weeks)));
  return [path, [{...batch, samples:[{id:'invented-usage-sample',name:'Invented zircon'}], schedule:[
    {step_id:'invented-ca',method_code:'SP-TIMS-CA',step_name:'Chemical abrasion',date:'2026-11-24',capsule_count:15,minerals:['zircon']},
    {step_id:'invented-diss',method_code:'SP-TIMS-DISS',step_name:'Dissolution',date:'2026-11-25',capsule_count:10,minerals:['zircon']},
    {step_id:'invented-spike',method_code:'SP-TIMS-SPIKE',step_name:'Spiking',date:'2026-11-26',capsule_count:4,minerals:['zircon']},
  ]}]];
}));
