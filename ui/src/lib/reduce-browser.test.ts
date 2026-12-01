import {expect,it} from 'vitest';
import {emptyReduceFilters,filterReduction,reductionGroups,reducePreferences,laserRecord,timsRecord,type ReduceRecord} from './reduce-browser';
import type {RunSummary} from './tims-reduction-api';
const records:ReduceRecord[]=Array.from({length:5000},(_,i)=>({id:`record-${i}`,name:`Demo ${i}`,method:i%2?'la':'tims',samples:[`Sample ${i%4}`,'Shared'],sampleCount:2,projects:[`Project ${i%3}`],locations:['Invented locality'],instrument:i%2?'A':'B',reference:'RM demo',analyst:'Demo analyst',acquired:`2026-11-${String(1+i%28).padStart(2,'0')}`,reduced:'',status:i%2?'current':'raw only',count:i,countLabel:'spots',accepted:null,rejected:null}));
it('filters thousands of records without network calls, including inclusive dates and unknown dates',()=>{
 const f=emptyReduceFilters();f.q='locality';f.sample='Sample 1';f.project='Project 1';f.instrument='A';f.status='current';f.from='2026-11-02';f.to='2026-11-02';
 const filtered=filterReduction(records,f);expect(filtered.length).toBeGreaterThan(0);expect(filtered.every(r=>r.samples.includes(f.sample)&&r.projects.includes(f.project)&&r.instrument==='A'&&r.acquired==='2026-11-02')).toBe(true);
 expect(filterReduction([{...records[0],acquired:''}],{...emptyReduceFilters(),from:'2026-01-01'})).toEqual([]);
});
it('sorts and groups shared records without changing unique identities',()=>{
 const f=emptyReduceFilters();f.sort='count';expect(filterReduction(records,f)[0].count).toBe(4999);
 f.sort='oldest';expect(filterReduction(records,f)[0].acquired).toBe('2026-11-01');
 f.sort='name';const names=filterReduction(records,f).map(r=>r.name);expect(names).toEqual([...names].sort((a,b)=>a.localeCompare(b)));
 expect(reductionGroups(records,'sample').find(g=>g.label==='Shared')?.records).toHaveLength(5000);
 for(const group of ['none','project','sample','month'])expect(new Set(reductionGroups(records,group).flatMap(g=>g.records.map(r=>r.id))).size).toBe(5000);
});
it('uses actual stored context and does not invent acceptance or analyst attribution',()=>{
 const context={samples:{count:10,items:[{id:'s',name:'Sample demo',project:'Project demo',locality:'Invented',latitude:'0.000000',longitude:'0.000000'}]},references:{count:1,items:[{role:'primary_standard',name:'RM demo'}]}};
 const la=laserRecord({session:{id:'a',session_key:'Demo',started_at:null,acquisition_count:2,material:'zircon',reduction_context:context},runs:0,preferred:null,latest:null});expect(la.samples).toEqual(['Sample demo']);expect(la.locations[0]).toContain('0.000000');expect(la.accepted).toBeNull();expect(la.reference).toContain('Primary: RM demo');
 const run={id:'run',analysis_date:null,instrument:'',fraction_count:3,samples:{count:0,items:[]},current_revision_count:1,draft_revision_count:1,stale_revision_count:1} as unknown as RunSummary;
 expect(timsRecord(run).status).toBe('stale');expect(timsRecord(run).analyst).toBe('');
 expect(reducePreferences('{')).toEqual({view:'lanes',density:'cards'});expect(reducePreferences('{"view":"grid","density":"compact"}')).toEqual({view:'grid',density:'compact'});
});
