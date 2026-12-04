/** Plot workspaces use the Review dock's split tree, hit testing and sizing. */
import { geometry, type Layout, type Axis, type Path, type GeometryOptions } from './review-layout';
import { defaultWorkspace, parseWorkspace, type WorkspaceLayout } from './workspace-layout';
export const panelIds = ['left','concordia','ranked','density','right','table'] as const;
export type PanelId = typeof panelIds[number];
export type PanelTree = Layout<PanelId>;
export type DockedWorkspace = WorkspaceLayout & {version:1; tree:PanelTree};
const split = (axis:Axis, ratio:number, first:PanelTree, second:PanelTree):PanelTree => ({axis,ratio,first,second});
export function workspaceTree(tims:boolean, plots:PanelId[], layout:WorkspaceLayout):PanelTree {
  const chart = plots.length===3 ? split(layout.stacked?'x':'y',layout.secondarySplit,plots[1],plots[2]) : plots[1];
  const charts = chart ? split(layout.stacked?'y':'x',layout.split,plots[0],chart) : plots[0];
  if(tims) return split('x',.20,'left',split('y',.59,charts,split('x',.40,'right','table')));
  return split('x',.18,'left',split('x',.74,split('y',.70,charts,'table'),'right'));
}
export function defaultDocked(tims:boolean, plots:PanelId[], width=1280):DockedWorkspace {
  const layout=defaultWorkspace(width);
  return {...layout,version:1,tree:workspaceTree(tims,plots,layout)};
}
const aliases:Record<string,PanelId>={results:'table',individualResults:'table',fractionDetails:'right',capsules:'left'};
/** Retain independently valid fields even when a version or individual leaf is bad.
 * Unknown versions are read conservatively using only this version's known fields. */
export function readDocked(raw:string|undefined,tims:boolean,plots:PanelId[],width=1280):DockedWorkspace {
  const base=defaultDocked(tims,plots,width), fields=parseWorkspace(raw,width);
  try {
    const v:unknown=JSON.parse(raw??'{}');
    if(!v||typeof v!=='object'||Array.isArray(v))return base;
    const expected:PanelId[]=['left',...plots,'right','table'], seen=new Set<PanelId>();
    function read(node:unknown,depth=0):PanelTree|null {
      if(depth>16)return null;
      if(typeof node==='string'){
        const id=aliases[node]??node as PanelId;
        if(!expected.includes(id)||seen.has(id))return null;
        seen.add(id);return id;
      }
      if(!node||typeof node!=='object')return null;
      const n=node as Record<string,unknown>;
      if(n.axis!=='x'&&n.axis!=='y')return null;
      const first=read(n.first,depth+1),second=read(n.second,depth+1);
      const ratio=typeof n.ratio==='number'&&Number.isFinite(n.ratio)?Math.max(.02,Math.min(.98,n.ratio)):.5;
      return first&&second?split(n.axis,ratio,first,second):first??second;
    }
    if(!('tree' in v))return {...fields,version:1,tree:workspaceTree(tims,plots,fields)};
    let tree=read((v as Record<string,unknown>).tree);
    // Add missing panels without discarding the user's valid arrangement.
    for(const id of expected.filter(id=>!seen.has(id))) tree=tree?split(id==='table'?'y':'x',.7,tree,id):id;
    return {...fields,version:1,hidden:fields.hidden.filter(id=>expected.includes(id as PanelId)),tree:tree??base.tree};
  }catch{return base;}
}
export const workspaceMinimum:Record<PanelId,{x:number;y:number}>={
  left:{x:190,y:150},right:{x:260,y:145},table:{x:300,y:145},
  concordia:{x:300,y:250},ranked:{x:280,y:260},density:{x:260,y:200},
};
export function treeMinimum(tree:PanelTree,axis:Axis,sizes=workspaceMinimum):number {
  if(typeof tree==='string')return sizes[tree][axis];
  const a=treeMinimum(tree.first,axis,sizes),b=treeMinimum(tree.second,axis,sizes);
  return tree.axis===axis?a+8+b:Math.max(a,b);
}
export function visibleTree(tree:PanelTree,hidden:string[]):PanelTree|null {
  if(typeof tree==='string')return hidden.includes(tree)?null:tree;
  const first=visibleTree(tree.first,hidden),second=visibleTree(tree.second,hidden);
  return first&&second?{...tree,first,second}:first??second;
}
/** Clamp ratios in geometry; reflow an impossible custom topology at smaller sizes.
 * This never overwrites the saved large-window arrangement. */
export function workspaceGeometry(layout:DockedWorkspace,width:number,height:number,tims:boolean,plots:PanelId[]) {
  // Compile's secondary plots have no TIMS axis/mean controls and can use
  // the existing compact plot/table heights without railing the results.
  const sizes=tims?workspaceMinimum:{...workspaceMinimum,concordia:{x:300,y:240},ranked:{x:240,y:230},density:{x:220,y:230},table:{x:300,y:180}};
  const hasVisiblePlot=plots.some(p=>!layout.hidden.includes(p));
  const hidden=layout.hidden.filter(id=>hasVisiblePlot||id!==plots[0]);
  let tree=visibleTree(layout.tree,hidden)??workspaceTree(tims,plots,layout),reflowed=false;
  if(treeMinimum(tree,'x',sizes)>width||treeMinimum(tree,'y',sizes)>height) {
    const fallbackTree=!tims&&height<650&&plots.length===3
      ? split('x',.16,'left',split('x',.78,split('y',.64,split('x',.43,plots[0],split('x',.5,plots[1],plots[2])),'table'),'right'))
      : workspaceTree(tims,plots,layout);
    const fallback=visibleTree(fallbackTree,hidden)!;
    if(!tims&&height<650 || treeMinimum(fallback,'y',sizes)<=height&&treeMinimum(fallback,'x',sizes)<=width){tree=fallback;reflowed=true;}
  }
  const options:GeometryOptions<PanelId>={minimum:sizes,collapseOrder:['right','left','table','density','ranked','concordia'],collapsed:[]};
  if(layout.leftCollapsed)options.collapsed!.push('left');
  if(layout.rightCollapsed)options.collapsed!.push('right');
  return {tree,reflowed,...geometry(tree,width,height,options)};
}

/** Double-click/Home resets the matching default divider, or halves a custom split. */
export function workspaceRatio(tree:PanelTree,path:Path,tims:boolean,plots:PanelId[]):number {
  const baseline=defaultDocked(tims,plots).tree;
  const shape=(node:PanelTree):string=>typeof node==='string'?node:`${node.axis}(${shape(node.first)},${shape(node.second)})`;
  if(shape(tree)!==shape(baseline))return .5;
  let node=baseline;for(const side of path){if(typeof node==='string')return .5;node=node[side];}
  return typeof node==='string' ? .5 : node.ratio;
}

/** Stack only contiguous plot splits; moving a panel never gets undone by this toggle. */
export function orientPlots(tree:PanelTree,plots:PanelId[],stacked:boolean):PanelTree {
  const leaves=(node:PanelTree):PanelId[]=>typeof node==='string'?[node]:[...leaves(node.first),...leaves(node.second)];
  if(typeof tree==='string')return tree;
  const onlyPlots=leaves(tree).every(id=>plots.includes(id));
  const primary=leaves(tree).includes(plots[0]);
  return {...tree,axis:onlyPlots?(primary?(stacked?'y':'x'):(stacked?'x':'y')):tree.axis,
    first:orientPlots(tree.first,plots,stacked),second:orientPlots(tree.second,plots,stacked)};
}
