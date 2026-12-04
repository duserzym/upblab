import { expect, it } from 'vitest';
import { defaultLayout, defaultRatio, dock, equalLayout, gap, geometry, minimum, presetLayout, presets, railSize, readLayout, readHidden, visibleTree, resizeVisible, resize, type Layout, type Pane } from './review-layout';

it.each([600,700,900])('reserves chart and measured controls in a shallow saved %s px plot stack', width => {
  const tree: Layout = {axis:'x',ratio:width/1504,first:{axis:'y',ratio:.01,first:'plots',second:'images'},second:{axis:'y',ratio:.58,first:'spots',second:'details'}};
  for (const chrome of [122,180]) {
    const result = geometry(tree,1512,830,{minimum:{...minimum,plots:{...minimum.plots,y:300+chrome}},collapseOrder:['details','spots','images','plots']});
    expect(result.rails.plots).toBeUndefined();
    expect(result.tiles.plots!.height-chrome).toBeGreaterThanOrEqual(300);
    expect(result.tiles.images!.height).toBeGreaterThanOrEqual(minimum.images.y);
    for (const tile of Object.values(result.tiles)) {
      expect(tile.x+tile.width).toBeLessThanOrEqual(1512);
      expect(tile.y+tile.height).toBeLessThanOrEqual(830);
    }
  }
});

it.each([[1280,650],[1512,800],[2560,1250]])('keeps 5b plots dominant and full height at %s × %s', (width,height) => {
  const {tiles,collapsed}=geometry(defaultLayout(true,42,width),width,height);
  expect(collapsed).toEqual([]);
  expect(tiles.plots!.width/width).toBeGreaterThan(.63);
  expect(tiles.plots!.height).toBe(height);
  expect(tiles.details!.x).toBe(tiles.spots!.x);
  expect(tiles.details!.y).toBe(tiles.spots!.height+gap);
  expect(tiles.images!.x).toBeGreaterThan(tiles.plots!.x);
});
it('retains drag/dock and resize in version 2, including intentional image focus',()=>{
  for(const images of [true,false]) for(const name of presets){
    const layout=presetLayout(name,images);
    expect(readLayout(JSON.stringify({version:2,tree:layout}),images,42)).toEqual(layout);
  }
  const moved=dock(defaultLayout(true),'images','plots','top');
  const layout=resize(moved,['second'],.65);
  expect(readLayout(JSON.stringify({version:2,tree:layout}),true,42)).toEqual(layout);
  const {tiles}=geometry(layout,1280,900);
  expect(tiles.images!.x).toBe(tiles.plots!.x);
  expect(tiles.images!.y+tiles.images!.height+gap).toBe(tiles.plots!.y);
});
it('resets squeezed legacy Review once and keeps useful older arrangements',()=>{
  const squeezed:Layout={axis:'x',ratio:.17,first:'spots',second:{axis:'x',ratio:.42,first:'plots',second:{axis:'y',ratio:.45,first:'images',second:'details'}}};
  expect(readLayout(JSON.stringify({version:1,tree:squeezed}),true,42)).toEqual(defaultLayout(true));
  expect(readLayout(JSON.stringify(squeezed),true,42)).toEqual(defaultLayout(true));
  expect(readLayout(JSON.stringify({version:2,tree:squeezed}),true,42)).toEqual(squeezed);
  const useful=resize(defaultLayout(true),[],.18);
  expect(readLayout(JSON.stringify({version:1,tree:useful}),true,42)).toEqual(useful);
});
it('rejects corrupt, duplicated and mode-incompatible layouts',()=>{
  for(const raw of ['invalid','null','{}','{"axis":"x","ratio":0.5,"first":"plots","second":"plots"}'])expect(readLayout(raw,true,42)).toEqual(defaultLayout(true));
  expect(readLayout(JSON.stringify({version:2,tree:defaultLayout(true)}),false,42)).toEqual(defaultLayout(false));
});
it('clamps every divider while retaining all physical panel minimums',()=>{
  for(const path of [[],['first'],['second']] as const)for(const ratio of [-1,2]){
    const next=resize(defaultLayout(true),[...path],ratio,{width:1280,height:800});
    const {tiles,collapsed}=geometry(next,1280,800);
    expect(collapsed).toEqual([]);
    for(const pane of Object.keys(tiles) as Pane[]){expect(tiles[pane]!.width).toBeGreaterThanOrEqual(minimum[pane].x);expect(tiles[pane]!.height).toBeGreaterThanOrEqual(minimum[pane].y);}
    if(path.length)expect(typeof next!=='string'&&next.ratio).toBe(180/1272);
  }
});
it('explicit rails yield space and automatically sized rails restore without changing the tree',()=>{
  const layout=defaultLayout(true),before=JSON.stringify(layout);
  const collapsed=geometry(layout,1280,650,{minimum,collapseOrder:['details','spots','images','plots'],collapsed:['spots','details','images']});
  for(const pane of ['spots','details','images'] as const)expect(collapsed.tiles[pane]!.width).toBe(railSize);
  expect(collapsed.tiles.plots!.width).toBeGreaterThan(1150);
  const row:Layout={axis:'x',ratio:.25,first:'details',second:{axis:'x',ratio:.3,first:'spots',second:{axis:'x',ratio:.5,first:'plots',second:'images'}}};
  const narrow=geometry(row,650,500);expect(narrow.collapsed).toEqual(['details','spots']);
  expect(geometry(row,1280,800).collapsed).toEqual([]);
  expect(JSON.stringify(layout)).toBe(before);
});
it('keeps a usable plot in short vertical arrangements',()=>{
  const stack:Layout={axis:'y',ratio:.25,first:'details',second:{axis:'y',ratio:.3,first:'spots',second:{axis:'y',ratio:.5,first:'plots',second:'images'}}};
  const result=geometry(stack,1024,500);
  expect(result.collapsed).toEqual(['details','spots','images']);
  expect(result.tiles.plots!.height).toBeGreaterThanOrEqual(390);
  for(const pane of result.collapsed)expect(result.tiles[pane]!.height).toBe(railSize);
});
it('automatically rails crowded metadata at 900 px and restores it without saving a collapse', () => {
  const tree: Layout = {axis:'x',ratio:.25,first:'details',second:{axis:'x',ratio:.3,first:'spots',second:{axis:'x',ratio:.5,first:'plots',second:'images'}}};
  const before = JSON.stringify(tree);
  // Use the same options as ReviewDock, including its expand feasibility check.
  const options = {minimum, collapseOrder:['details','spots','images','plots'] as Pane[], collapsed:[]};
  for (const config of [undefined, options]) {
    const narrow = geometry(tree,900,450,config);
    expect(narrow.collapsed).toEqual(['details']);
    expect(narrow.rails.details).toBe('x');
    expect(narrow.tiles.details!.width).toBe(railSize);
    for (const pane of ['spots','plots','images'] as const) expect(narrow.tiles[pane]!.width).toBeGreaterThanOrEqual(minimum[pane].x);
    expect(geometry(tree,1512,800,config).collapsed).toEqual([]);
  }
  expect(JSON.stringify(tree)).toBe(before);
});
it('derives exact Balanced ratios from the measured dock width', () => {
  expect(presetLayout('Balanced',true,1280)).toMatchObject({ratio:180/1272,second:{ratio:1-180/1084}});
  expect(presetLayout('Balanced',true,1512)).toMatchObject({ratio:.14,second:{ratio:1-180/(1504-1504*.14-8)}});
  for (const width of [1280,1512,2560]) {
    const tree = presetLayout('Balanced',true,width);
    expect(readLayout(JSON.stringify({version:3,tree}),true,42,width)).toEqual(tree);
    const {tiles,collapsed} = geometry(tree,width,650,{minimum,collapseOrder:['details','spots','images','plots']});
    expect(collapsed).toEqual([]);
    expect(tiles.plots!.width*tiles.plots!.height/(width*650)).toBeGreaterThan(.70);
  }
});
it('resets splitters to this mode default and custom topologies to one half',()=>{
  expect(defaultRatio(defaultLayout(true),[],true)).toBe(180/1272);
  expect(defaultRatio(defaultLayout(true),['second'],true)).toBe(1-180/1084);
  expect(defaultRatio(defaultLayout(false),['first'],false)).toBe(.58);
  expect(defaultRatio(dock(defaultLayout(true),'images','plots','top'),[],true)).toBe(.5);
  const original=defaultLayout(true);
  expect(equalLayout(original,readLayout(JSON.stringify({tree:original,version:2}),true,42))).toBe(true);
  expect(equalLayout(original,presetLayout('Image focus',true))).toBe(false);
});

it('closes optional panels without losing their saved position or size, and protects the plot', () => {
  const tree = resize(defaultLayout(true), ['first'], .71);
  const before = JSON.stringify(tree);
  expect(readHidden(JSON.stringify({version:3,hidden:['plots','images','images','unknown','spots']}))).toEqual(['images','spots']);
  expect(readHidden('{broken')).toEqual([]);
  expect(visibleTree(tree, ['spots','details','images'])).toBe('plots');
  expect(geometry(visibleTree(tree, ['spots','details','images'])!,1280,650).tiles.plots).toEqual({x:0,y:0,width:1280,height:650});
  expect(JSON.stringify(tree)).toBe(before);
  expect(readLayout(JSON.stringify({version:3,hidden:['spots'],tree}),true,42)).toEqual(tree);
  expect(visibleTree(tree, [])).toEqual(tree);
});
it('resizes the visible split while retaining every hidden split and panel', () => {
  const tree = defaultLayout(true);
  const resized = resizeVisible(tree, ['spots'], [], .23);
  expect(typeof resized !== 'string' && resized.ratio).toBe(.23);
  expect(typeof resized !== 'string' && resized.first).toEqual(typeof tree !== 'string' && tree.first);
  const right = resizeVisible(tree, ['spots','details'], [], .68);
  expect(typeof right !== 'string' && right.ratio).toBe(180/1272);
  expect(typeof right !== 'string' && right.second).toMatchObject({ratio:.68});
  const moved = dock(right, 'images', 'plots', 'bottom');
  expect(visibleTree(moved, ['plots','images'])).toEqual(typeof tree !== 'string' && tree.first);
});

it.each([1280,1512,2560])('caps default rails and reserves plot width at %s px', width => {
  const {tiles}=geometry(defaultLayout(true,42,width),width,650);
  expect(tiles.plots!.width/width).toBeGreaterThan(.70);
  for(const pane of ['spots','details','images'] as const){
    expect(tiles[pane]!.width).toBeGreaterThanOrEqual(180);
    expect(tiles[pane]!.width).toBeLessThanOrEqual(241); // Split rounding is at most 1 px.
  }
  const custom=resize(defaultLayout(true),[],.25);
  expect(readLayout(JSON.stringify({version:3,tree:custom}),true,42,width)).toEqual(custom);
});
