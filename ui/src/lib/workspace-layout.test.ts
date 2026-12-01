import {expect,it} from 'vitest';
import {defaultWorkspace,parseWorkspace,resizeWorkspace,viewerKey} from './workspace-layout';
import {panBounds,zoomBounds} from '../components/review/plot-viewport';
it('round trips bounded layout, ignores corrupt settings and scopes per account/server/viewer',()=>{
  const initial=defaultWorkspace(1440),changed=resizeWorkspace({...initial,leftCollapsed:true},'left',999);
  expect(parseWorkspace(JSON.stringify(changed))).toEqual({...changed,left:360});
  expect(parseWorkspace('{')).toEqual(defaultWorkspace());expect(parseWorkspace('null')).toEqual(defaultWorkspace());
  expect(parseWorkspace('{"split":-4,"right":"oops"}').split).toBe(.2);
  expect(resizeWorkspace(initial,'table',NaN)).toBe(initial);
  expect(defaultWorkspace(1024).leftCollapsed).toBe(true);
  expect(new Set([viewerKey('a','one','review'),viewerKey('b','one','review'),viewerKey('a','two','review'),viewerKey('a','one','compile')]).size).toBe(4);
});
it('zooms about the cursor, preserves axis choice and reverses pan',()=>{
  const b={x:[0,100] as [number,number],y:[10,20] as [number,number]};
  expect(zoomBounds(b,.5,[.2,.5])).toEqual({x:[10,60],y:[12.5,17.5]});
  expect(zoomBounds(b,2,[.5,.5],'x').y).toBe(b.y);
  expect(panBounds(panBounds(b,.3,-.2),-.3,.2)).toEqual(b);
  expect(zoomBounds(b,NaN,[.5,.5])).toEqual(b);
});

import {panelVisibility,visiblePlots} from './workspace-layout';
it('hides and restores panels but protects the last plot, including corrupt persisted visibility',()=>{
  const plots=['concordia','ranked','density'];let layout=defaultWorkspace();
  for(const id of ['left','right','table','concordia','ranked'])layout=panelVisibility(layout,id,plots);
  expect(layout.hidden).toHaveLength(5);expect(visiblePlots(layout,plots)).toEqual(['density']);
  expect(panelVisibility(layout,'density',plots)).toBe(layout);
  layout=panelVisibility(layout,'ranked',plots);expect(visiblePlots(layout,plots)).toEqual(['ranked','density']);
  expect(parseWorkspace(JSON.stringify(layout)).hidden).toEqual(layout.hidden);
  expect(visiblePlots({...layout,hidden:plots},plots)).toEqual(['concordia']);
  expect(defaultWorkspace().hidden).toEqual([]);
});
