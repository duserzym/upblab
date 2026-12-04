import {afterEach,expect,it,vi} from 'vitest';
import {measurePlotTooltip,placePlotTooltip} from './plot-tooltip';
it('keeps tooltip clear of its mark and age labels when space is available',()=>{
 const position=placePlotTooltip(300,200,800,600,{width:200,height:76},[{left:310,right:550,top:210,bottom:300}]);
 expect(position.x).toBeLessThan(300);expect(position.y).toBeGreaterThan(200);
});
it('stays inside the chart near every corner and at compact widths',()=>{
 for(const width of [180,300,600,900])for(const x of [4,width-4])for(const y of [4,296]){
  const p=placePlotTooltip(x,y,width,300,{width:Math.min(200,width-16),height:76});
  expect(p.x).toBeGreaterThanOrEqual(8);expect(p.y).toBeGreaterThanOrEqual(8);
  expect(p.x+Math.min(200,width-16)).toBeLessThanOrEqual(width-8);expect(p.y+76).toBeLessThanOrEqual(292);
 }
});


afterEach(()=>vi.unstubAllGlobals());
it('uses the actual tall wrapped tooltip box when avoiding labels and its point',()=>{
 const size={width:202,height:260},point={left:390,right:410,top:190,bottom:210};
 const age={left:410,right:650,top:210,bottom:500};
 const result=placePlotTooltip(400,200,900,600,size,[age]);
 expect(result.x+size.width).toBeLessThan(point.left);
 expect(result.y).toBeGreaterThan(point.bottom);
 expect(result.y+size.height).toBeLessThanOrEqual(592);
});
it('measures the mounted border box again when long names and note rows wrap',()=>{
 let deliver!:ResizeObserverCallback;const disconnect=vi.fn(),place=vi.fn();
 vi.stubGlobal('ResizeObserver',class{constructor(callback:ResizeObserverCallback){deliver=callback;}observe(){}disconnect=disconnect;});
 let height=76;
 const node={getBoundingClientRect:()=>({width:201.5,height})} as HTMLElement;
 const action=measurePlotTooltip(node,place);expect(place).toHaveBeenLastCalledWith({width:202,height:76});
 height=286.5;deliver([],{} as ResizeObserver);expect(place).toHaveBeenLastCalledWith({width:202,height:287});
 action.destroy();expect(disconnect).toHaveBeenCalledOnce();
});
