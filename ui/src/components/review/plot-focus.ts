import type { Mark } from './plot-data';
import { contains, type Bounds } from './plot-viewport';
/** Fall back to all shown marks if the panel has no numeric marks from the preferred rows. */
export function focusedMarks(marks:Mark[],keys?:ReadonlySet<string>):Mark[] {
  if(!keys)return marks;
  const core=marks.filter(mark=>keys.has(mark.spot.key)&&!!mark.point?.every(Number.isFinite));
  return core.length?core:marks;
}
export function offscaleGroups(marks:Mark[],bounds:Bounds) {
  const groups=new Map<'left'|'right'|'top'|'bottom',Mark[]>();
  for(const mark of marks){
    if(!mark.filterNote||!mark.point||!mark.point.every(Number.isFinite)||contains(bounds,mark.point))continue;
    const [x,y]=mark.point,edge=x<bounds.x[0]?'left':x>bounds.x[1]?'right':y<bounds.y[0]?'bottom':'top';
    const items=groups.get(edge)??[];items.push(mark);groups.set(edge,items);
  }
  return [...groups].map(([edge,items])=>({edge,marks:items,arrow:{left:'←',right:'→',top:'↑',bottom:'↓'}[edge],title:items.map(mark=>`${mark.spot.label}: ${mark.spot.date?mark.spot.date.value+' Ma':'date not recorded'}; ${mark.filterNote}`).join('\n')}));
}
