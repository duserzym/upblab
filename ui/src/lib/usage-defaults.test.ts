import {expect,it,vi,beforeEach} from 'vitest';
import {availableAxis,readUsage,usageDefaults} from './usage-defaults';
import {defaultDocked,readDocked,workspaceGeometry,treeMinimum,orientPlots,workspaceRatio,type PanelId} from './docked-workspace';
import {dock,geometry,resize,readLayout,defaultLayout} from './review-layout';
const ids:PanelId[]=['concordia','ranked'];
it('round trips moved layouts, bounded ratios and every usage field',()=>{
  const original=defaultDocked(true,ids,1440);
  const moved={...original,tree:dock(original.tree,'table','ranked','bottom'),stacked:true};
  expect(readDocked(JSON.stringify(moved),true,ids,1440)).toEqual(moved);
  const prefs={version:1,rankedAxis:'207Pb/235U date',sort:'oldest',timsView:'samples',ratios:true,diagram:'tw'};
  expect(readUsage(JSON.stringify(prefs))).toEqual(prefs);
});
it('migrates older and unknown versions by field, preserving compatible values',()=>{
  for(const version of [undefined,0,7]){
    expect(readUsage(JSON.stringify({version,sort:'oldest',ratios:'bad',timsView:'samples',rankedAxis:4}))).toEqual({...usageDefaults(),sort:'oldest',timsView:'samples'});
    const l=readDocked(JSON.stringify({...defaultDocked(true,ids),version,table:233,split:'bad'}),true,ids);
    expect(l.table).toBe(233/600);expect(l.split).toBe(.55);
  }
});
it('repairs missing, duplicate, renamed and extra panels while retaining valid fields',()=>{
  const read=readDocked(JSON.stringify({version:1,stacked:true,right:333,tree:{axis:'x',ratio:.42,first:'individualResults',second:{axis:'y',ratio:.6,first:'ranked',second:'removed'}}}),true,ids);
  const leaves=(v:typeof read.tree):string[]=>typeof v==='string'?[v]:[...leaves(v.first),...leaves(v.second)];
  expect(leaves(read.tree).sort()).toEqual(['left',...ids,'right','table'].sort());expect(read.right).toBe(333/1280);expect(read.stacked).toBe(true);
  const duplicates=readDocked('{"tree":{"axis":"x","ratio":0.5,"first":"table","second":"table"}}',true,ids);
  expect(new Set(leaves(duplicates.tree)).size).toBe(5);
  const hidden=workspaceGeometry({...defaultDocked(true,ids),hidden:ids},1200,580,true,ids);
  expect(hidden.tiles.concordia).toBeDefined();expect(hidden.tiles.ranked).toBeUndefined();
});
it.each(['{','null','[]','"broken"'])('uses safe defaults for corrupt JSON %s',raw=>{
  expect(readUsage(raw)).toEqual(usageDefaults());expect(readDocked(raw,true,ids)).toEqual(defaultDocked(true,ids));
});
it('retains the preferred axis when another dataset needs a temporary fallback',()=>{
  const preference='207Pb/235U date';expect(availableAxis(preference,[{key:'206Pb/238U date'}])).toBe('206Pb/238U date');
  expect(availableAxis(preference,[{key:preference}])).toBe(preference);expect(availableAxis(preference,[])).toBe(preference);
});
it('places Individual results below Ranked dates and right of Fraction details by default',()=>{
  const compileIds:PanelId[]=['concordia','ranked','density'];
  const compact=workspaceGeometry(defaultDocked(false,compileIds,1280),1200,500,false,compileIds);
  expect(compact.rails.table).toBeUndefined();expect(compact.tiles.table!.height).toBeGreaterThanOrEqual(180);
  for(const id of compileIds)expect(compact.tiles[id]!.height).toBeGreaterThanOrEqual(215);
  for(const [width,height] of [[1200,580],[1360,680]]){
    const geo=workspaceGeometry(defaultDocked(true,ids,width),width,height,true,ids),t=geo.tiles;
    expect(geo.collapsed).toEqual([]);expect(t.table!.x).toBeGreaterThan(t.right!.x);expect(t.table!.y).toBeGreaterThan(t.ranked!.y);
  }
});
it('clamps a large-window layout and reflows an impossible topology without overwriting it',()=>{
  const l=defaultDocked(true,ids,2400);l.tree=dock(dock(l.tree,'ranked','concordia','bottom'),'table','ranked','bottom');
  expect(treeMinimum(l.tree,'y')).toBeGreaterThan(580);
  const snapshot=JSON.stringify(l);
  const geo=workspaceGeometry(l,1200,580,true,ids);
  expect(geo.collapsed).toEqual([]);
  for(const r of Object.values(geo.tiles)){expect(r.x).toBeGreaterThanOrEqual(0);expect(r.y).toBeGreaterThanOrEqual(0);expect(r.x+r.width).toBeLessThanOrEqual(1200);expect(r.y+r.height).toBeLessThanOrEqual(580);}
  expect(JSON.stringify(l)).toBe(snapshot);
  const hugeRatio={...l,tree:resize(l.tree,[],.98)};expect(workspaceGeometry(hugeRatio,1200,580,true,ids).tiles.concordia!.width).toBeGreaterThanOrEqual(300);
});
it.each([[1420,700],[1260,600]])('reflows the browser regression tree lower right at %s × %s and restores it when enlarged', (width,height)=>{
  const layout=defaultDocked(true,ids,1920);
  for(const [source,target] of [['table','concordia'],['concordia','ranked'],['table','concordia']] as [PanelId,PanelId][]) layout.tree=dock(layout.tree,source,target,'bottom');
  const saved=JSON.stringify(layout),large=workspaceGeometry(layout,1900,1000,true,ids);
  expect(large.reflowed).toBe(false);expect(large.tree).toEqual(layout.tree);
  const fitted=workspaceGeometry(layout,width,height,true,ids),tiles=fitted.tiles;
  expect(fitted.reflowed).toBe(true);expect(fitted.tree).toEqual(defaultDocked(true,ids).tree);
  expect(fitted.collapsed).toEqual([]);
  expect(tiles.table!.x).toBeGreaterThanOrEqual(tiles.right!.x+tiles.right!.width);
  expect(tiles.table!.y).toBe(tiles.right!.y);
  expect(tiles.table!.y).toBeGreaterThanOrEqual(tiles.ranked!.y+tiles.ranked!.height);
  for(const tile of Object.values(tiles)) { expect(tile.x+tile.width).toBeLessThanOrEqual(width);expect(tile.y+tile.height).toBeLessThanOrEqual(height); }
  expect(JSON.stringify(layout)).toBe(saved);
  expect(workspaceGeometry(layout,1900,1000,true,ids).tree).toEqual(large.tree);
});
it('reads legacy LA trees and versioned trees with the current LA default unchanged',()=>{
  for(const images of [true,false]){
    const original=defaultLayout(images);expect(readLayout(JSON.stringify({version:1,tree:original}),images,42)).toEqual(original);
    const geo=geometry(original,1200,580);for(const r of Object.values(geo.tiles))expect(r.x+r.width).toBeLessThanOrEqual(1200);
  }
});

it('restores laptop layouts as proportions and tiles every monitor without changing saved settings',()=>{
  for(const tims of [true,false]){
    const plots:PanelId[]=tims?ids:['concordia','ranked','density'];
    const original=defaultDocked(tims,plots,1440);
    original.tree=resize(original.tree,[],.24);
    const raw=JSON.stringify({...original,left:192,right:260,table:170});
    for(const [width,height] of [[1280,800],[1440,900],[1512,982],[1920,1080],[2560,1440],[3440,1440]]){
      const layout=readDocked(raw,tims,plots,width);
      expect(layout.tree).toEqual(original.tree);
      expect([layout.left,layout.right,layout.table]).toEqual([192/1280,260/1280,170/600]);
      const saved=JSON.stringify(layout),geo=workspaceGeometry(layout,width,height,tims,plots);
      const tiles=Object.values(geo.tiles);
      expect(tiles).toHaveLength(plots.length+3);
      expect(geo.collapsed).toEqual([]);
      expect(Math.min(...tiles.map(r=>r.x))).toBe(0);
      expect(Math.max(...tiles.map(r=>r.x+r.width))).toBe(width);
      expect(Math.max(...tiles.map(r=>r.y+r.height))).toBe(height);
      for(const r of tiles){expect(r.width).toBeGreaterThan(0);expect(r.height).toBeGreaterThan(0);}
      expect(JSON.stringify(layout)).toBe(saved);
      expect(readDocked(saved,tims,plots,width)).toEqual(layout);
      expect(defaultDocked(tims,plots,width).tree).toEqual(defaultDocked(tims,plots,1440).tree);
    }
  }
});

vi.mock('./settings.svelte',()=>({settings:{viewerWorkspaces:{} as Record<string,string>,update:vi.fn(async function(this:{viewerWorkspaces:Record<string,string>},patch:{viewerWorkspaces:Record<string,string>}){Object.assign(this,patch);})}}));
const fakeIdentity=vi.hoisted(()=>({target:{server:'invented-server'},account:{id:'one'} as {id:string}|null}));
vi.mock('./identity.svelte',()=>({identity:fakeIdentity}));
import {settings} from './settings.svelte';
import {usageRead,usageSave} from './usage-settings.svelte';
import {viewerRead,viewerSave,viewerScope} from './viewer-settings.svelte';
beforeEach(()=>{settings.viewerWorkspaces={};fakeIdentity.account={id:'one'};fakeIdentity.target={server:'invented-server'};});
it('isolates signed-in accounts, servers and local-user defaults through user switches',async()=>{
  await usageSave('review-tims',{timsView:'samples',sort:'oldest'});await viewerSave('review-tims',JSON.stringify(defaultDocked(true,ids)));
  const one=viewerScope('review-tims');fakeIdentity.account={id:'two'};
  expect(usageRead('review-tims')).toEqual(usageDefaults());expect(viewerRead('review-tims')).toBeUndefined();await usageSave('review-tims',{ratios:true});
  fakeIdentity.account=null;expect(usageRead('review-tims').ratios).toBe(false);await usageSave('review-tims',{diagram:'tw'});
  fakeIdentity.account={id:'one'};expect(viewerScope('review-tims')).toBe(one);expect(usageRead('review-tims').sort).toBe('oldest');expect(usageRead('review-tims').ratios).toBe(false);
  fakeIdentity.target={server:'other'};expect(usageRead('review-tims')).toEqual(usageDefaults());
});

it('stacks contiguous plots while retaining moved panel positions and default reset ratios',()=>{
  const baseline=defaultDocked(true,ids).tree;
  expect(workspaceRatio(baseline,[],true,ids)).toBe(.2);
  const moved=dock(baseline,'table','concordia','right');
  expect(orientPlots(moved,ids,true)).toEqual(moved);
  const stacked=orientPlots(baseline,ids,true);
  expect(stacked).not.toEqual(baseline);expect(orientPlots(stacked,ids,false)).toEqual(baseline);
});

it.each([[1000,390],[1000,430],[1000,480],[1260,630]])('keeps all three Compile charts above their readable minimum at %s × %s', (width,height)=>{
  const plots:PanelId[]=['concordia','ranked','density'];
  const layout=defaultDocked(false,plots,1024),saved=JSON.stringify(layout);
  const result=workspaceGeometry(layout,width,height,false,plots);
  for(const id of plots){
    expect(result.rails[id]).toBeUndefined();
    expect(result.tiles[id]!.height).toBeGreaterThanOrEqual(id==='concordia'?240:230);
    expect(result.tiles[id]!.width).toBeGreaterThanOrEqual(id==='concordia'?300:id==='ranked'?240:220);
  }
  for(const tile of Object.values(result.tiles)){
    expect(tile.x+tile.width).toBeLessThanOrEqual(width);
    expect(tile.y+tile.height).toBeLessThanOrEqual(height);
  }
  expect(JSON.stringify(layout)).toBe(saved);
});
