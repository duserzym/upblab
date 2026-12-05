<script lang="ts">
  import { fitHeader } from '../../lib/fit-chrome';
  import { viewerScope } from '../../lib/viewer-settings.svelte';
  import { usageRead, usageSave } from '../../lib/usage-settings.svelte';
  import { traceFractionTarget } from '../../lib/tims-trace-target';
  import { sampleRequests } from '../../lib/tims-sample-api';
  import TimsSampleFractions from './TimsSampleFractions.svelte';
  import GrainTrace from './GrainTrace.svelte';
  import { traceNavigation } from '../../lib/grain-trace-navigation.svelte';
  import { sourceHasSpot } from '../../lib/grain-trace';
  import { rankedDateCells, readEngineMean } from '../../lib/tims-ranked';
  import ColourControl from './ColourControl.svelte';
  import { GRAIN_COLOUR, readColour, linkGrain, linkedGrainSources } from '../../lib/grain-colour';
  import { sampleGrainLinks, grainLinkIndex, needsSampleGrainLinks, type GrainLinks } from '../../lib/grain-links-api';
  import { viewerRead } from '../../lib/viewer-settings.svelte';
  import MethodIcon from '../ui/MethodIcon.svelte';
  import Facts from '../ui/Facts.svelte';
  import { displayDate } from '../../lib/display-date';
  import { shell } from '../../lib/shell.svelte';
  import CommonPbBasis from '../CommonPbBasis.svelte';
  import { untrack, setContext, onMount, type Snippet } from 'svelte';
  import BlankHistory from '../tims/BlankHistory.svelte';
  import ReductionDetail from '../tims/ReductionDetail.svelte';
  import ReductionRevision from '../tims/ReductionRevision.svelte';
  import ReductionDates from '../tims/ReductionDates.svelte';
  import { overviewRevisions, revisionState, formatTimsPair, formatTimsMetric, timsPairTitle } from '../../lib/tims-reduction-display';
  import { formatRunTime } from '../../lib/review-header';
  import StatusChip from '../ui/StatusChip.svelte';
  import { sampleWeightLabel } from '../../lib/tims-sample-weight';
  import PlotWorkspace from '../workspace/PlotWorkspace.svelte';
  import ConcordiaPlot from './ConcordiaPlot.svelte';
  import RankedDates from '../workspace/RankedDates.svelte';
  import ResultsTable from '../workspace/ResultsTable.svelte';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import PuckSet from '../tims/PuckSet.svelte';
  import TimsMethods from '../tims/TimsMethods.svelte';
  import { outbox } from '../../lib/outbox.svelte';
  import { identity } from '../../lib/identity.svelte';
  import { tims, type BatchDetail, type BatchOut, type FractionOut, type HistoryRow } from '../../lib/tims-api';
  import { ReplyScope } from '../../lib/tims-requests';
  import { resultPage, resultRead } from '../../lib/review-results-api';
  import { runPage } from '../../lib/tims-run-picker';
  import type { RunSummary } from '../../lib/tims-reduction-api';
  import { reduction, dateDetails } from '../../lib/tims-reduction-api';
  import { reductionUnavailable, timsSpot, timsTwPolygon, runGroups, resultObject, finiteCell, type Acquisition, type FractionReview, type DateRevision } from '../../lib/tims-review';
  import { normalise, type ReviewSpot } from '../../lib/review-data';
  import type { ConcordiaMode } from '../../lib/concordia';
  import { basisValue } from '../../lib/compilation';
  import { stepCode } from '../../lib/tims-schedule';
  import { PLOT_VISIBILITY } from './plot-visibility';
  let {active,methods,sampleSearch}:{active:boolean;methods:Snippet;sampleSearch?:Snippet}=$props();
  setContext(GRAIN_COLOUR, {mode:()=>readColour(viewerRead('plot-colour'))});
  setContext('upbstudio.review-visible',()=>active);
  setContext(PLOT_VISIBILITY,{hidden:()=>new Set(),samples:()=>undefined});
  let summaries=$state<RunSummary[]>([]),legacy=$state(false),runGeneration=0,searchTimer:ReturnType<typeof setTimeout>;
  let acquisitions=$state<Acquisition[]>([]),cursor=$state<string|null>(null),run=$state(''),search=$state('');
  let overview=$state<FractionReview[]>([]),details=$state<Record<string,DateRevision>>({}),fractionCursor=$state<string|null>(null),fractionChunk=$state(0);
  let selected=$state<string|null>(null),batch=$state<BatchDetail|null>(null),busy=$state(false),error=$state(''),unavailable=$state(false),notice=$state('');
  let detailOpen=$state(false),traceSourceId=$state('');
  $effect(()=>{void selected; detailOpen=false;});
  let hidden=$state.raw(new Set<string>());
  let mode=$state<ConcordiaMode>('wetherill'),tab=$state('Capsule');
  let history=$state<HistoryRow[]>([]),dateHistory=$state<DateRevision[]>([]),historyCursor=$state<string|null>(null),datesCursor=$state<string|null>(null),historyError=$state('');
  let linkedSpots=$state<ReviewSpot[]>([]),linkedCursor=$state<string|null>(null),linkedError=$state(''),batchError=$state('');
  const defaultsOwner=$derived(viewerScope('review-tims'));
  const rememberedView=$derived(usageRead('review-tims').timsView);
  $effect(()=>{void defaultsOwner;const value=rememberedView;untrack(()=>changeScope(value));});
  let scopeMode=$state('runs'),sample=$state(''),samples=$state<{id:string;name:string}[]>([]),sampleQuery=$state(''),sampleCursor=$state<string|null>(null),sampleLoading=$state(false),samplesLoaded=$state(false),sampleError=$state('');
  let sampleFractions=$state<FractionOut[]>([]),sampleBatches=$state<BatchOut[]>([]),registryCursor=$state<string|null>(null),batchCursor=$state<string|null>(null);
  let sampleGeneration=0, sampleTimer:ReturnType<typeof setTimeout>,lastTrace=0;
  let fractionReload=$state(0);
  const replies=new ReplyScope(()=>[scopeMode,scopeMode==='samples'?sample:run]),records=new ReplyScope(()=>[run,selected,tab]);
  const grainReplies=new ReplyScope(()=>[scopeMode,scopeMode==='samples'?sample:run]);
  const source=$derived(JSON.stringify([identity.target?.server,identity.account?.id,identity.revision]));
  const runs=$derived(legacy?runGroups(acquisitions).filter(r=>`${r.date}; ${r.instrument || 'Instrument not recorded'}`.toLowerCase().includes(search.toLowerCase())):summaries.map(r=>({id:r.id,date:r.analysis_date??'Unknown analysis date',instrument:r.instrument,label:`Date: ${displayDate(r.analysis_date)}. Instrument: ${r.instrument||'Not recorded'}. Fractions: ${r.fraction_count}`,fractionIds:[] as string[]}))),selectedRun=$derived(runs.find(r=>r.id===run));
  let knownFractions=$state<Record<string,FractionOut>>({}), runLinks=$state<GrainLinks|null>(null), linksBusy=$state(false);
  const registeredSpots=$derived(new Map(linkedSpots.flatMap(row=>row.spotId?[[row.spotId,row] as const]:[])));
  const looseGrains=$derived(new Map((runLinks?.loose??[]).map(row=>[row.id,row])));
  // Trace and colour share the same registered sources, including later mounts
  // of loose grains. Atlas-only links remain available to the trace itself.
  const fractions=$derived(new Map([...(runLinks?.fractions??[]),...Object.values(knownFractions),...sampleFractions,...(batch?.fractions??[])].map(f=>[f.id,{...f,sources:linkedGrainSources(f.sources,registeredSpots,looseGrains)}])));
  const linkIndex=$derived(grainLinkIndex([{fractions:[...fractions.values()],loose:runLinks?.loose??[],fractionNext:null,looseNext:null,notes:[]}],linkedSpots));
  $effect(()=>{void source;void run;void sample;void scopeMode;untrack(()=>{knownFractions={};runLinks=null;linksBusy=false;});});
  $effect(()=>{const loaded=batch?.fractions;if(loaded)untrack(()=>knownFractions={...knownFractions,...Object.fromEntries(loaded.map(f=>[f.id,f]))});});
  const rows=$derived(overview.filter(o=>o.current_date||o.latest_date).map(o=>{const row=timsSpot(details[(o.current_date??o.latest_date)!.id]??(o.current_date??o.latest_date)!,fractions.get(o.fraction_id),o);return linkIndex.has(o.fraction_id)?linkGrain(row,linkIndex.get(o.fraction_id)??null):row;}));
  const displayedRevisions=$derived(Object.fromEntries(overview.flatMap(o=>{const d=o.current_date??o.latest_date;return d?[[o.fraction_id,details[d.id]??d]]:[];})));
  const rankedRows=$derived(rows.map(spot=>({...spot,values:{...spot.values,...rankedDateCells(displayedRevisions[spot.key])}})));
  const picked=$derived(rows.find(r=>r.key===selected)??null),fraction=$derived(fractions.get(selected??'')),entry=$derived(overview.find(o=>o.fraction_id===selected));
  const revision=$derived(entry?(details[(entry.current_date??entry.latest_date)?.id??'']??entry.current_date??entry.latest_date):null);
  const traceFractions=$derived.by(()=>{const dates=new Map(rows.map(row=>[row.key,row]));return [...fractions.values()].map(fraction=>({fraction,date:dates.get(fraction.id)}));});
  const traceSources=$derived(fraction?.sources.filter(source=>!source.retired_at)??[]);
  const traceSource=$derived(traceSources.find(source=>source.id===traceSourceId)??traceSources[0]);
  const preferredText=$derived(formatTimsPair(revision?.date68_ma,revision?.date68_2s_ma));
  onMount(()=>outbox.subscribe(entry=>{const row=overview.find(row=>entry.objectKey===`reduction:${row.fraction_id}`||row.runs.some(run=>entry.objectKey===`acquisition:${run.id}`));if(active&&row)void refreshFraction(row.fraction_id);}));
  const spike=$derived(batch?.spikes.find(s=>s.fraction_id===selected));
  const version=$derived(spike?batch?.spike_versions[spike.spike_version_id]:undefined);
  const capsules=$derived(Object.fromEntries((batch?.fractions??[]).map(f=>[f.id,f.capsule_label??String(f.capsule_number??'')])));
  const engineMeans=$derived(overview.flatMap(o=>{const revision=displayedRevisions[o.fraction_id];const result=resultObject(revision?.canonical_results);const mean=readEngineMean(result.weighted_mean??result.mean);return mean?[mean]:[];}));
  $effect(()=>{void source;void shell.timsReviewRequest;const ready=active&&identity.signedIn;untrack(()=>{summaries=[];legacy=false;cursor=null;search='';acquisitions=[];overview=[];details={};run='';selected=null;batch=null;sample='';samples=[];samplesLoaded=false;sampleLoading=false;sampleFractions=[];sampleBatches=[];registryCursor=batchCursor=null;if(ready)void loadRuns();});return ()=>{runGeneration++;sampleGeneration++;clearTimeout(searchTimer);clearTimeout(sampleTimer);replies.invalidate();records.invalidate();grainReplies.invalidate();};});
  async function loadRuns(more=false){
    const generation=++runGeneration,owner=source,query=search;busy=true;error='';
    const current=()=>generation===runGeneration&&owner===source&&query===search;
    try{
      const result=await runPage(query,more?cursor??undefined:undefined,legacy);
      if(!current())return;
      legacy=result.kind==='legacy';cursor=result.page.next;unavailable=false;
      if(result.kind==='summary')summaries=more?[...summaries,...result.page.items]:result.page.items;
      else acquisitions=more?[...acquisitions,...result.page.items]:result.page.items;
      if(shell.timsReviewRun){const requested=shell.timsReviewRun;summaries=[requested,...summaries.filter(s=>s.id!==requested.id)];run=requested.id;shell.timsReviewRun=null;}
      const trace=traceNavigation.request?.location;if(trace?.method==='tims'&&trace.runKey)run=trace.runKey;
      if(!runs.length&&scopeMode==='runs'){replies.invalidate();run='';overview=[];details={};selected=null;batch=null;}
      else if(runs.length&&!runs.some(r=>r.id===run)){if(trace?.method==='tims'&&trace.runKey)notice='The linked run is not in the loaded catalog. Load more runs to continue.';else run=runs[0].id;}
      if(scopeMode==='runs'&&(!more||result.kind==='legacy'))fractionReload++;
    }catch(e){if(current()){unavailable=reductionUnavailable(e);error=unavailable?'This server does not have TIMS results yet':String(e);}}
    finally{if(current())busy=false;}
  }
  function searchRuns(){
    clearTimeout(searchTimer);
    searchTimer=setTimeout(()=>{
      if(legacy){if(!runs.some(r=>r.id===run))run=runs[0]?.id??'';if(!run){replies.invalidate();overview=[];details={};selected=null;batch=null;}return;}
      void loadRuns();
    },250);
  }
  // One effect owns run loading. Catalog arrival and trace restoration can land
  // in the same flush; imperative loading in loadRuns used to race this effect
  // and overwrite an acknowledged trace selection with the first fraction.
  const fractionScope=$derived(selectedRun?JSON.stringify([run,selectedRun.id,legacy?selectedRun.fractionIds:null]):'');
  $effect(()=>{void fractionScope;void fractionReload;if(active&&scopeMode==='runs'&&fractionScope)untrack(()=>void loadFractions());});
  $effect(()=>{void sample;void scopeMode;if(active&&scopeMode==='samples'&&sample)untrack(()=>void loadFractions());});
  $effect(()=>{void source;if(active&&scopeMode==='samples'&&identity.signedIn)untrack(()=>{if(!samplesLoaded&&!sampleLoading)void loadSamples();});});
  $effect(()=>{const request=traceNavigation.request;if(!active||!request||request.sequence===lastTrace||request.location.method!=='tims')return;const target=request.location;untrack(()=>{const mode=target.runKey?'runs':'samples',unchanged=scopeMode===mode&&(target.runKey?run===target.runKey:sample===target.sampleId);lastTrace=request.sequence;scopeMode=mode;if(target.runKey)run=target.runKey;else sample=target.sampleId;tab='Grain & spots';if(!target.runKey&&!samples.some(row=>row.id===target.sampleId))samples=[{id:target.sampleId,name:'Linked sample'},...samples];if(unchanged){if(mode==='runs')fractionReload++;else void loadFractions();}});});
  $effect(()=>{if(active&&shell.timsReviewSamples)untrack(()=>{scopeMode='samples';shell.timsReviewSamples=false;});});
  async function loadSamples(more=false){
    const gen=++sampleGeneration,owner=source,query=sampleQuery;sampleLoading=true;sampleError='';
    try{const page=await resultPage<{id:string;name:string}>('/v1/samples',{q:query},more?sampleCursor??undefined:undefined);if(gen!==sampleGeneration||owner!==source)return;samples=more?[...samples,...page.items]:page.items;if(sample&&!samples.some(row=>row.id===sample))samples=[{id:sample,name:sampleFractions.find(row=>row.sample.id===sample)?.sample.name??'Linked sample'},...samples];samplesLoaded=true;sampleCursor=page.next;if(!sample&&samples.length)sample=samples[0].id;}
    catch(e){if(gen===sampleGeneration&&owner===source)sampleError=String(e);}finally{if(gen===sampleGeneration&&owner===source)sampleLoading=false;}
  }
  function searchSamples(){clearTimeout(sampleTimer);sampleTimer=setTimeout(()=>void loadSamples(),250);}
  function changeScope(value:string){if(value===scopeMode)return;scopeMode=value;replies.invalidate();overview=[];details={};selected=null;batch=null;error=notice='';}

  async function loadFractions(more=false){
    replies.invalidate();const current=replies.capture();
    if(scopeMode==='runs'&&!selectedRun||scopeMode==='samples'&&!sample)return;
    busy=true;error='';notice='';
    if(!more){overview=[];details={};selected=null;batch=null;hidden=new Set();fractionChunk=0;fractionCursor=null;sampleFractions=[];sampleBatches=[];registryCursor=batchCursor=null;grainReplies.invalidate();runLinks=null;linksBusy=false;knownFractions={};}
    const requestedChunk=more&&!fractionCursor?fractionChunk+1:fractionChunk;
    const ids=(selectedRun?.fractionIds??[]).slice(requestedChunk*500,(requestedChunk+1)*500);
    if(scopeMode==='runs'&&legacy&&!ids.length){busy=false;notice='This run has no linked fractions.';return;}
    try{
      if(scopeMode==='samples'){
        const reads=sampleRequests(sample,{results:fractionCursor,registry:registryCursor,batches:batchCursor},more);
        await Promise.all(reads.map(async([kind,promise])=>{try{const page=await promise;if(!current())return;if(kind==='results'){overview=more?[...overview,...page.items as FractionReview[]]:page.items as FractionReview[];fractionCursor=page.next;const notes=await dateDetails((page.items as FractionReview[]).flatMap(o=>o.current_date?[o.current_date.id]:o.latest_date?[o.latest_date.id]:[]),items=>{if(current())details={...details,...Object.fromEntries(items.map(d=>[d.id,d]))};});if(current()&&notes.length)notice=notes.join(' ');}else if(kind==='registry'){sampleFractions=more?[...sampleFractions,...page.items as FractionOut[]]:page.items as FractionOut[];registryCursor=page.next;}else{sampleBatches=more?[...sampleBatches,...page.items as BatchOut[]]:page.items as BatchOut[];batchCursor=page.next;}}catch(e){if(current())error=[error,String(e)].filter(Boolean).join(' ');}}));
        if(!current())return;
        const tracing=await finishTrace(current);
        if(!current())return;
        if(!tracing&&!fractions.has(selected??''))selected=sampleFractions[0]?.id??rows[0]?.key??null;
        return;
      }
      const p=await reduction.fractions(legacy?{fraction_ids:ids.join(',')}:{run_key:selectedRun!.id},more?fractionCursor??undefined:undefined);
      if(!current())return;fractionChunk=requestedChunk;overview=more?[...overview,...p.items]:p.items;fractionCursor=p.next;
      if(!rows.some(row=>row.key===selected)&&!fractions.has(selected??''))selected=rows[0]?.key??null;
      if(legacy&&(fractionChunk+1)*500<selectedRun!.fractionIds.length)notice='More fraction groups are available. Load more fractions to continue.';
      const notes=await dateDetails(p.items.flatMap(o=>o.current_date?[o.current_date.id]:o.latest_date?[o.latest_date.id]:[]),items=>{if(current())details={...details,...Object.fromEntries(items.map(d=>[d.id,d]))};});
      if(current())notice=[notice,...notes].filter(Boolean).join(' ');
      if(current())await finishTrace(current);
    }catch(e){if(current()){unavailable=reductionUnavailable(e);error=unavailable?'This server does not have TIMS results yet':String(e);}}
    finally{if(current())busy=false;}
  }
  async function finishTrace(current:()=>boolean){
    const request=traceNavigation.request;if(!request||request.location.method!=='tims')return false;
    const target=request.location;
    if(target.runKey?scopeMode!=='runs'||run!==target.runKey:scopeMode!=='samples'||sample!==target.sampleId)return false;
    try{
      const resolved=await traceFractionTarget(target.fractionId,target.sampleId,[...fractions.values()],overview,scopeMode==='runs');
      if(!current()||traceNavigation.request?.sequence!==request.sequence)return true;
      const fraction=resolved.fraction;
      if(fraction&&!sampleFractions.some(row=>row.id===fraction.id))sampleFractions=[...sampleFractions,fraction];
      if(resolved.row&&!overview.some(row=>row.fraction_id===resolved.row!.fraction_id))overview=[...overview,resolved.row];
      selected=target.fractionId;
      const date=resolved.row?.current_date??resolved.row?.latest_date;
      if(date&&!details[date.id]){const notes=await dateDetails([date.id],items=>{if(current())details={...details,...Object.fromEntries(items.map(row=>[row.id,row]))};});if(current()&&notes.length)notice=notes.join(' ');}
      if(current())traceNavigation.acknowledge(request.sequence);
    }catch(e){if(current()){selected=null;error=String(e);traceNavigation.acknowledge(request.sequence);}}
    return true;
  }
  // The sample view owns the registry pages. Colour and trace consume those
  // same rows; their Load more action only pages the independent loose list.
  $effect(()=>{const registry=sampleFractions;if(scopeMode==='samples')untrack(()=>{if(runLinks)runLinks={...runLinks,fractions:registry,fractionNext:null};});});
  $effect(()=>{
    const needed=needsSampleGrainLinks(readColour(viewerRead('plot-colour')),tab==='Grain & spots',traceSources);
    void overview;void sampleFractions;void source;void scopeMode;void sample;
    if(active&&needed&&!busy)untrack(()=>{if(!runLinks&&!linksBusy)void loadRunGrainLinks();});
  });
  async function loadRunGrainLinks(more=false){
    const samples=scopeMode==='samples'?[sample]:[...new Set(overview.map(o=>o.sample_id))];if(samples.length!==1||!samples[0])return;
    const current=grainReplies.capture();linksBusy=true;
    try{const links=await sampleGrainLinks(samples[0],more?runLinks??undefined:undefined,scopeMode==='samples'?{items:sampleFractions,next:null}:undefined);if(current())runLinks=scopeMode==='samples'?{...links,fractions:sampleFractions,fractionNext:null}:links;}
    finally{if(current())linksBusy=false;}
  }
  // A delivered explicit edit refreshes only its loaded fraction, preserving the
  // workspace selection and all other loaded pages. This is not a row-read loop.
  async function refreshFraction(id:string){
    const current=replies.capture();
    try{
      const page=await reduction.overview({fraction_ids:[id]});if(!current())return;
      const fresh=page.items[0];if(!fresh)return;
      overview=overview.map(row=>row.fraction_id===id?fresh:row);
      for(const date of overviewRevisions(fresh.current_date,fresh.latest_date))if(details[date.id])details={...details,[date.id]:{...details[date.id],...date}};
      const notes=await dateDetails(overviewRevisions(fresh.current_date,fresh.latest_date).map(date=>date.id),items=>{if(current())details={...details,...Object.fromEntries(items.map(date=>[date.id,date]))};});
      if(current()&&notes.length)notice=notes.join(' ');
    }catch(e){if(current())error=String(e);}
  }
  $effect(()=>{
    const batchId=entry?.batch_id??sampleFractions.find(row=>row.id===selected)?.batch_id;void source;
    if(!active||!batchId){batch=null;return;}
    let current=true;untrack(()=>{batch=null;batchError='';});
    void tims.batch(batchId).then(b=>{if(current)batch=b;}).catch(e=>{if(current)batchError=String(e);});
    return ()=>{current=false;};
  });
  // Loading spots decorates fractions/sources with registered grain identities.
  // Track the request's scalar identity, not those newly allocated objects, or
  // clearing linkedSpots here invalidates this effect again in the same flush.
  const recordsScope=$derived(JSON.stringify([selected,tab,source,fraction?.id,traceSource?.id,traceSource?.mount_id,looseGrains.get(traceSource?.loose_grain_id??'')?.grain]));
  $effect(()=>{void recordsScope;if(active&&selected)untrack(()=>{history=[];dateHistory=[];historyCursor=datesCursor=null;linkedSpots=[];linkedCursor=null;historyError=linkedError='';if(tab==='History')void loadHistory();if(tab==='Grain & spots')void loadSpots();});return ()=>records.invalidate();});
  async function loadHistory(more=false){
    const current=records.capture();if(!selected)return;
    const jobs:[string,Promise<{items:unknown[];next:string|null}>][]=[];
    if(!more||historyCursor)jobs.push(['edits',resultPage<HistoryRow>(`/v1/history/fraction/${encodeURIComponent(selected)}`,{},more?historyCursor??undefined:undefined)]);
    if(!more||datesCursor)jobs.push(['dates',reduction.dates(selected,more?datesCursor??undefined:undefined)]);
    await Promise.all(jobs.map(async([kind,p])=>{try{const data=await p;if(!current())return;if(kind==='edits'){history=more?[...history,...data.items as HistoryRow[]]:data.items as HistoryRow[];historyCursor=data.next;}else{dateHistory=more?[...dateHistory,...data.items as DateRevision[]]:data.items as DateRevision[];datesCursor=data.next;}}catch(e){if(current())historyError=[historyError,reductionUnavailable(e)?`${kind==='edits'?'Edit':'Reduction revision'} history is not available on this server.`:String(e)].filter(Boolean).join(' ');}}));
  }

  async function loadSpots(more=false){
    const current=records.capture(),mount=traceSource?.mount_id;
    if(!mount){linkedError='No linked source mount recorded.';return;}
    try{const p=await resultRead<{spots?:Record<string,unknown>[];rows?:Record<string,unknown>[]} | Record<string,unknown>[]>(`/v1/mounts/${encodeURIComponent(mount)}/results?${new URLSearchParams({limit:'200',...(more&&linkedCursor?{after:linkedCursor}:{})})}`);if(!current())return;
      const source=traceSource,object=resultObject(p.body);const raw=Array.isArray(p.body)?p.body:(Array.isArray(object.spots)?object.spots:Array.isArray(object.rows)?object.rows:[]) as Record<string,unknown>[];const list=raw.map(r=>normalise(r)).filter(r=>source&&sourceHasSpot(source,r));linkedSpots=more?[...linkedSpots,...list]:list;linkedCursor=p.next;
    }catch(e){if(current())linkedError=String(e);}
  }
  function select(row:ReviewSpot){selected=row.key;}
  const style=$derived((marks:import('./plot-data').Mark[])=>marks.map(m=>{const polygon=mode==='tw'?timsTwPolygon(m.spot):undefined;return {...m,strokeWidth:2,...(polygon?{ellipse:undefined,polygon}:(mode==='tw'?m.spot.values.tw_rho==null:m.spot.values.err_corr==null)?{ellipse:undefined,polygon:undefined}:{})};}));
  function tabKey(e:KeyboardEvent){const tabs=['Capsule','Spike','Blanks','Grain & spots','Metadata','History'];if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();tab=tabs[e.key==='Home'?0:e.key==='End'?5:(tabs.indexOf(tab)+(e.key==='ArrowRight'?1:5))%6];(e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)?.focus();}
</script>
<div class="tims-review">
  {#snippet header(layoutActions:Snippet)}
  <div class="run-picker" data-design-header="review-tims" use:fitHeader><h1><MethodIcon kind="tims" size={24} />Review</h1>
    {@render methods()}
    {#if scopeMode==='runs'}<label class="run-label"><span class="run-caption">TIMS run</span><select aria-label="TIMS run" bind:value={run} disabled={unavailable||!runs.length}>{#each runs as r}<option value={r.id}>{r.label}</option>{/each}</select></label>
      <input type="search" placeholder="Search runs" aria-label="Search TIMS runs" bind:value={search} oninput={searchRuns} />
      <button class="btn" disabled={busy} onclick={()=>loadRuns()}>Refresh runs</button>
      <button class="btn run-more" class:unavailable={!cursor} aria-hidden={!cursor} tabindex={cursor?0:-1} disabled={busy||!cursor} onclick={()=>loadRuns(true)}>Load more runs</button>
    {:else}<label class="run-label"><span class="run-caption">Sample</span><select aria-label="TIMS sample" bind:value={sample}>{#each samples as row}<option value={row.id}>{row.name}</option>{/each}</select></label><button class="btn" disabled={busy} onclick={()=>loadFractions()}>Refresh sample</button>{/if}
    {@render sampleSearch?.()}
    <div class="layout-actions">{@render layoutActions()}</div>
  </div>
  <!-- Keep view scope and status in the reserved track so run controls fit one header row. -->
  <div class="run-tools">
    <SegmentedControl label="TIMS view" value={scopeMode} onchange={value=>{changeScope(value);void usageSave('review-tims',{timsView:value as 'runs'|'samples'});}} options={[{value:'runs',label:'By run'},{value:'samples',label:'By sample'}]} size="small" />
    <span class="run-count muted" title={`${rows.length} fractions in loaded run`}>{rows.length} fractions</span>
    <div class="status" role="status">{error||notice||(busy?'Loading stored TIMS results…':'')}{#if fractionCursor||scopeMode==='samples'&&(registryCursor||batchCursor)||scopeMode==='runs'&&(selectedRun&&(fractionChunk+1)*500<selectedRun.fractionIds.length)}<button class="btn" disabled={busy} onclick={()=>loadFractions(true)}>Load more fractions</button>{/if}</div>
  </div>
  {/snippet}
  {#snippet concordia()}<ConcordiaPlot compact viewer="review-tims-band" rows={rows} {selected} onselect={select} hidden={hidden} onhide={keys=>hidden=new Set([...hidden,...keys])} onrestore={()=>hidden=new Set()} bind:mode styleMarks={style} />{/snippet}
  {#snippet ranked()}<RankedDates rows={rankedRows} {selected} onselect={select} {engineMeans} tims />{/snippet}
  {#snippet left()}
    <ColourControl {rows} note={linksBusy?'Reading registered grain links…':scopeMode==='runs'&&new Set(overview.map(o=>o.sample_id)).size>1?'For a run with several samples, grain links are available from inspected capsule batches only. Grey also includes links not yet served and fractions containing several grains.':scopeMode==='samples'&&registryCursor?'More registered fractions are available. Load more fractions to continue.':runLinks?.fractionNext||runLinks?.looseNext?'More registered links are available. Load more grain links to continue.':'Grey includes analyses without an available single registered grain link.'} />
    {#if runLinks?.notes.length}<p class="muted" role="status">{runLinks.notes.join(' ')}</p>{/if}
    {#if runLinks&&(runLinks.fractionNext||runLinks.looseNext||runLinks.notes.length)}<button class="btn" disabled={linksBusy} onclick={()=>loadRunGrainLinks(!runLinks?.notes.length)}>Load more grain links</button>{/if}
    {#if scopeMode==='samples'}<div class="sample-picker"><label>Search samples <input type="search" aria-label="Search TIMS samples" bind:value={sampleQuery} oninput={searchSamples} /></label><div role="list" aria-label="TIMS samples">{#each samples as item (item.id)}<button class="sample-choice" aria-current={sample===item.id?'true':undefined} onclick={()=>sample=item.id}>{item.name}</button>{/each}</div>{#if sampleError}<button class="btn" disabled={sampleLoading} onclick={()=>loadSamples()}>Retry samples</button>{/if}{#if sampleCursor}<button class="btn" disabled={sampleLoading} onclick={()=>loadSamples(true)}>Load more samples</button>{/if}<p class="muted" role="status">{sampleError||(!samples.length?(sampleLoading?'Loading samples…':'No samples in this page.'):'')}</p></div>{/if}
    {#if batch}<p class="small muted"><Facts values={{Set: batch.capsule_set.name, Started: displayDate(batch.started_on), Colours: 'status'}} /></p><div class="puck"><PuckSet {batch} geometry={{}} geometryError="" selected={fraction?.capsule_number??null} statusColour onselect={position=>{const id=batch?.capsule_map[String(position)];const row=rows.find(r=>r.key===id);if(row)select(row);}} compact miniature /></div>
      <h3>Chemistry calendar</h3>
      {#each batch.steps as step}
        {@const record=batch.fraction_step_records.find(r=>r.fraction_id===selected&&r.step_id===step.id)}
        {@const schedule={method_code:step.method_code,step_name:step.method_name,minerals:[fraction?.mineral??''],temperature_c:finiteCell(record?.parameters.temperature_c??step.parameters.temperature_c),parameters:{...step.parameters,...record?.parameters}}}
        <div class="chem"><strong>{stepCode(schedule).label}</strong><Facts values={{Date: displayDate(record?.performed_on??record?.performed_at??step.performed_on??batch.schedule?.find(s=>s.step_id===step.id)?.date), Method: step.method_name, Status: record?.skipped ? 'skipped' : null, Outcome: record?.outcome}} /></div>
      {/each}
    {:else}<p class="muted">{batchError||'Select a fraction to view its capsule set and chemistry.'}</p>{/if}
  {/snippet}
  {#snippet right()}
    <p class="identity"><Facts values={{Fraction: fraction?.name??picked?.label??'Select a fraction', Capsule: fraction?.capsule_label??'Not recorded'}} /><br /><strong title={timsPairTitle(revision?.date68_ma,revision?.date68_2s_ma)}>{preferredText}{preferredText!=='–'?' Ma':''}</strong></p>
    <div class="inspector-tabs" role="tablist" aria-label="Fraction details">{#each ['Capsule','Spike','Blanks','Grain & spots','Metadata','History'] as name}<button role="tab" data-tab={name} aria-selected={tab===name} tabindex={tab===name?0:-1} onkeydown={tabKey} onclick={()=>tab=name}>{name}</button>{/each}</div>
    <div class="inspector" role="tabpanel" aria-label={tab}>
    {#if detailOpen && selected && fraction}<ReductionDetail fraction={selected} lab={fraction.lab_id} onclose={()=>detailOpen=false} />{:else}
    {#if entry}<section class="stack revision-states" aria-label="TIMS revision states">
      {#each overviewRevisions(entry.current_date,entry.latest_date) as date}<div><ReductionRevision revision={date} /><ReductionDates {date} chemistry={false} /></div>{:else}<StatusChip text="None" />{/each}
      <div class="row">Ratios {#each overviewRevisions(entry.current_ratio,entry.latest_ratio) as ratio}<StatusChip {...revisionState(ratio)} />{:else}<StatusChip text="None" />{/each}</div>
      <button class="btn" disabled={!fraction} onclick={()=>detailOpen=true}>Review fraction {entry.name}</button>
    </section>{/if}
    <CommonPbBasis stored={revision} />
    {#if tab==='Capsule'}<dl><dt>Set</dt><dd>{fraction?.capsule_set_name??batch?.capsule_set.name??'not recorded'}</dd><dt>Position</dt><dd>{fraction?.capsule_number??'not recorded'}</dd><dt>Batch</dt><dd>{batch?.started_on ? displayDate(batch.started_on) : entry?.batch_id??'not recorded'}</dd><dt>Status</dt><dd>{fraction?.status??'not recorded'}</dd><dt>Sample weight</dt><dd>{sampleWeightLabel(fraction)}</dd><dt>Revision</dt><dd><Facts values={{ID: revision?.id??'not recorded', State: revision?.is_current?'current':revision?.ever_approved?'previously approved':'draft', Staleness: revision?.is_stale?'stale':null}} /></dd></dl>
    {:else if tab==='Spike'}<dl><dt>Solution</dt><dd>{version?.solution_name??'not recorded'}</dd><dt>Pinned version</dt><dd>{version?.version??revision?.spike_version_id??'not recorded'}</dd><dt>Weight (g)</dt><dd>{spike?.spike_weight_g??'not recorded'} ± {spike?.weight_uncertainty_g??'not recorded'}</dd></dl>{#each spike?.tracer??[] as amount}<p>{amount.isotope}: {amount.mol} ± {amount.mol_u1s??'not recorded'} mol (1σ)</p>{/each}{#if !spike?.tracer?.length}<p class="muted">Tracer moles not recorded.</p>{/if}
    {:else if tab==='Blanks'}{#if batch&&fraction?.capsule_number}<BlankHistory sets={[batch.capsule_set]} lab={batch.lab_id} active={active&&tab==='Blanks'} capsule={{set:batch.capsule_set_id,position:fraction.capsule_number}} currentUse={fraction.id} readonly />{:else}<p>Capsule use not recorded for this fraction.</p>{/if}
    {:else if tab==='Grain & spots'}
      {#if traceSources.length>1}<label>Registered source <select aria-label="Grain trace source" bind:value={traceSourceId} >{#each traceSources as item}<option value={item.id}>{item.grain_label??item.spot_label??item.id}</option>{/each}</select></label>{/if}
      {#if traceSource&&fraction}<GrainTrace source={traceSource} spots={linkedSpots} fractions={traceFractions} origin={{method:'tims',fractionId:fraction.id,sampleId:fraction.sample.id,runKey:scopeMode==='runs'?run:undefined}} enabled={active} />{:else}<p class="muted">No registered grain link.</p>{/if}
      {#if linkedError}<p class="muted" role="status">{linkedError}</p>{/if}{#if linkedCursor}<button class="btn" onclick={()=>loadSpots(true)}>Load more linked results</button>{/if}
    {:else if tab==='Metadata'}<dl>{#each [['Sample',fraction?.sample.name??picked?.sampleName],['Mineral',fraction?.mineral],['Mount',fraction?.sources[0]?.mount_label??fraction?.sources[0]?.mount_id],['Picked by',resultObject(revision?.canonical_results).picked_by],['Picked at',resultObject(revision?.canonical_results).picked_at],['Spiked by',spike?.weighed_by_name],['Spiked at',spike?.weighed_at],['Measured by',resultObject(revision?.canonical_results).measured_by],['Analysis date',scopeMode==='runs'?selectedRun?.date:entry?.runs[0]?.acquired_at?.slice(0,10)],['Revision author',revision?.created_by_name]] as [label,value]}<dt>{label}</dt><dd>{typeof label==='string' && ['Picked at','Spiked at','Analysis date'].includes(label) && typeof value==='string' ? displayDate(value) : basisValue(value)}</dd>{/each}</dl>{#if batch&&selected}<TimsMethods {batch} fractionId={selected} />{:else}<p class="muted">Recorded methods are available after the batch loads.</p>{/if}
    {:else}<p class="muted">{historyError}</p>{#each dateHistory as d}<p><Facts values={{Created: formatRunTime(d.created_at), Person: d.created_by_name??'Unknown person', State: revisionState(d).text}} /><small>{d.id}</small></p>{/each}{#each history as h}<p>{basisValue(h)}</p>{/each}{#if historyCursor||datesCursor}<button class="btn" onclick={()=>loadHistory(true)}>Load more history</button>{/if}{#if !dateHistory.length&&!history.length}<p>No history recorded in the loaded pages.</p>{/if}{/if}
    {/if}</div>
  {/snippet}
  {#snippet bottom()}{#if scopeMode==='samples'}<TimsSampleFractions fractions={sampleFractions} results={overview} batches={sampleBatches} {selected} onselect={id=>selected=id} />{:else}<ResultsTable {rows} {selected} onselect={select} {capsules} timsRevisions={displayedRevisions} />{/if}{/snippet}
  <PlotWorkspace {header} visibility viewer="review-tims" leftTitle={scopeMode==='samples'?'Samples & chemistry':'Capsules & chemistry'} bottomTitle={scopeMode==='samples'?'Sample TIMS fractions':'Individual results'} {left} {right} {bottom} plots={[{id:'concordia',title:'Concordia',content:concordia},{id:'ranked',title:'Ranked dates (± 2σ)',content:ranked}]} />
</div>
<style>
.tims-review{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;padding:6px 10px;gap:4px;overflow:hidden}
.run-picker{display:flex;flex-wrap:nowrap;gap:6px;align-items:center;flex:none;min-width:0;min-height:var(--control-height);height:auto;font-size:var(--font-label)}
.run-picker h1{display:flex;align-items:center;gap:6px;font-size:var(--font-title);margin:0;flex:none}
.run-tools{flex-wrap:wrap;height:auto;min-height:var(--control-height);flex:none;display:flex;align-items:center;gap:6px;min-width:0;font-size:var(--font-label)}
.run-picker input{width:125px;min-width:70px}
.run-picker>.btn,.run-count{flex:none}
.run-more.unavailable{visibility:hidden;pointer-events:none}
.layout-actions{margin-left:auto;display:flex;align-items:center;gap:5px;flex:none}
.run-count{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.run-picker .run-label{flex:1 1 260px;min-width:min(130px,100%)}
.run-caption{white-space:nowrap}
.run-picker select{width:100%;min-width:0}
.run-picker label{display:flex;gap:4px;align-items:center;min-width:0}
.btn{font-size:var(--font-label);padding:3px 8px;white-space:nowrap}
.status{height:var(--control-height);min-width:0;flex:1;display:flex;align-items:center;gap:6px;font-size:var(--font-label);overflow:auto;overflow-wrap:anywhere}
.puck{min-height:225px;flex:none;display:flex;min-width:0;overflow:hidden}
@media(max-width:1100px){.run-caption{display:none}.run-picker{gap:4px}.run-picker input{max-width:100px;width:105px}.run-label{flex:1 1 160px}}
h3{font-size:var(--font-label);font-weight:600;color:var(--text);margin:10px 0 4px;padding-top:8px;border-top:1px solid var(--hairline)}
.chem{border-top:1px solid var(--hairline);padding:7px 0;font-size:var(--font-label);display:flex;flex-direction:column;gap:3px}
h3 + .chem{border-top:0;padding-top:4px}
.chem strong{font-weight:600;color:var(--text)}
small{display:block;color:var(--text-faint);overflow-wrap:anywhere;margin-top:2px}
.identity{min-height:53px;flex:none;margin:0;padding:2px 2px 6px;font-size:var(--font-label);line-height:1.4;overflow-wrap:anywhere}
.identity strong{display:inline-block;margin-top:2px;font-size:var(--font-heading);font-weight:650;color:var(--text);font-variant-numeric:tabular-nums;letter-spacing:-0.01em}
.inspector-tabs{display:flex;flex-wrap:wrap;align-items:stretch;flex:none;gap:0 2px;padding:0;margin:0;border-bottom:1px solid var(--hairline)}
.inspector-tabs button{font:inherit;font-size:var(--font-label);font-weight:500;flex:0 0 auto;min-height:var(--control-compact);border:0;border-bottom:2px solid transparent;border-radius:var(--radius-sm) var(--radius-sm) 0 0;background:transparent;color:var(--text-muted);padding:5px 8px;min-width:0;max-width:100%;line-height:1.3;white-space:nowrap;cursor:pointer}
.inspector-tabs button:hover{color:var(--text);background:var(--row-hover)}
.inspector-tabs button:active{background-image:linear-gradient(var(--press),var(--press))}
.inspector-tabs button:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
.inspector-tabs [aria-selected=true]{color:var(--accent);border-bottom-color:var(--accent);font-weight:600}
.inspector{flex:1;min-height:0;overflow:auto;padding:6px 2px 8px;font-size:var(--font-label);overflow-wrap:anywhere}
.inspector p{margin:7px 0;line-height:1.45}
.revision-states{gap:8px;padding:4px 0 10px;margin-bottom:8px;border-bottom:1px solid var(--hairline);max-width:560px}
.revision-states .row{gap:8px;align-items:center;color:var(--text-muted)}
.revision-states .btn{align-self:flex-start;border-radius:var(--radius-sm);padding:4px 12px;font-weight:550}
dl{display:grid;grid-template-columns:minmax(96px,128px) minmax(0,1fr);gap:7px 12px;margin:10px 0;max-width:560px}
dt{color:var(--text-muted);font-weight:450;line-height:1.45}
dd{margin:0;color:var(--text);line-height:1.45;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.sample-picker{flex:none;min-width:0;display:grid;gap:6px;padding-bottom:8px;margin-bottom:6px;border-bottom:1px solid var(--hairline);font-size:var(--font-label)}
.sample-picker label{display:flex;flex-direction:column;gap:4px;color:var(--text-muted)}
.sample-picker input{width:100%;min-width:0}
.sample-picker [role=list]{max-height:180px;overflow:auto;display:flex;flex-direction:column;gap:1px}
.sample-choice{display:block;width:100%;font:inherit;font-weight:500;text-align:left;padding:5px 8px;border:0;border-left:2px solid transparent;border-radius:0 var(--radius-sm) var(--radius-sm) 0;background:transparent;color:var(--text);overflow-wrap:anywhere;cursor:pointer}
.sample-choice:hover{background:var(--row-hover)}
.sample-choice[aria-current=true]{border-color:var(--accent);background:var(--accent-soft);color:var(--accent);font-weight:600}
.sample-choice:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
</style>
