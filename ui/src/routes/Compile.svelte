<script lang="ts">
  import { fitHeader } from '../lib/fit-chrome';
  import { CompileLabels } from '../lib/compile-labels';
  import { rememberedSourceRefs, sourceMetadata, otherLaserNotes, compileFitKeys, readTimsGrains, writeTimsGrains, timsDatedView, timsViewCounts, compileViewRows, linkedLaserFilterNotes, markLinkedLaserFilters, visibleGrainStyles, labelCompileRows } from '../lib/compile-view';
  import ColourControl from '../components/review/ColourControl.svelte';
  import { GRAIN_COLOUR, grainMarks, readColour, readCompileRecall, restoreCompileSelection } from '../lib/grain-colour';
  import { sampleGrainLinks, grainLinkIndex, linkedRows, type GrainLinks } from '../lib/grain-links-api';
  import MethodIcon from '../components/ui/MethodIcon.svelte';
  import Facts from '../components/ui/Facts.svelte';
  import { displayDate } from '../lib/display-date';
  import WrappingName from '../components/ui/WrappingName.svelte';
  import { commonPbRun } from '../lib/common-pb-api';
  import { readCommonPb,formatCommonPb,commonPbIdentity } from '../lib/common-pb';
  import { setContext, untrack, type Snippet } from 'svelte';
  import { isDesktop } from '../lib/platform';
  import { identity } from '../lib/identity.svelte';
  import { settings } from '../lib/settings.svelte';
  import { shell } from '../lib/shell.svelte';
  import { oversight, WriteError } from '../lib/oversight.svelte';
  import { ReplyScope } from '../lib/tims-requests';
  import { resultPage } from '../lib/review-results-api';
  import { dateDetails, reduction } from '../lib/tims-reduction-api';
  import { viewerRead, viewerSave, viewerScope } from '../lib/viewer-settings.svelte';
  import { listCompilations,getCompilation,createCompilation,editCompilation,archiveCompilation,localCompilations,saveLocal,sampleLaser,sampleTims,withTimsRuns,mergeDatasets,reductionUnavailable,readTimsBasis } from '../lib/compilation-api';
  import { groupDatasets,styleDatasetGroups,datasetGroupId,basisDifferences,basisFields,basisValue,basisWarnings,datasetRef,levelRows,usesStoredUncertainty,styleDatasetMarks,buildSpec,parseSpec,newSpec,compilationCsv,accepted,type Dataset,type DatasetRef,type CompilationRecord,type CompilationSpec } from '../lib/compilation';
  import {timsSpot} from '../lib/tims-review';
  import type { ConcordiaMode } from '../lib/concordia';
  import PlotWorkspace from '../components/workspace/PlotWorkspace.svelte';
  import ConcordiaPlot from '../components/review/ConcordiaPlot.svelte';
  import RankedDates from '../components/workspace/RankedDates.svelte';
  import DistributionPlot from '../components/workspace/DistributionPlot.svelte';
  import ResultsTable from '../components/workspace/ResultsTable.svelte';
  import DatasetSymbol from '../components/workspace/DatasetSymbol.svelte';
  import SegmentedControl from '../components/ui/SegmentedControl.svelte';
  import { PLOT_VISIBILITY } from '../components/review/plot-visibility';
  let {active}:{active:boolean}=$props();
  let compilationActions=$state<HTMLDetailsElement>();
  let compilationPicker=$state<HTMLButtonElement>();
  let pickerOpen=$state(false);
  $effect(()=>{if(!active)pickerOpen=false;});
  setContext(GRAIN_COLOUR, {mode:()=>timsGrains?'grain':readColour(viewerRead('plot-colour')),styles:()=>timsGrains?grainStyles:new Map(),fitKey:()=>JSON.stringify([timsGrains,otherSpots,shown.map(row=>row.key),[...filterNotes]]),fitKeys:()=>timsGrains?fitKeys:undefined});
  setContext('upbstudio.review-visible',()=>active);
  setContext(PLOT_VISIBILITY,{hidden:()=>new Set(),samples:()=>undefined});
  let labels=new CompileLabels(),mountNames=$state<Record<string,string>>({}),labelsBusy=$state(false),runDatesBusy=$state(false),runDatePages=$state<Record<string,string|null>>({});
  const otherSpots=$derived(readTimsGrains(viewerRead('compile-other-grain-spots')));
  const timsGrains=$derived(readTimsGrains(viewerRead('compile-tims-grains')));
  let grainLinks=$state<Record<string,GrainLinks>>({}), linksBusy=$state(false), restoring=false, restoreTicket=0;
  let datasets=$state<Dataset[]>([]),included=$state<string[]>([]),sampleIds=$state<string[]>([]),sampleNames=$state<Record<string,string>>({});
  const grainIndex=$derived(grainLinkIndex(Object.values(grainLinks),datasets.flatMap(d=>d.rows)));
  const linkedDatasets=$derived(sourceMetadata(datasets,Object.values(grainLinks)).map(d=>({...d,rows:labelCompileRows(linkedRows(d.rows,d.fractionId,grainIndex),sampleNames,mountNames,d.ref.sample_ids?.length===1?d.ref.sample_ids[0]:undefined)})));
  const missingMountNames=$derived(labels.missing(linkedDatasets.flatMap(d=>d.rows)));
  $effect(()=>{void datasets;void grainIndex;untrack(()=>{void loadMountNames(linkedDatasets.flatMap(d=>d.rows));});});
  let samples=$state<{id:string;name:string}[]>([]),sampleQuery=$state(''),samplesCursor=$state<string|null>(null),sample=$state('');
  let list=$state<CompilationRecord[]>([]),listCursor=$state<string|null>(null),savedId=$state(''),name=$state('New compilation'),description=$state(''),visibility=$state<'private'|'lab'>('private'),localOnly=$state(false);
  let labs=$state<{id:string;name?:string;handle?:string;my_role?:string}[]>([]),lab=$state(''),labsCursor=$state<string|null>(null);
  let record=$state<CompilationRecord|null>(null),original=$state<CompilationSpec>(newSpec()),conflict=$state<CompilationRecord|null>(null),conflictMine=$state<CompilationRecord|null>(null);
  let hidden=$state.raw(new Set<string>());
  let mode=$state<ConcordiaMode>('wetherill'),level=$state('internal'),selected=$state<string|null>(null),basis=$state<string|null>(null),hover=$state<string|null>(null),dock=$state('Results'),timsFocus=$state(false);
  let conflictAction=$state<'save'|'archive'>('save');
  let launching=$state(false);

  let busy=$state(false),loadingSamples=$state(false),saving=$state(false),error=$state(''),message=$state(''),changed=$state<string[]>([]),sourceNotes=$state<string[]>([]);
  const studioReason=$derived(!record||record.id.startsWith('local-')||record.local_only===true?'Save the compilation to the lab server first':!isDesktop?'Open in Studio is available in the desktop app':saving||busy?'Wait for the compilation to finish loading or saving':oversight.viewAs?'Leave View as before opening Studio':'');
  let pageState=$state<Record<string,{laser:string|null;tims:string|null}>>({}),revisionPages=$state<Record<string,string|null>>({});
  let pendingSave:{signature:string;form:ReturnType<typeof createCompilation>}|undefined;
  const replies=new ReplyScope(),source=$derived(JSON.stringify([viewerScope('compile'),identity.revision]));
  const key=(d:DatasetRef)=>`${d.kind}:${d.ref_id}`;
  const chosen=$derived(linkedDatasets.filter(d=>included.includes(key(d.ref))));
  const groups=$derived(groupDatasets(linkedDatasets)),chosenGroups=$derived(groupDatasets(chosen));
  const pendingRefs=$derived(restoreCompileSelection({version:1,samples:sampleIds,included,selected},datasets.map(d=>key(d.ref))).pending);
  const differences=$derived(basisDifferences(chosen));
  const visible=$derived(timsDatedView(chosen,chosen.filter(d=>d.ref.visible),timsGrains,otherSpots));
  const contributorKeys=$derived(new Set(timsDatedView(chosen,linkedDatasets,true,otherSpots).map(d=>key(d.ref))));
  const contributorGroups=$derived(timsGrains?groups.filter(g=>g.members.some(d=>contributorKeys.has(key(d.ref)))):groups);
  const otherGroups=$derived(timsGrains?groups.filter(g=>!g.members.some(d=>contributorKeys.has(key(d.ref)))):[]);
  const missingPairRows=$derived(chosen.filter(d=>d.ref.kind.startsWith('tims')&&d.pairedSpots!==undefined&&!d.pairedSpots.some(p=>p.spotId||p.atlasSpotId)).flatMap(d=>d.rows));
  const plotDatasets=$derived(visible.map(d=>({...d,rows:compileViewRows(d,level,timsGrains)})));
  const filterNotes=$derived(timsGrains?new Map([...otherLaserNotes(visible,chosen),...linkedLaserFilterNotes(visible)]):new Map<string,string>());
  const fitKeys=$derived(compileFitKeys(plotDatasets,filterNotes));
  const storedTims=$derived(plotDatasets.some(d=>d.rows.length>0&&usesStoredUncertainty(d,level)));
  const shown=$derived(plotDatasets.flatMap(d=>d.rows)),allRows=$derived(chosen.flatMap(d=>levelRows(d,level)));
  const sourceFilterNotes=$derived(linkedLaserFilterNotes(visible));
  const hiddenLinkedLaser=$derived(shown.filter(row=>sourceFilterNotes.has(row.key)).length);
  const legendRows=$derived(shown);
  const grainStyles=$derived(visibleGrainStyles(shown)),viewCounts=$derived(timsViewCounts(plotDatasets));
  const warnings=$derived([...changed,...sourceNotes,...(pendingRefs.length?[`${pendingRefs.length} remembered sources are not loaded yet. Load more datasets or stored revisions; their selections are retained.`]:[]),...differences.map(label=>`${label} differs between datasets.`),...basisWarnings(chosenGroups,level).filter(note=>!note.endsWith('differs between datasets.'))]);
  const inspected=$derived(groups.find(d=>d.id===basis)??chosenGroups[0]);
  const mine=$derived(record?.owner_id==null||record.owner_id===identity.account?.id);
  const styles=$derived((marks:import('../components/review/plot-data').Mark[])=>{const styled=styleDatasetMarks(marks,chosen,hover,timsFocus,mode==='tw');return timsGrains?markLinkedLaserFilters(grainMarks(styled.map(mark=>({...mark,ink:undefined})),grainStyles),filterNotes):styled;});
  const timsKeys=$derived(new Set(chosen.filter(d=>d.ref.kind.startsWith('tims')).flatMap(d=>d.rows.map(r=>r.key))));
  const timsRows=$derived(shown.filter(r=>timsKeys.has(r.key)));
  $effect(()=>{void source;if(!settings.loaded)return;untrack(()=>{datasets=[];grainLinks={};sampleNames={};mountNames={};labels=new CompileLabels();runDatePages={};labelsBusy=false;runDatesBusy=false;linksBusy=false;restoreTicket++;restoring=false;const saved=readCompileRecall(viewerRead('compile-selection'));included=saved.included;sampleIds=saved.samples;record=null;conflict=null;list=[];selected=saved.selected;hidden=new Set();sourceNotes=[];changed=[];});return ()=>replies.invalidate();});
  let loadedSource = '';
  $effect(()=>{const owner=source;if(active&&settings.loaded&&identity.signedIn)untrack(()=>{if(loadedSource===owner)return;loadedSource=owner;replies.invalidate();datasets=[];pageState={};record=null;list=[];localOnly=false;error=message='';void Promise.allSettled([loadSaved(),searchSamples(),loadLabs(),recall()]);});});
  $effect(()=>{if(active&&settings.loaded&&identity.signedIn&&shell.compileId)untrack(()=>{savedId=shell.compileId!;void reopen(savedId);shell.compileId=null;});});
  async function recall(){
    const current=replies.capture(),saved=readCompileRecall(viewerRead('compile-selection')),ticket=++restoreTicket;restoring=true;
    included=[...saved.included];sampleIds=[...saved.samples];selected=saved.selected;
    try{for(const id of saved.samples){await addSample(id,false,false);if(!current())return;}if(current()){const selection=restoreCompileSelection(saved,datasets.map(d=>key(d.ref)));included=selection.included;selected=selection.selected;}}
    finally{if(ticket===restoreTicket)restoring=false;}
  }
  function remember(){if(settings.loaded&&!restoring&&identity.signedIn&&loadedSource===source)void viewerSave('compile-selection',JSON.stringify({version:1,samples:sampleIds,included,selected}));}
  async function loadGrainLinks(id:string,more=false){
    const current=replies.capture();linksBusy=true;
    try{const links=await sampleGrainLinks(id,more?grainLinks[id]:undefined);if(current()){grainLinks={...grainLinks,[id]:links};sourceNotes=[...new Set([...sourceNotes,...links.notes])];}}
    finally{if(current())linksBusy=false;}
  }
  async function loadMountNames(rows:import('../lib/review-data').ReviewSpot[],retry=false){
    const current=replies.capture(),reader=labels;labelsBusy=true;
    try{await reader.mounts(rows,(id,label)=>{if(current())mountNames={...mountNames,[id]:label};},note=>{if(current())sourceNotes=[...new Set([...sourceNotes,note])];},retry,current);}
    finally{if(current())labelsBusy=false;}
  }
  async function loadRunDates(id:string){
    const cursor=runDatePages[id];if(!cursor)return;const current=replies.capture();runDatesBusy=true;
    try{const page=await reduction.runs(cursor);if(!current())return;datasets=styleDatasetGroups(withTimsRuns(datasets,page.items));runDatePages={...runDatePages,[id]:page.next};}
    catch(e){if(current())error=`TIMS analysis dates unavailable: ${String(e)}`;}
    finally{if(current())runDatesBusy=false;}
  }
  async function loadSaved(more=false){const current=replies.capture();try{const p=await listCompilations(more?listCursor??undefined:undefined);if(!current())return;list=more?[...list,...p.items]:p.items;listCursor=p.next;localOnly=false;list=[...list,...localCompilations().filter(r=>!list.some(v=>v.id===r.id))];}catch(e){if(!current())return;if(reductionUnavailable(e)){localOnly=true;list=localCompilations();}else error=String(e);}}
  // Compilation storage is a separate permission: TIMS grants do not confer lab membership.
  async function loadLabs(more=false){const current=replies.capture();try{const p=await resultPage<{id:string;name?:string;handle?:string;my_role?:string}>('/v1/labs',{},more?labsCursor??undefined:undefined);if(current()){labs=more?[...labs,...p.items]:p.items;labsCursor=p.next;lab=labs.find(l=>l.my_role||identity.account?.is_superuser)?.id??'';}}catch(e){if(current())message=`Choose a lab before saving to the server. ${String(e)}`;}}
  async function inspectBasis(d:Dataset) {
    basis=datasetGroupId(d);dock='Basis comparison';
    const runIds=[...new Set(d.rows.map(row=>row.runId).filter((id):id is string=>!!id))];
    if(d.ref.kind!=='laicpms_session')return;
    if(runIds.length!==1){message=runIds.length?'This source includes several LA runs. Bulk stored settings are unavailable. Open its session in Review and select each run to inspect its recorded basis.':'The source has no stored run ID, so its common Pb basis is not recorded. Open the session in Review to inspect a stored run.';return;}
    message='';
    const current=replies.capture();
    try {
      const reply=await commonPbRun(runIds[0]);if(!current())return;
      const common=readCommonPb(reply.body);
      datasets=datasets.map(item=>item.rows.some(row=>row.runId===runIds[0])?{...item,basis:{...item.basis,common_pb:formatCommonPb(common),common_pb_identity:commonPbIdentity(common)},rows:item.rows.map(row=>row.runId===runIds[0]?{...row,commonPb:common}:row)}:item);
    }catch(e){if(current())error=`Stored common Pb settings unavailable: ${String(e)}`;}
  }
  async function searchSamples(more=false){const current=replies.capture(()=>sampleQuery);loadingSamples=true;try{const p=await resultPage<{id:string;name:string}>('/v1/samples',{q:sampleQuery},more?samplesCursor??undefined:undefined);if(current()){samples=more?[...samples,...p.items]:p.items;samplesCursor=p.next;if(!sample&&samples.length)sample=samples[0].id;sampleNames={...sampleNames,...Object.fromEntries(samples.filter(s=>sampleIds.includes(s.id)).map(s=>[s.id,s.name]))};}}catch(e){if(current())error=String(e);}finally{if(current())loadingSamples=false;}}
  // The quick sample chooser includes both methods; the source rail keeps manual selection.
  async function addSample(id=sample,more=false,autoInclude=false){
    if(!id)return;const current=replies.capture();busy=true;error='';
    const first=!sampleIds.includes(id);
    if(first)sampleIds=[...sampleIds,id];
    const known=samples.find(s=>s.id===id)?.name??sampleNames[id];
    if(known)sampleNames={...sampleNames,[id]:known};
    void labels.sample(id,known).then(label=>{if(current())sampleNames={...sampleNames,[id]:label};}).catch(e=>{if(current()){sampleNames={...sampleNames,[id]:sampleNames[id]??'Sample name unavailable'};sourceNotes=[...new Set([...sourceNotes,`Sample name unavailable: ${String(e)}`])];}});
    const pages=pageState[id];const reads=[...(!more||pages?.laser?[['laser',sampleLaser(id,more?pages?.laser??undefined:undefined)]]:[]),...(!more||pages?.tims?[['tims',sampleTims(id,more?pages?.tims??undefined:undefined)]]:[])] as [string,Promise<{datasets:Dataset[];next:string|null;runNext?:string|null;notes?:string[]}>][];
    await Promise.all(reads.map(async([method,p])=>{try{const result=await p;if(!current())return;const enabled=new Set(groups.filter(g=>g.members.every(d=>included.includes(key(d.ref)))).map(g=>g.id));datasets=mergeDatasets(datasets,result.datasets);if(method==='tims'){if(result.runNext!==undefined)runDatePages={...runDatePages,[id]:result.runNext};sourceNotes=[...new Set([...sourceNotes,...result.notes??[]])];}included=[...new Set([...included,...result.datasets.filter(d=>first&&autoInclude||enabled.has(datasetGroupId(d))).map(d=>key(d.ref))])];pageState={...pageState,[id]:{laser:pageState[id]?.laser??null,tims:pageState[id]?.tims??null,[method]:result.next}};}catch(e){if(current()){const text=reductionUnavailable(e)?`${sampleNames[id]}: ${method==='tims'?'TIMS results':'laser results'} require a newer server.`:String(e);sourceNotes=[...new Set([...sourceNotes,text])];}}}));
    if(current()){busy=false;remember();if(!more)void loadGrainLinks(id);}
  }
  async function loadSourceRevisions(base:Dataset){
    if(!base.fractionId)return;const id=base.fractionId,current=replies.capture();busy=true;
    try{const page=await reduction.dates(id,revisionPages[id]??undefined);if(!current())return;revisionPages={...revisionPages,[id]:page.next};
      const publish=(items:import('../lib/tims-review').DateRevision[])=>{if(!current())return;datasets=mergeDatasets(datasets,items.filter(d=>d.fraction_id===id).map(d=>{const ref=datasetRef('tims_date_revision',d.id,`${base.rows[0]?.label??id} · revision ${d.created_at}` ,base.ref.sample_ids),spot=timsSpot(d);spot.key=`tims_date_revision:${d.id}:${spot.key}`;spot.label=base.rows[0]?.label??spot.label;spot.sampleName=base.rows[0]?.sampleName??spot.sampleName;spot.grainId=base.rows[0]?.grainId??null;spot.grainLabel=base.rows[0]?.grainLabel??null;spot.mountId=base.rows[0]?.mountId??null;spot.mountLabel=base.rows[0]?.mountLabel??null;return {ref,hasDateRevision:true,rows:[spot],fractionId:id,basis:readTimsBasis(d),date:base.date,group:base.group,instrument:base.instrument,revision:d.id};}));};
      publish(page.items);const notes=await dateDetails(page.items.map(d=>d.id),publish);if(current())sourceNotes=[...new Set([...sourceNotes,...notes])];
    }catch(e){if(current())error=reductionUnavailable(e)?'This server does not have TIMS revision history yet.':String(e);}finally{if(current())busy=false;}
  }
  // Preserve the source checkbox/field names used by assistive technology and existing tests.
  function sourceName(d:import('../lib/compilation').DatasetGroup){return d.group ? `${d.group.label} · ${new Set(d.members.flatMap(m=>m.fractionId?[m.fractionId]:m.rows.map(r=>r.key))).size} fractions` : d.ref.label;}
  function members(d:Dataset):Dataset[]{return 'members' in d?(d as import('../lib/compilation').DatasetGroup).members:[d];}
  function include(d:Dataset,on:boolean){const ids=new Set(members(d).map(v=>key(v.ref)));included=on?[...new Set([...included,...ids])]:included.filter(k=>!ids.has(k));if(!basis)basis=datasetGroupId(d);remember();}
  function patch(d:Dataset,update:Partial<DatasetRef>){const ids=new Set(members(d).map(v=>key(v.ref)));datasets=datasets.map(v=>ids.has(key(v.ref))?{...v,ref:{...v.ref,...update}}:v);}
  function filter(d:Dataset,update:Partial<DatasetRef['filters']>){for(const member of members(d))patch(member,{filters:{...member.ref.filters,...update}});}
  function spec():CompilationSpec{return buildSpec(rememberedSourceRefs(included,chosen,original.datasets),sampleIds,{...original.display,diagram:mode==='tw'?'tera_wasserburg':'wetherill',uncertainty_level:level as 'internal'|'with_systematics',decay_band:viewerRead('compile-band')==='true',panels:JSON.parse(viewerRead('compile-layout')??'{}')},original);}
  async function save(asNew=false,expected=record?.revision){
    if(!name.trim())return;saving=true;error='';const current=replies.capture();
    try{
      const body={name:name.trim(),description,visibility,spec:spec()};
      if(localOnly){const row:CompilationRecord={...body,id:!asNew&&record?record.id:`local-${crypto.randomUUID()}`,revision:(record?.revision??0)+1,visibility:'private',local_only:true};await saveLocal(row);if(current()){record=row;savedId=row.id;message='Saved on this computer only. Private.';await loadSaved();}return;}
      if(!lab)throw new Error('Choose your lab before saving.');
      const signature=JSON.stringify([source,asNew,record?.id,expected,lab,body]);
      if(pendingSave?.signature!==signature)pendingSave={signature,form:!asNew&&record&&!record.id.startsWith('local-')?editCompilation(record.id,{...body,expected_revision:expected??record.revision}):createCompilation({...body,lab_id:lab})};
      const pending=pendingSave;const row=await pending.form.send();if(pendingSave===pending)pendingSave=undefined;if(!current())return;record=row;savedId=row.id;original=parseSpec(row.spec);message='Saved references and display choices.';conflict=null;await loadSaved();
    }catch(e){if(!current())return;if(e instanceof WriteError&&e.status===409){conflictAction='save';const b=e.body as {current?:CompilationRecord;current_row?:CompilationRecord};conflict=b.current??b.current_row??null;if(!conflict&&record)conflict=await getCompilation(record.id);if(!current())return;conflictMine={id:record?.id??'',name,description,visibility,spec:spec(),revision:record?.revision??0};message='A newer compilation is on the server. Compare both versions below.';}else error=String(e);}
    finally{if(current())saving=false;}
  }
  async function restore(row:CompilationRecord){
    const current = replies.capture(),ticket=++restoreTicket;restoring=true;
    try{
    const s=parseSpec(row.spec);record=row;original=s;name=row.name;description=row.description??'';visibility=row.visibility;savedId=row.id;lab=row.lab_id??lab;
    mode=s.display.diagram==='tera_wasserburg'?'tw':'wetherill';level=s.display.uncertainty_level;await viewerSave('compile-band',String(s.display.decay_band));if(!current())return;await viewerSave('compile-layout',JSON.stringify(s.display.panels));if(!current())return;
    const resolution=Array.isArray(row.resolution)?row.resolution:row.resolution?.datasets??[];changed=resolution.filter(r=>r.changed_since_saved||r.exists===false||r.visible===false||r.reason).map(r=>r.reason??'A saved source changed or is no longer visible.');
    datasets=[];sampleIds=[...s.samples];included=s.datasets.map(key);sourceNotes=[];pageState={};revisionPages={};
    for(const id of new Set([...s.samples,...s.datasets.flatMap(r=>r.sample_ids??[]),...s.datasets.filter(r=>r.kind==='sample_results').map(r=>r.ref_id)])){await addSample(id,false,false);if(!current())return;}
    // Resolve explicit pinned date refs in bulk; do not replace saved revisions with current dates.
    const pinned=s.datasets.filter(r=>r.kind==='tims_date_revision'),pinnedById=new Map(pinned.map(ref=>[ref.ref_id,ref]));
    if(pinned.length)try{await dateDetails(pinned.map(r=>r.ref_id),items=>{if(!current())return;datasets=mergeDatasets(datasets,items.filter(d=>pinnedById.has(d.id)).map(d=>{const ref=pinnedById.get(d.id)!;const spot=timsSpot(d),owner=datasets.find(v=>key(v.ref)===key(ref))??datasets.find(v=>v.fractionId===d.fraction_id),prior=owner?.rows[0];if(prior){spot.label=prior.label;spot.sampleName=prior.sampleName;spot.grainId=prior.grainId;spot.grainLabel=prior.grainLabel;spot.mountLabel=prior.mountLabel;spot.mountId=prior.mountId;spot.atlasSpotId=prior.atlasSpotId;}spot.key=`tims_date_revision:${d.id}:${spot.key}`;return {...(owner?{group:owner.group,date:owner.date,instrument:owner.instrument,fractionId:owner.fractionId,acquisitionIds:owner.acquisitionIds}:{}),ref,hasDateRevision:true,rows:[spot],fractionId:d.fraction_id,basis:readTimsBasis(d),revision:d.id};}));});}catch(e){if(current())sourceNotes=[...sourceNotes,`Saved TIMS revisions unavailable right now: ${String(e)}`];}
    if(!current())return;
    for(const ref of s.datasets){
      if(ref.kind==='sample_results'||ref.kind==='tims_run'){
        const sources=datasets.filter(d=>ref.kind==='sample_results'?d.ref.kind==='laicpms_session'&&d.ref.sample_ids?.includes(ref.ref_id):d.acquisitionIds?.includes(ref.ref_id));
        if(sources.length)datasets=[...datasets,{ref,hasDateRevision:ref.kind==='tims_run'&&sources.every(d=>d.ref.kind==='tims_date_revision'||d.hasDateRevision===true),rows:sources.flatMap(d=>d.rows.map(r=>({...r,key:`${key(ref)}:${r.key}`}))),basis:sources.length===1?sources[0].basis:{uncertainty:'not recorded; source bases may differ'},error:sources.length>1?'Sample aggregate: choose individual sessions to compare their recorded bases.':undefined}];
      }
      const found=datasets.find(d=>key(d.ref)===key(ref));if(found){patch(found,ref);included=[...new Set([...included,key(ref)])];}else{datasets=[...datasets,{ref,rows:[],basis:{},error:'Unavailable right now. The saved source is retained; load more source pages or check access.'}];included=[...new Set([...included,key(ref)])];}}
    datasets=styleDatasetGroups(datasets,datasets.filter(d=>included.includes(key(d.ref))));
    }finally{if(ticket===restoreTicket){restoring=false;if(current())remember();}}
  }
  function newCompilation(){replies.invalidate();runDatePages={};mountNames={};sampleNames={};labels=new CompileLabels();labelsBusy=false;runDatesBusy=false;pendingSave=undefined;revisionPages={};record=null;original=newSpec();name='New compilation';description='';visibility='private';datasets=[];included=[];sampleIds=[];pageState={};conflict=null;conflictMine=null;selected=null;hidden=new Set();sourceNotes=[];changed=[];error=message='';busy=false;linksBusy=false;grainLinks={};restoreTicket++;restoring=false;remember();}
  async function reopen(id:string){replies.invalidate();const current=replies.capture();busy=true;error='';try{const row=id.startsWith('local-')?localCompilations().find(r=>r.id===id):await getCompilation(id);if(!row)throw new Error('Saved compilation unavailable.');if(current())await restore(row);}catch(e){if(current())error=String(e);}finally{if(current())busy=false;}}
  async function archive(expected=record?.revision){if(!record)return;const row=record;const current=replies.capture();try{if(row.id.startsWith('local-'))await saveLocal({...row,archived_at:new Date().toISOString()});else await archiveCompilation(row.id,expected??row.revision).send();if(current()){record=null;conflict=null;savedId='';message='Archived compilation';await loadSaved();}}catch(e){if(!current())return;if(e instanceof WriteError&&e.status===409){conflictAction='archive';conflict=(e.body as {current?:CompilationRecord}).current??await getCompilation(row.id);if(!current())return;conflictMine={...row,name,description,visibility,spec:spec()};message='The compilation changed before archival. Compare both versions.';}else error=String(e);}}
  async function openStudio(){
    if(studioReason||!record||launching)return;
    const current=replies.capture();launching=true;error='';
    try{
      const server=identity.target?.server;if(!server)throw new Error('Sign in to open this compilation in Studio.');
      const url=new URL(`upbr://compilation/${encodeURIComponent(record.id)}`);url.searchParams.set('server',server);url.searchParams.set('via','upblab');
      await shell.handleLink(url.href,'compile');if(!current())return;
      if(shell.studio?.state!=='launched')throw new Error(shell.studio?.error??'Studio could not be launched.');
      message='Opened the saved compilation in Studio.';
    }catch(e){if(current())error=`Open in Studio failed: ${String(e)}`;}finally{if(current())launching=false;}
  }
  function exportCsv(){const blob=new Blob([compilationCsv(chosen,level)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`${name.replace(/[^A-Za-z0-9_-]/g,'_')}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
</script>
<svelte:window onpointerdown={e=>{if(pickerOpen&&e.target instanceof Element&&!e.target.closest('.compilation-picker'))pickerOpen=false;}} onkeydown={e=>{if(e.key==='Escape'){if(pickerOpen){pickerOpen=false;compilationPicker?.focus();e.preventDefault();}else if(compilationActions?.open){compilationActions.open=false;compilationActions.querySelector('summary')?.focus();e.preventDefault();}}}} />
{#if active}
<section class="view compile" class:hidden={!active} aria-label="Compile results" data-testid="compile-view">
  {#snippet header(layoutActions:Snippet)}
  <header class="compile-header glass" data-design-header="compile" use:fitHeader>
    <h1><MethodIcon kind="compile" size={24} />Compile</h1>
    <div class="compilation-name">
      <input aria-label="Compilation name" title="Rename this compilation, then Save" bind:value={name} maxlength="200" />
      <div class="compilation-picker"><button type="button" class="btn" bind:this={compilationPicker} aria-label="Choose compilation" title="Choose a saved compilation" aria-expanded={pickerOpen} aria-controls="saved-compilation-picker" onclick={()=>pickerOpen=!pickerOpen}>⌄</button>{#if pickerOpen}<div id="saved-compilation-picker" class="panel stack">
        <label>Open saved compilation<select aria-label="Saved compilations" bind:value={savedId} onchange={()=>{if(savedId)void reopen(savedId);else newCompilation();pickerOpen=false;compilationPicker?.focus();}}><option value="">New compilation</option>{#each list.filter(r=>!r.archived_at) as row}<option value={row.id}>{row.name}{row.id.startsWith('local-')?' (on this computer)':''}</option>{/each}</select></label>
        {#if listCursor}<button class="btn" onclick={()=>loadSaved(true)}>Load more saved</button>{/if}
      </div>{/if}</div>
    </div>
    <button class="btn primary" disabled={saving||!mine||!!oversight.viewAs} onclick={()=>save()}>Save</button>
    <button class="btn" onclick={exportCsv}>Export CSV</button>
    <details class="compilation-actions" bind:this={compilationActions}><summary class="btn" aria-label="More compilation actions">More…</summary><div class="panel stack">
      <p class="muted small">References only. No pooled mean or fit.</p><button class="btn" disabled={saving||!!oversight.viewAs} onclick={()=>save(true)}>Save as</button>
      <label>Share with lab<select aria-label="Compilation visibility" bind:value={visibility} disabled={localOnly}><option value="private">Private</option><option value="lab">Lab</option></select></label>
      <label>Lab<select aria-label="Compilation lab" bind:value={lab}><option value="">Choose lab</option>{#each labs.filter(l=>l.my_role||identity.account?.is_superuser) as l}<option value={l.id}>{l.name??l.handle??l.id}</option>{/each}</select></label>
      {#if labsCursor}<button class="btn" onclick={()=>loadLabs(true)}>Load more labs</button>{/if}
      <button class="btn" disabled={!record||!mine||saving||!!oversight.viewAs} onclick={()=>archive()}>Archive</button>
      <button class="btn" disabled={!!studioReason||launching} title={studioReason||"Open the saved server version in Studio"} onclick={openStudio}>{!record||record.id.startsWith('local-')||record.local_only===true?'Save the compilation to the lab server first':launching?'Opening Studio…':'Open in Studio'}</button>
    </div></details>
    {@render sampleControl()}
    <div class="layout-actions">{@render layoutActions()}</div>
  </header>
  {#snippet sampleControl()}<label>Sample <select aria-label="Compile sample" value="" onchange={e=>{sample=e.currentTarget.value;void addSample(sample,false,true);}} disabled={busy}><option value="">Choose sample</option>{#each samples as s}<option value={s.id}>{s.name}</option>{/each}</select></label>{/snippet}
  {#if localOnly || error || message || busy}<div class="view-status" role="status" class:error={!!error}>{localOnly?'On this computer only. Private. Upload with Save as when server support becomes available. ':''}{error||message||(busy?'Loading stored results…':'')}</div>{/if}
  {#if warnings.length || differences.length}<div class="warning-strip" role="status"><Facts values={{'Basis differences': differences.length, Notes: Math.max(0,warnings.length-differences.length)}} /><div class="basis-chips">{#each differences as label}<span class="basis-chip">{label}</span>{/each}</div><button class="btn" onclick={()=>dock='Basis comparison'}>Inspect</button></div>{/if}
  {/snippet}
  {#if conflict}<div class="conflict panel"><p>A newer revision exists. Your changes are retained.</p><div class="versions"><div><strong>Mine, revision {conflictMine?.revision}</strong><pre>{JSON.stringify(conflictMine,null,2)}</pre></div><div><strong>Theirs, revision {conflict.revision}</strong><pre>{JSON.stringify(conflict,null,2)}</pre></div></div><button class="btn" onclick={()=>conflictAction==='archive'?archive(conflict!.revision):save(false,conflict!.revision)}>Keep mine</button><button class="btn" onclick={async()=>{const row=conflict!;conflict=null;await restore(row);}}>Take theirs</button></div>{/if}
  {#snippet left()}
    <h2>Build from a sample</h2><p class="small muted">Common Pb is not recorded in some LA result summaries. Select Basis to read the stored settings for that source.</p><form onsubmit={e=>{e.preventDefault();searchSamples();}}><input type="search" aria-label="Search samples" placeholder="Search samples" bind:value={sampleQuery} /><button class="btn" disabled={loadingSamples}>Search</button></form><select aria-label="Sample to compile" bind:value={sample}><option value="">Choose sample</option>{#each samples as s}<option value={s.id}>{s.name}</option>{/each}</select>{#if samplesCursor}<button class="btn" onclick={()=>searchSamples(true)}>Load more samples</button>{/if}<button class="btn" disabled={!sample||busy} onclick={()=>addSample()}>Add {sampleIds.length?'another ':''}sample</button>
    {#if !identity.signedIn&&!sampleIds.length}<p class="small muted" role="status">Sign in to restore remembered account sources. Saved selections are unchanged.</p>{/if}
    {#each sampleIds as id}<div class="sample-label">{sampleNames[id]??'Loading sample name…'}</div>{#if runDatePages[id]}<button class="btn" disabled={runDatesBusy} onclick={()=>loadRunDates(id)}>Load more TIMS run dates</button>{/if}{#if pageState[id]?.laser||pageState[id]?.tims}<button class="btn" disabled={busy} onclick={()=>addSample(id,true)}>Load more datasets</button>{/if}{#if grainLinks[id]?.fractionNext||grainLinks[id]?.looseNext||grainLinks[id]?.notes.length}<button class="btn" disabled={linksBusy} onclick={()=>loadGrainLinks(id,!grainLinks[id]?.notes.length)}>Load more grain links</button>{/if}{/each}
    {#each contributorGroups as d (d.id)}{@render datasetRow(d)}{/each}
    {#if otherGroups.length}<details class="other-datasets"><summary>Other datasets for {sampleIds.map(id=>sampleNames[id]??'this sample').join(', ')} (not in this view)</summary>{#each otherGroups as d (d.id)}{@render datasetRow(d)}{/each}</details>{/if}
    {#each pendingRefs as ref}<div class="dataset unavailable-source"><label><input type="checkbox" checked aria-label={`Include unavailable source ${ref}`} onchange={e=>{if(!e.currentTarget.checked){included=included.filter(k=>k!==ref);remember();}}} /><strong>{ref}</strong></label><small>Unavailable right now. Your saved selection is retained.</small><small class="dataset-mineral">mineral not recorded</small></div>{/each}

  {/snippet}
  {#snippet right()}
    <ColourControl grainOnly={timsGrains} rows={legendRows} extra={timsGrainsControl} fallback="Dataset" note={linksBusy?'Reading registered grain links…':Object.values(grainLinks).some(p=>p.fractionNext||p.looseNext)?'More registered links are available. Load more grain links in Datasets & filters.':''} />
    {#if timsGrains}{#if chosen.some(d=>d.fractionId&&d.pairedSpots===undefined)}<p class="small muted">Recorded spot pairings unavailable right now. Load grain links to restore them.</p>{/if}{#each missingPairRows as row}<p class="small muted">{row.label}: no paired spot recorded</p>{/each}<p class="small muted tims-view-counts" role="status">{`${viewCounts.grains} grains with TIMS dates · ${viewCounts.laser} ${otherSpots?'laser spots':'paired laser spots'}${hiddenLinkedLaser?` (${hiddenLinkedLaser} outside dataset filters, dashed)`:''} · ${viewCounts.fractions} TIMS fractions`}</p>{/if}
    {#if missingMountNames.length}<button class="btn" disabled={labelsBusy} onclick={()=>loadMountNames(linkedDatasets.flatMap(d=>d.rows),true)}>Load more mount names ({missingMountNames.length})</button>{/if}
    <label>Uncertainty level<select aria-label="Uncertainty level" bind:value={level}><option value="internal">{storedTims?'Internal / stored TIMS 2σ':'Internal'}</option><option value="with_systematics">With stored systematics</option></select></label>
    {#if storedTims}<p class="small muted">TIMS: stored 2σ; internal/systematic components not recorded.</p>{/if}
    {#each chosenGroups as d}<button class="legend-item" aria-pressed={d.ref.visible} onmouseenter={()=>hover=d.group?.id??d.ref.ref_id} onmouseleave={()=>hover=null} onfocus={()=>hover=d.group?.id??d.ref.ref_id} onblur={()=>hover=null} onclick={()=>patch(d,{visible:!d.ref.visible})}>{#if readColour(viewerRead('plot-colour'))==='grain'}<MethodIcon kind={d.ref.kind.startsWith('tims')?'tims':'la'} size={16} />{:else}<DatasetSymbol ref={d.ref} />{/if}<span><WrappingName name={d.group ? 'TIMS' : d.ref.label ?? 'Unnamed dataset'} />{#if d.group}<Facts values={{Date: displayDate(d.date), Fractions: new Set(d.members.flatMap(m=>m.fractionId?[m.fractionId]:m.rows.map(r=>r.key))).size}} />{/if}</span></button>{/each}
    {#if inspected}<h3><WrappingName name={inspected.group ? 'TIMS' : inspected.ref.label ?? 'Unnamed dataset'} /></h3><dl>{#each basisFields as [field,label]}<dt>{label}</dt><dd>{basisValue(inspected.basis[field])}</dd>{/each}</dl>{/if}
  {/snippet}
  {#snippet datasetRow(d: import('../lib/compilation').DatasetGroup)}<div class="dataset"><label class="dataset-title"><input type="checkbox" aria-label={`Include ${sourceName(d)}`} checked={d.members.every(v=>included.includes(key(v.ref)))} indeterminate={d.members.some(v=>included.includes(key(v.ref)))&&!d.members.every(v=>included.includes(key(v.ref)))} onchange={e=>include(d,e.currentTarget.checked)} /><DatasetSymbol ref={d.ref} /><strong data-testid="dataset-name"><WrappingName name={d.group ? 'TIMS' : d.ref.label ?? 'Unnamed dataset'} /></strong></label><span class="dataset-method"><MethodIcon kind={d.ref.kind.startsWith('tims') ? 'tims' : 'la'} size={16} /><Facts values={{Method: d.ref.kind.startsWith('tims')?'TIMS':'LA-ICP-MS', Date: displayDate(d.date), Instrument: d.instrument??'Not recorded', Fractions: d.group ? new Set(d.members.flatMap(m=>m.fractionId?[m.fractionId]:m.rows.map(r=>r.key))).size : null}} /></span><small class="dataset-mineral">{d.mineral||'mineral not recorded'}</small><small>Common Pb: {basisValue(d.basis.common_pb)}</small><Facts values={{Accepted: d.accepted??d.rows.filter(r=>accepted(r)===true).length, Loaded: d.total??d.rows.length, RM: d.referenceMaterials??basisValue(d.basis.primary_reference_material)}} /><button class="btn" onclick={()=>void inspectBasis(d)}>Basis</button>{#if d.fractionId}<button class="btn" disabled={busy||d.fractionId in revisionPages&&!revisionPages[d.fractionId]} onclick={()=>loadSourceRevisions(d)}>{d.fractionId in revisionPages?revisionPages[d.fractionId]?'Load more revisions':'All revision sources loaded':'Other stored revisions'}</button>{:else if d.members.some(member=>member.fractionId)}<details class="stored-revisions"><summary>Stored revisions</summary><div class="revision-list">{#each d.members.filter(member=>member.fractionId) as member}<button class="btn" disabled={busy||!!member.fractionId&&member.fractionId in revisionPages&&!revisionPages[member.fractionId]} onclick={()=>loadSourceRevisions(member)}>Other stored revisions for {member.rows[0]?.label}</button>{/each}</div></details>{/if}<label><input type="checkbox" checked={d.ref.filters.accepted_only} onchange={e=>filter(d,{accepted_only:e.currentTarget.checked})} />Accepted only</label><label><input type="checkbox" checked={d.ref.filters.show_rejected_grey} onchange={e=>filter(d,{show_rejected_grey:e.currentTarget.checked,accepted_only:e.currentTarget.checked?false:d.ref.filters.accepted_only})} />Show rejected grey</label><label title={d.ref.filters.disc_definition}>|disc| ≤ <input type="number" min="0" max="100" aria-label={`Discordance limit ${sourceName(d)}`} value={d.ref.filters.disc_max_pct??''} oninput={e=>filter(d,{disc_max_pct:e.currentTarget.value===''?null:Number(e.currentTarget.value)})} /> %</label><small>{d.ref.filters.disc_definition}</small>{#if d.error}<p>{d.error}</p>{/if}</div>{/snippet}
  {#snippet timsGrainsControl()}<label class="tims-grains-control"><input type="checkbox" checked={timsGrains} onchange={e=>void viewerSave('compile-tims-grains',writeTimsGrains(e.currentTarget.checked))} />Grains with TIMS dates</label>{#if timsGrains}<label><input type="checkbox" checked={otherSpots} onchange={e=>void viewerSave('compile-other-grain-spots',writeTimsGrains(e.currentTarget.checked))} />Other spots on these grains</label>{/if}{/snippet}
  {#snippet focusControl()}<button class="btn" aria-pressed={timsFocus} onclick={()=>timsFocus=!timsFocus}>Fade LA around TIMS</button>{/snippet}
  {#snippet concordia()}<ConcordiaPlot extra={focusControl} compact viewer="compile-band" rows={shown} {selected} onselect={r=>{selected=r.key;remember();}} hidden={hidden} onhide={keys=>hidden=new Set([...hidden,...keys])} onrestore={()=>hidden=new Set()} bind:mode styleMarks={styles} clusterOnly={timsRows} oncluster={()=>timsFocus=true} />{/snippet}
  {#snippet ranked()}<RankedDates viewer="compile" rows={shown} {selected} onselect={r=>{selected=r.key;remember();}} styleMarks={styles} />{/snippet}
  {#snippet density()}<DistributionPlot fitRows={timsGrains?shown.filter(row=>fitKeys.has(row.key)):undefined} rows={shown} {selected} onselect={r=>{selected=r.key;remember();}} styleMarks={styles} />{/snippet}
  {#snippet tableTabs()}<SegmentedControl label="Compilation table" size="small" options={['Results','Basis comparison'].map(value=>({value,label:value}))} bind:value={dock} />{/snippet}
  {#snippet bottom()}{#if dock==='Results'}<ResultsTable toolbar={tableTabs} viewer="compile" rows={timsGrains?shown:allRows} {filterNotes} {selected} onselect={r=>{selected=r.key;remember();}} />{:else}{@render tableTabs()}<div class="basis-comparison">{#if warnings.length}<ul aria-label="Basis notes">{#each warnings as warning}<li>{warning}</li>{/each}</ul>{/if}<table aria-label="Basis comparison"><thead><tr><th>Basis</th>{#each chosenGroups as d}<th>{#if d.group}<Facts values={{Method: 'TIMS', Date: displayDate(d.date), Fractions: new Set(d.members.flatMap(m=>m.fractionId?[m.fractionId]:m.rows.map(r=>r.key))).size}} />{:else}{d.ref.label}{/if}</th>{/each}</tr></thead><tbody>{#each basisFields as [field,label]}<tr><th>{label}</th>{#each chosenGroups as d}<td>{basisValue(d.basis[field])}</td>{/each}</tr>{/each}</tbody></table></div>{/if}{/snippet}
  <PlotWorkspace visibility {header} viewer="compile-layout" leftTitle="Datasets & filters" rightTitle="Legend & basis" {left} {right} {bottom} plots={[{id:'concordia',title:'Concordia',content:concordia},{id:'ranked',title:'Ranked dates',content:ranked},{id:'density',title:'Distribution',content:density}]} />
</section>
{/if}
<style>
.compilation-name{display:flex;align-items:center;flex:0 1 200px;min-width:120px;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--glass-strong)}
.compilation-picker{position:relative;flex:none}.compilation-picker>button{padding:0;width:var(--control-height);justify-content:center;border:0;background:transparent;border-radius:0}
.compilation-picker>div{position:absolute;right:0;top:100%;z-index:6;width:300px;max-width:calc(100vw - 32px);max-height:calc(100dvh - 120px);overflow:auto;padding:12px;background:var(--plot-bg);border:1px solid var(--hairline);border-radius:var(--radius-sm)}
.compilation-picker label{display:grid;gap:8px}
.compile-header>label{flex:0 1 210px;min-width:min(165px,100%)}.compile-header>label select{flex:1;width:0}

.compile{position:relative;overflow:hidden;padding:0 10px 6px;gap:4px;min-width:0}.compilation-actions{position:relative;flex:none}.compilation-actions summary{cursor:pointer}.compilation-actions[open]>div{position:absolute;right:0;top:100%;z-index:5;padding:8px;background:var(--plot-bg);width:300px;max-width:calc(100vw - 32px)}.compilation-actions:not([open])>div{display:none}.compilation-actions label{flex-wrap:wrap}.compilation-actions select{width:100%}.compilation-actions .panel>.btn{white-space:normal;text-align:left;overflow-wrap:anywhere}.layout-actions{margin-left:auto;display:flex;gap:5px;flex:none}.compile-header{position:relative;z-index:3;display:flex;align-items:center;flex-wrap:nowrap;gap:8px;padding:6px;border-bottom:1px solid var(--hairline);flex:none;min-width:0}h1{display:flex;align-items:center;gap:6px;flex:none;font-size:var(--font-title);margin:0 8px 0 0}h2,h3{font-size:var(--font-label);margin:3px 0}label{display:flex;align-items:center;gap:4px;font-size:var(--font-label);min-width:0}input,select{font-size:var(--font-label);max-width:100%;min-width:0;padding:3px}input[aria-label="Compilation name"]{width:100%;border:0;background:transparent}select[aria-label="Saved compilations"]{width:100%}.btn{font-size:var(--font-label);padding:3px 6px;white-space:nowrap}.view-status{display:flex;gap:8px;min-height:22px;max-height:60px;flex:none;align-items:center;overflow:auto;font-size:var(--font-label)}.warning-strip{min-height:var(--control-height);box-sizing:border-box;flex:none;display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;white-space:nowrap;font-size:var(--font-label);color:var(--warning);border-block:1px solid var(--hairline);padding:3px 0}.warning-strip>.btn{flex:none}.basis-chips{display:flex;gap:5px;min-width:0;flex:1;overflow-x:auto;scrollbar-width:none}.basis-chip{padding:2px 6px;border:1px solid var(--hairline);border-radius:var(--radius-sm);flex:none}.basis-comparison ul{margin:5px;padding-left:18px;font-size:var(--font-label)}.dataset{border-top:1px solid var(--hairline);padding:8px 0;font-size:var(--font-label);display:flex;flex-direction:column;gap:5px}.dataset-method{display:flex;align-items:center;gap:4px;min-width:0}.dataset-title{display:grid;grid-template-columns:auto auto minmax(0,1fr);align-items:start}.dataset-title strong{min-width:0;line-height:1.4}.dataset input[type=number]{width:60px}.dataset small{color:var(--text-muted);overflow-wrap:anywhere}form{display:flex;gap:4px}form input{width:100%}.sample-label{font-size:var(--font-label);font-weight:600}.legend-item{font:inherit;font-size:var(--font-label);display:flex;align-items:center;gap:4px;text-align:left;white-space:normal;overflow-wrap:anywhere;border:1px solid var(--hairline);background:var(--glass);color:var(--text);padding:6px}.legend-item[aria-pressed=false]{opacity:.5}dl{display:grid;grid-template-columns:80px minmax(0,1fr);gap:6px;font-size:var(--font-label)}dt{color:var(--text-muted)}dd{margin:0;overflow-wrap:anywhere}.basis-comparison{overflow:auto;min-width:0;min-height:0;flex:1}table{border-collapse:collapse;table-layout:fixed;width:100%;font-size:var(--font-label)}td,th{padding:5px;border:1px solid var(--hairline);overflow-wrap:anywhere;text-align:left}.conflict{position:absolute;inset:20px;z-index:5;background:var(--plot-bg);max-height:calc(100% - 40px);overflow:auto;padding:8px;font-size:var(--font-label)}.conflict p{margin:0}.versions{display:grid;grid-template-columns:1fr 1fr;gap:12px}.versions>div{min-width:0}pre{white-space:pre-wrap;overflow-wrap:anywhere}
/* Dataset groups keep their content height and scroll within the rail.
   An inset protects fractional name line boxes at the scrollport edges. */
.dataset{flex:none}
/* Closed disclosures must remove their controls from layout as well as paint.
   Open revision actions stack and wrap inside the existing scrolling rail. */
.stored-revisions:not([open])>.revision-list{display:none}
.revision-list{display:flex;flex-direction:column;gap:4px;min-width:0}
.revision-list>.btn{max-width:100%;white-space:normal;overflow-wrap:anywhere;text-align:left}
.dataset-title strong{scroll-margin-block:var(--space-2)}
.unavailable-source strong{min-width:0;overflow-wrap:anywhere}
.tims-view-counts{margin:0;overflow-wrap:anywhere}.tims-grains-control{white-space:normal;overflow-wrap:anywhere}
</style>
