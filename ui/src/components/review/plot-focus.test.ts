import { expect, it } from 'vitest';
import { focusedMarks, offscaleGroups } from './plot-focus';
import { normalise } from '../../lib/review-data';
import type { Mark } from './plot-data';
const mark=(key:string,x:number,y:number,filtered=false):Mark=>({spot:normalise({acquisition_id:key,label:key,preferred_date:x}),point:[x,y],filterNote:filtered?'Outside dataset filters':undefined});
it('fits only shown preferred marks and falls back when no preferred values exist for an axis',()=>{
 const core=mark('tims',610,1),filtered=mark('laser',2700,2,true),all=[core,filtered];
 expect(focusedMarks(all,new Set(['tims']))).toEqual([core]);expect(focusedMarks(all,new Set(['no numeric date']))).toEqual(all);
 expect(focusedMarks(all)).toBe(all);
});
it('groups dashed off-scale spots by edge with exact labels and stored ages, keeping inside spots drawn',()=>{
 const rows=[mark('young',570,1,true),mark('old',2700,1,true),mark('older',2600,1,true),mark('inside',600,1,true),mark('top',600,3,true),mark('bottom',600,-1,true)];
 const groups=offscaleGroups(rows,{x:[575,625],y:[0,2]});
 expect(groups.map(g=>[g.edge,g.marks.length])).toEqual([['left',1],['right',2],['top',1],['bottom',1]]);
 expect(groups[1].title).toContain('old: 2700 Ma');expect(groups[1].title).toContain('older: 2600 Ma');
 expect(groups.flatMap(g=>g.marks).map(m=>m.spot.label)).not.toContain('inside');
 expect(offscaleGroups(rows,{x:[0,3000],y:[-2,4]})).toEqual([]);
});
