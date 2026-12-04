import { expect, it } from 'vitest';
import { grainStyle, grainMarks, sourceGrain, linkedGrainSources, grainLegend, linkGrain, readColour, writeColour, readCompileRecall, restoreCompileSelection } from './grain-colour';
import { grainTraceSpots, grainTraceFractions } from './grain-trace';
import { normalise } from './review-data';
import { ratioMarks } from '../components/review/plot-data';
import { styleDatasetMarks, datasetRef } from './compilation';
import { timsFraction } from '../../tests/fixtures/review';
const row=(id:string|null,label='G1')=>normalise({grain_id:id,grain_label:label,mount_id:'mount',mount_label:'Synthetic mount',acquisition_id:`a-${id}`,label:'Synthetic spot','207Pb/235U':.72,'206Pb/238U':.09,'207Pb/235U_2e':.01,'206Pb/238U_2e':.001,err_corr:.6});
const source=timsFraction.sources[0];
it('assigns the same grain style across subsets, order, reload and duplicate labels',()=>{
 const ids=Array.from({length:30},(_,i)=>`synthetic-grain-${i}`);
 const original=new Map(ids.map(id=>[id,grainStyle(id)]));
 for(const id of [...ids].reverse().slice(0,17))expect(grainStyle(id)).toEqual(original.get(id));
 expect(new Set(ids.map(id=>JSON.stringify(grainStyle(id)))).size).toBeGreaterThan(24);
 expect(grainStyle('synthetic-grain-1')).not.toEqual(grainStyle('synthetic-grain-2'));
 expect(grainStyle(null).ink).toBe('#888888');
});
it('resolves direct registered grain and registered spot links, ignoring retired sources',()=>{
 expect(sourceGrain([source])?.id).toBe('grain-1');
 const spot=row('spot-grain');spot.spotId='registered-spot';
 expect(sourceGrain([{...source,grain_id:null,spot_id:'registered-spot'}],new Map([['registered-spot',spot]]))?.id).toBe('spot-grain');
 expect(sourceGrain([{...source,retired_at:'2026-12-01'}])).toBeNull();
});
it('resolves a loose grain only through its registered later grain',()=>{
 const looseSource={...source,grain_id:null,spot_id:null,loose_grain_id:'loose'};
 const grain={id:'later-grain',label:'G2',mount_id:'mount'};
 expect(sourceGrain([looseSource],new Map(),new Map([['loose',{id:'loose',grain}]]))).toEqual(grain);
 expect(sourceGrain([looseSource])).toBeNull();
});
it('never matches label text, atlas ids or unrelated/mixed sources',()=>{
 expect(sourceGrain([{...source,grain_id:null,spot_id:null}])).toBeNull();
 expect(sourceGrain([source,{...source,grain_id:'other'}])).toBeNull();
 expect(sourceGrain([source,{...source,grain_id:null,loose_grain_id:'unresolved'}])).toBeNull();
 expect(sourceGrain([source,{...source}])?.id).toBe(source.grain_id);
});
it('sorts labels naturally, counts unique registered identities and names missing links',()=>{
 const legend=grainLegend([row('g10','G10'),row('g2','G2'),row('g2','G2'),row(null)]);
 expect(legend.map(e=>e.label)).toEqual(['Synthetic mount / G2','Synthetic mount / G10','No grain link']);
 expect(legend.map(e=>e.count)).toEqual([2,1,1]);
 expect(grainLegend([row('a'),row('b')])).toHaveLength(2);
 expect(linkGrain(row('old'),null).grainId).toBeNull();
});
it('applies identical final renderer ink, marker and outline to LA and TIMS ellipse/ranked marks',()=>{
 const la=row('same'),tims={...row('same'),key:'tims'};
 const dataset={ref:datasetRef('laicpms_session','test','Synthetic'),rows:[la,tims],basis:{}};
 const scientific=ratioMarks([la,tims],'wetherill');
 const final=grainMarks(styleDatasetMarks(scientific,[dataset]));
 expect(final[0].ellipse).toBe(scientific[0].ellipse);
 for(const m of final)expect({ink:m.ink,marker:m.marker,dash:m.dash,strokeWidth:m.strokeWidth}).toEqual(grainStyle('same'));
 expect(grainMarks([{spot:tims,point:[1,550],path:[[1,549],[1,551]]}])[0]).toMatchObject(grainStyle('same'));
});
it('preserves explicitly rejected grey marks while retaining the grain outline',()=>{
 const spot=row('same');spot.date={value:550,two_sigma:1,passes:false,method:'206Pb/238U'};
 expect(grainMarks([{spot,ink:'#888888'}])[0]).toMatchObject({ink:'#888888',dash:grainStyle('same').dash});
});
it('preserves engine exclusion crosses and dashed uncertainty bars under Grain colouring',()=>{
 const spot=row('same');
 const path:[number,number][]=[[1,549],[1,551]];
 const mark=grainMarks([{spot,point:[1,550],path,marker:'cross',dash:[4,3],opacity:.72}])[0];
 expect(mark).toMatchObject({ink:grainStyle('same').ink,marker:'cross',dash:[4,3],opacity:.72});
 expect(mark.path).toBe(path);
});
it('shares registered loose/spot links with trace without fabricating atlas-only identities',()=>{
 const spot=row('later-grain');spot.spotId='registered-spot';
 const loose={id:'loose',grain:{id:'later-grain',label:'G2',mount_id:'mount'}};
 const sources=[{...source,grain_id:null,spot_id:null,mount_id:null,loose_grain_id:'loose'}];
 const resolved=linkedGrainSources(sources,new Map(),new Map([['loose',loose]]));
 expect(sourceGrain(resolved,new Map(),new Map([['loose',loose]]))?.id).toBe(spot.grainId);
 expect(grainTraceSpots(resolved[0],[spot])).toEqual([spot]);
 expect(grainTraceFractions(resolved[0],[{...timsFraction,sources:[{...source,grain_id:'later-grain',mount_id:'mount'}]}])).toHaveLength(1);
 expect(sources[0].grain_id).toBeNull();
 const spotOnly={...source,grain_id:null,spot_id:spot.spotId};
 expect(linkedGrainSources([spotOnly],new Map([[spot.spotId,spot]]),new Map())[0].grain_id).toBe(spot.grainId);
 const atlasOnly={...source,grain_id:null,spot_id:null};
 expect(linkedGrainSources([atlasOnly],new Map(),new Map())[0]).toBe(atlasOnly);
 expect(linkedGrainSources([{...sources[0],retired_at:'2026-12-01'}],new Map(),new Map([['loose',loose]]))[0].grain_id).toBeNull();
});
it('validates versioned colour settings with a backward compatible fallback',()=>{
 for(const mode of ['default','grain'] as const)expect(readColour(writeColour(mode))).toBe(mode);
 for(const value of [undefined,'invalid','null','"grain"','{"version":2,"mode":"grain"}','{"version":1,"mode":"unknown"}'])expect(readColour(value)).toBe('default');
});
it('validates and bounds saved selection ids without storing analysis values',()=>{
 expect(readCompileRecall('{"version":1,"samples":["s","s",4],"included":["laicpms_session:a"],"selected":"a"}')).toEqual({version:1,samples:['s'],included:['laicpms_session:a'],selected:'a'});
 expect(readCompileRecall('{"version":2,"samples":["s"]}').samples).toEqual([]);
 expect(readCompileRecall(JSON.stringify({version:1,samples:Array.from({length:100},(_,i)=>`s${i}`),included:[],selected:{}})).samples).toHaveLength(50);
});

it('retains pending later-page/history source ids and selection across first-page restoration',()=>{
 const saved={version:1 as const,samples:['s'],included:['laicpms_session:first','tims_date_revision:later-history'],selected:'later-row'};
 const partial=restoreCompileSelection(saved,['laicpms_session:first']);
 expect(partial).toEqual({included:saved.included,selected:'later-row',pending:['tims_date_revision:later-history']});
 const restarted=readCompileRecall(JSON.stringify({...saved,...partial}));
 expect(restoreCompileSelection(restarted,saved.included).pending).toEqual([]);expect(restarted.selected).toBe('later-row');
});

it('retains stored mount labels from explicitly linked spots without borrowing another mount name',()=>{
 const spot=row('spot-grain');spot.spotId='registered-spot';
 const linked={...source,mount_id:spot.mountId,grain_id:spot.grainId,spot_id:spot.spotId,mount_label:null};
 expect(sourceGrain([linked],new Map([[spot.spotId,spot]]))?.mount_label).toBe('Synthetic mount');
 expect(sourceGrain([{...linked,mount_id:'different'}],new Map([[spot.spotId,spot]]))?.mount_label).toBeNull();
});

it('keeps registration UUIDs out of every shared grain legend',()=>{
 const spot=row('11111111-2222-4333-8444-555555555555');spot.mountLabel=null;spot.mountId='99999999-2222-4333-8444-555555555555';spot.grainLabel=null;
 expect(grainLegend([spot])[0].label).toBe('mount not loaded / grain not loaded');
});
