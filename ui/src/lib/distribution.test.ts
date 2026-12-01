import {it,expect} from 'vitest';
import {distribution} from './distribution';
it('builds descriptive KDE and bounded histograms without a fitted date',()=>{expect(distribution([1,2,3],0)).toEqual([]);expect(distribution([550,551],.1)).toHaveLength(201);const histogram=distribution(Array.from({length:5000},(_,i)=>i),.0001,true);expect(histogram).toEqual([]);const bins=distribution([1,2,3],1,true);expect(Math.max(...bins.map(p=>p[0]))).toBeGreaterThanOrEqual(3);});
