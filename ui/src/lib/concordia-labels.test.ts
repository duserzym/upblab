import { describe, expect, it } from 'vitest';
import { concordia, EARTH_AGE, visibleConcordiaAges, type ConcordiaMode, type Point } from './concordia';
import { boxesOverlap, labelDensity, prepareConcordiaLabelCurve, layoutConcordiaLabels, segmentIntersectsBox, type LabelBox } from './concordia-labels';

function scene(mode: ConcordiaMode, width: number, height: number, zoom = false, pan = 0) {
  const young = concordia(zoom ? 600e6 : mode === 'tw' ? 100e6 : 0, mode), old = concordia(zoom ? 625e6 : EARTH_AGE, mode);
  const x: Point = zoom ? [Math.min(young[0], old[0]), Math.max(young[0], old[0])] : [0, Math.max(young[0], old[0]) * 1.08];
  const y: Point = zoom ? [young[1], old[1]] : [0, old[1] * 1.08];
  const dx=(x[1]-x[0])*pan, dy=(y[1]-y[0])*pan;
  x[0]+=dx; x[1]+=dx; y[0]+=dy; y[1]+=dy;
  const ages = visibleConcordiaAges(x, y, mode) ?? [0,0] as Point;
  const area = {left:80, top:15, right:80+width, bottom:15+height};
  const toScreen = (p: Point): Point => [area.left + (p[0]-x[0])/(x[1]-x[0])*width, area.bottom - (p[1]-y[0])/(y[1]-y[0])*height];
  const curve = ages[0] === ages[1] ? [] : Array.from({length:2401}, (_, i)=>toScreen(concordia(ages[0]+(ages[1]-ages[0])*i/2400,mode)));
  return {mode, ages, area, toScreen, curve, geometry:prepareConcordiaLabelCurve(curve,area), measure:(s:string)=>s.length*7.5, height:16};
}

function verify(s: ReturnType<typeof scene>, avoid: LabelBox[] = []) {
  const labels = layoutConcordiaLabels({...s,avoid});
  for (const [i, a] of labels.entries()) {
    expect(a.box.left).toBeGreaterThanOrEqual(s.area.left+6);
    expect(a.box.right).toBeLessThanOrEqual(s.area.right-6);
    expect(a.box.top).toBeGreaterThanOrEqual(s.area.top+6);
    expect(a.box.bottom).toBeLessThanOrEqual(s.area.bottom-6);
    for (const b of labels.slice(i+1)) expect(boxesOverlap(a.box,b.box)).toBe(false);
    for (const b of avoid) expect(boxesOverlap(a.box,b)).toBe(false);
    for (let j=1;j<s.curve.length;j++) expect(segmentIntersectsBox(s.curve[j-1],s.curve[j],a.box)).toBe(false);
  }
  expect(layoutConcordiaLabels({...s,avoid})).toEqual(labels);
  return labels;
}

describe('screen-space concordia age labels',()=>{
  for (const [name,mode,width,height,zoom] of [
    ['Earth-age Wetherill','wetherill',700,460,false],
    ['600–625 Ma Wetherill','wetherill',700,460,true],
    ['Earth-age Tera-Wasserburg','tw',700,460,false],
    ['360 px Wetherill','wetherill',360,270,false],
    ['600–625 Ma Tera-Wasserburg','tw',700,460,true],
  ] as const) it(name,()=>{
    const labels=verify(scene(mode,width,height,zoom));
    expect(labels.length).toBeGreaterThanOrEqual(3);
    expect(new Set(labels.map(l=>l.label)).size).toBe(labels.length);
    const regular=labels.filter(l=>l.age!==EARTH_AGE);
    if(regular.length>1){const step=(regular[1].age-regular[0].age)/1e6;const mantissa=step/10**Math.floor(Math.log10(step));expect([1,2,5]).toContain(mantissa);}
  });

  it('reduces data overlap and keeps a useful scale around a reserved label box',()=>{
    const s=scene('wetherill',850,500);
    const original=verify(s), middle=original.find(l=>l.age>1e9 && l.age<4e9)!;
    expect(middle).toBeDefined();
    const density=labelDensity(s.area,[middle.box]);
    const moved=layoutConcordiaLabels({...s,density}).find(l=>l.age===middle.age);
    expect(moved).toBeDefined();
    expect(density(moved!.box)).toBeLessThan(density(middle.box));
    const avoided=verify(s,[middle.box]);
    expect(avoided.length).toBeGreaterThanOrEqual(original.length-1);
    for(const label of avoided)expect(boxesOverlap(label.box,middle.box)).toBe(false);
  });

  it('drops labels rather than leaking into axes or a plot edge',()=>{
    const s=scene('wetherill',80,40);
    expect(verify(s).length).toBeLessThan(3);
    const full=scene('wetherill',700,460);
    expect(layoutConcordiaLabels({...full,avoid:[full.area]})).toEqual([]);
  });

  it('keeps labels clear through zoom, pan and resize',()=>{
    for(const mode of ['wetherill','tw'] as const) for(const width of [160,280,500,1024]) for(const zoom of [false,true]) for(const pan of [-.15,0,.15]) verify(scene(mode,width,Math.max(100,width/2),zoom,pan));
  });

  it('counts large offscreen ellipses without expanding them into every label query',()=>{
    const area={left:0,top:0,right:400,bottom:300};
    const count=labelDensity(area,[{left:-1e12,top:-1e12,right:1e12,bottom:1e12},...Array.from({length:5000},()=>({left:200,top:100,right:220,bottom:120}))]);
    expect(count({left:10,top:10,right:30,bottom:30})).toBeGreaterThan(0);
    expect(count({left:200,top:100,right:220,bottom:120})).toBeGreaterThan(count({left:10,top:10,right:30,bottom:30})*1000);
  });
});

it('retains a useful age scale at narrow Review and Compile widths',()=>{
 for(const width of [260,360,500,600,700,900])for(const zoom of [false,true]){
  const labels=verify(scene('wetherill',width,300,zoom));
  expect(labels.length).toBeGreaterThanOrEqual(2);
 }
});

it('uses a consistent clear side along an empty curve',()=>{
 const labels=verify(scene('wetherill',850,500)).filter(l=>l.age>1e9&&l.age<4e9);
 expect(labels.length).toBeGreaterThan(1);expect(new Set(labels.map(l=>l.side)).size).toBe(1);
});
