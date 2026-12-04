import type { LabelBox } from '../../lib/concordia-labels';
/** Score four nearby positions in CSS pixels; prefer clear space beside the
 * hovered mark and age labels, with every tooltip inside its own chart. */
export interface TooltipSize {width:number;height:number}
export function placePlotTooltip(x:number,y:number,width:number,height:number,size:TooltipSize,labels:readonly LabelBox[]=[]) {
  const w=Math.min(size.width,Math.max(0,width-16)),h=Math.min(size.height,Math.max(0,height-16));
  const overlap=(a:LabelBox,b:LabelBox)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
  const occupied=[...labels,{left:x-10,right:x+10,top:y-10,bottom:y+10}];
  const choices=[[x+18,y+18],[x-w-18,y+18],[x+18,y-h-18],[x-w-18,y-h-18]].map(([left,top])=>{
    left=Math.max(8,Math.min(width-w-8,left));top=Math.max(8,Math.min(height-h-8,top));
    const box={left,right:left+w,top,bottom:top+h};
    return {x:left,y:top,score:occupied.reduce((sum,b)=>sum+overlap(box,b),0)};
  });
  choices.sort((a,b)=>a.score-b.score);
  return {x:choices[0].x,y:choices[0].y};
}

/** Read the mounted border box, including wrapping, date and filter-note rows.
 * Content or chart constraints can resize it without changing the hovered key. */
export function measurePlotTooltip(node:HTMLElement,place:(size:TooltipSize)=>void) {
  const measure=()=>{const box=node.getBoundingClientRect();place({width:Math.ceil(box.width),height:Math.ceil(box.height)});};
  const observer=new ResizeObserver(measure);observer.observe(node);measure();
  return {destroy(){observer.disconnect();}};
}
