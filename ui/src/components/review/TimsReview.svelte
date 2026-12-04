<script lang="ts">
  import ColourControl from './ColourControl.svelte';
  import { GRAIN_COLOUR, readColour, linkGrain } from '../../lib/grain-colour';
  import { sampleGrainLinks, grainLinkIndex, type GrainLinks } from '../../lib/grain-links-api';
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
  import GrainImage from '../tims/GrainImage.svelte';
  import { outbox } from '../../lib/outbox.svelte';
  import { identity } from '../../lib/identity.svelte';
  import { tims, type BatchDetail, type FractionOut, type HistoryRow } from '../../lib/tims-api';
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
  let {active,methods}:{active:boolean;methods:Snippet}=$props();
  setContext(GRAIN_COLOUR, {mode:()=>readColour(viewerRead('plot-colour'))});
  setContext('upbstudio.review-visible',()=>active);
  setContext(PLOT_VISIBILITY,{hidden:()=>new Set(),samples:()=>undefined});
  let summaries=$state<RunSummary[]>([]),legacy=$state(false),runGeneration=0,searchTimer:ReturnType<typeof setTimeout>;
  let acquisitions=$state<Acquisition[]>([]),cursor=$state<string|null>(null),run=$state(''),search=$state('');
  let overview=$state<FractionReview[]>([]),details=$state<Record<string,DateRevision>>({}),fractionCursor=$state<string|null>(null),fractionChunk=$state(0);
  let selected=$state<string|null>(null),batch=$state<BatchDetail|null>(null),busy=$state(false),error=$state(''),unavailable=$state(false),notice=$state('');
  let detailOpen=$state(false);
  $effect(()=>{void selected; detailOpen=false;});
  let hidden=$state.raw(new Set<string>());
  let mode=$state<ConcordiaMode>('wetherill'),tab=$state('Capsule');
  let history=$state<HistoryRow[]>([]),dateHistory=$state<DateRevision[]>([]),historyCursor=$state<string|null>(null),datesCursor=$state<string|null>(null),historyError=$state('');
  let linkedSpots=$state<ReviewSpot[]>([]),linkedCursor=$state<string|null>(null),linkedError=$state(''),batchError=$state('');
  const replies=new ReplyScope(()=>run),records=new ReplyScope(()=>[run,selected,tab]);
  const source=$derived(JSON.stringify([identity.target?.server,identity.account?.id,identity.revision]));
  const runs=$derived(legacy?runGroups(acquisitions).filter(r=>`${r.date}; ${r.instrument || 'Instrument not recorded'}`.toLowerCase().includes(search.toLowerCase())):summaries.map(r=>({id:r.id,date:r.analysis_date??'Unknown analysis date',instrument:r.instrument,label:`Date: ${displayDate(r.analysis_date)}. Instrument: ${r.instrument||'Not recorded'}. Fractions: ${r.fraction_count}`,fractionIds:[] as string[]}))),selectedRun=$derived(runs.find(r=>r.id===run));
  let knownFractions=$state<Record<string,FractionOut>>({}), runLinks=$state<GrainLinks|null>(null), linksBusy=$state(false);
  const linkIndex=$derived(grainLinkIndex(runLinks?[runLinks]:[],linkedSpots));
  const sourceFractions=$derived(new Map([...(runLinks?.fractions??[]),...Object.values(knownFractions)].map(f=>[f.id,f])));
  $effect(()=>{void source;void run;untrack(()=>{knownFractions={};runLinks=null;linksBusy=false;});});
  $effect(()=>{const loaded=batch?.fractions;if(loaded)untrack(()=>knownFractions={...knownFractions,...Object.fromEntries(loaded.map(f=>[f.id,f]))});});
  const rows=$derived(overview.filter(o=>o.current_date||o.latest_date).map(o=>{const row=timsSpot(details[(o.current_date??o.latest_date)!.id]??(o.current_date??o.latest_date)!,sourceFractions.get(o.fraction_id),o);return linkIndex.has(o.fraction_id)?linkGrain(row,linkIndex.get(o.fraction_id)??null):row;}));
  const displayedRevisions=$derived(Object.fromEntries(overview.flatMap(o=>{const d=o.current_date??o.latest_date;return d?[[o.fraction_id,details[d.id]??d]]:[];})));
  const picked=$derived(rows.find(r=>r.key===selected)??null),fraction=$derived(batch?.fractions.find(f=>f.id===selected)),entry=$derived(overview.find(o=>o.fraction_id===selected));
  const revision=$derived(entry?(details[(entry.current_date??entry.latest_date)?.id??'']??entry.current_date??entry.latest_date):null);
  const preferredText=$derived(formatTimsPair(revision?.date68_ma,revision?.date68_2s_ma));
  onMount(()=>outbox.subscribe(entry=>{const row=overview.find(row=>entry.objectKey===`reduction:${row.fraction_id}`||row.runs.some(run=>entry.objectKey===`acquisition:${run.id}`));if(active&&row)void refreshFraction(row.fraction_id);}));
  const spike=$derived(batch?.spikes.find(s=>s.fraction_id===selected));
  const version=$derived(spike?batch?.spike_versions[spike.spike_version_id]:undefined);
  const capsules=$derived(Object.fromEntries((batch?.fractions??[]).map(f=>[f.id,f.capsule_label??String(f.capsule_number??'')])));
  const mean=$derived.by(()=>{const result=resultObject(revision?.canonical_results);const m=resultObject(result.mean??result.weighted_mean);const value=finiteCell(m.value??m.date68_ma);return value===null?null:{value,two_sigma:finiteCell(m.two_sigma??m.date68_2s_ma)};});
  $effect(()=>{void source;void shell.timsReviewRequest;if(active&&identity.signedIn)untrack(()=>{summaries=[];legacy=false;cursor=null;search='';acquisitions=[];overview=[];details={};run='';selected=null;batch=null;void loadRuns();});return ()=>{runGeneration++;clearTimeout(searchTimer);replies.invalidate();records.invalidate();};});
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
      if(!runs.length){replies.invalidate();run='';overview=[];details={};selected=null;batch=null;}
      else if(!runs.some(r=>r.id===run))run=runs[0].id;
      else if(!more||result.kind==='legacy')await loadFractions();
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
  $effect(()=>{void run;if(active&&run)untrack(()=>void loadFractions());});
  async function loadFractions(more=false){
    replies.invalidate();const current=replies.capture();
    if(!selectedRun)return;
    busy=true;error='';notice='';
    if(!more){overview=[];details={};selected=null;batch=null;hidden=new Set();fractionChunk=0;fractionCursor=null;}
    const requestedChunk=more&&!fractionCursor?fractionChunk+1:fractionChunk;
    const ids=selectedRun.fractionIds.slice(requestedChunk*500,(requestedChunk+1)*500);
    if(legacy&&!ids.length){busy=false;notice='This run has no linked fractions.';return;}
    try{
      const p=await reduction.fractions(legacy?{fraction_ids:ids.join(',')}:{run_key:selectedRun.id},more?fractionCursor??undefined:undefined);
      if(!current())return;fractionChunk=requestedChunk;overview=more?[...overview,...p.items]:p.items;fractionCursor=p.next;
      if(!runLinks&&!linksBusy&&new Set(overview.map(o=>o.sample_id)).size===1)void loadRunGrainLinks();
      if(!rows.some(row=>row.key===selected))selected=rows[0]?.key??null;
      if(legacy&&(fractionChunk+1)*500<selectedRun.fractionIds.length)notice='More fraction groups are available. Load more fractions to continue.';
      const notes=await dateDetails(p.items.flatMap(o=>o.current_date?[o.current_date.id]:o.latest_date?[o.latest_date.id]:[]),items=>{if(current())details={...details,...Object.fromEntries(items.map(d=>[d.id,d]))};});
      if(current())notice=[notice,...notes].filter(Boolean).join(' ');
    }catch(e){if(current()){unavailable=reductionUnavailable(e);error=unavailable?'This server does not have TIMS results yet':String(e);}}
    finally{if(current())busy=false;}
  }
  async function loadRunGrainLinks(more=false){
    const samples=[...new Set(overview.map(o=>o.sample_id))];if(samples.length!==1)return;
    const current=replies.capture();linksBusy=true;
    try{const links=await sampleGrainLinks(samples[0],more?runLinks??undefined:undefined);if(current()){runLinks=links;if(links.notes.length)notice=links.notes.join(' ');}}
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
    const batchId=entry?.batch_id;void source;
    if(!active||!batchId){batch=null;return;}
    let current=true;untrack(()=>{batch=null;batchError='';});
    void tims.batch(batchId).then(b=>{if(current)batch=b;}).catch(e=>{if(current)batchError=String(e);});
    return ()=>{current=false;};
  });
  $effect(()=>{void selected;void tab;void source;void fraction?.id;if(active&&selected)untrack(()=>{history=[];dateHistory=[];historyCursor=datesCursor=null;linkedSpots=[];linkedCursor=null;historyError=linkedError='';if(tab==='History')void loadHistory();if(tab==='Grain & spots')void loadSpots();});return ()=>records.invalidate();});
  async function loadHistory(more=false){
    const current=records.capture();if(!selected)return;
    const jobs:[string,Promise<{items:unknown[];next:string|null}>][]=[];
    if(!more||historyCursor)jobs.push(['edits',resultPage<HistoryRow>(`/v1/history/fraction/${encodeURIComponent(selected)}`,{},more?historyCursor??undefined:undefined)]);
    if(!more||datesCursor)jobs.push(['dates',reduction.dates(selected,more?datesCursor??undefined:undefined)]);
    await Promise.all(jobs.map(async([kind,p])=>{try{const data=await p;if(!current())return;if(kind==='edits'){history=more?[...history,...data.items as HistoryRow[]]:data.items as HistoryRow[];historyCursor=data.next;}else{dateHistory=more?[...dateHistory,...data.items as DateRevision[]]:data.items as DateRevision[];datesCursor=data.next;}}catch(e){if(current())historyError=[historyError,reductionUnavailable(e)?`${kind==='edits'?'Edit':'Reduction revision'} history is not available on this server.`:String(e)].filter(Boolean).join(' ');}}));
  }

  async function loadSpots(more=false){
    const current=records.capture(),mount=fraction?.sources.find(s=>!s.retired_at&&s.mount_id)?.mount_id;
    if(!mount){linkedError='No linked source mount recorded.';return;}
    try{const p=await resultRead<{spots?:Record<string,unknown>[];rows?:Record<string,unknown>[]} | Record<string,unknown>[]>(`/v1/mounts/${encodeURIComponent(mount)}/results?${new URLSearchParams({limit:'200',...(more&&linkedCursor?{after:linkedCursor}:{})})}`);if(!current())return;
      const source=fraction?.sources.find(s=>!s.retired_at),object=resultObject(p.body);const raw=Array.isArray(p.body)?p.body:(Array.isArray(object.spots)?object.spots:Array.isArray(object.rows)?object.rows:[]) as Record<string,unknown>[];const list=raw.map(r=>normalise(r)).filter(r=>r.grainId&&r.grainId===source?.grain_id||r.atlasSpotId&&r.atlasSpotId===source?.atlas_spot_id||r.spotId&&r.spotId===source?.spot_id);linkedSpots=more?[...linkedSpots,...list]:list;linkedCursor=p.next;
    }catch(e){if(current())linkedError=String(e);}
  }
  function select(row:ReviewSpot){selected=row.key;}
  const style=$derived((marks:import('./plot-data').Mark[])=>marks.map(m=>{const polygon=mode==='tw'?timsTwPolygon(m.spot):undefined;return {...m,strokeWidth:2,...(polygon?{ellipse:undefined,polygon}:(mode==='tw'?m.spot.values.tw_rho==null:m.spot.values.err_corr==null)?{ellipse:undefined,polygon:undefined}:{})};}));
  function tabKey(e:KeyboardEvent){const tabs=['Capsule','Spike','Blanks','Grain & spots','Metadata','History'];if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();tab=tabs[e.key==='Home'?0:e.key==='End'?5:(tabs.indexOf(tab)+(e.key==='ArrowRight'?1:5))%6];(e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)?.focus();}
</script>
<div class="tims-review">
  {#snippet header(layoutActions:Snippet)}
  <div class="run-picker" data-design-header="review-tims"><h1><MethodIcon kind="tims" size={24} />Review</h1>
    {@render methods()}
    <label class="run-label"><span class="run-caption">TIMS run</span><select aria-label="TIMS run" bind:value={run} disabled={unavailable||!runs.length}>{#each runs as r}<option value={r.id}>{r.label}</option>{/each}</select></label>
    <input type="search" placeholder="Search runs" aria-label="Search TIMS runs" bind:value={search} oninput={searchRuns} />
    <button class="btn" disabled={busy} onclick={()=>loadRuns()}>Refresh runs</button>
    {#if cursor}<button class="btn" disabled={busy} onclick={()=>loadRuns(true)}>Load more runs</button>{/if}
    <span class="run-count muted" title={`${rows.length} fractions in loaded run`}>{rows.length} fractions</span>
    <div class="layout-actions">{@render layoutActions()}</div>
  </div>
  <ColourControl {rows} note={linksBusy?'Reading registered grain links…':new Set(overview.map(o=>o.sample_id)).size>1?'For a run with several samples, grain links are available from inspected capsule batches only. Grey also includes links not yet served and fractions containing several grains.':runLinks?.fractionNext||runLinks?.looseNext?'More registered links are available. Load more grain links to continue.':'Grey includes analyses without an available single registered grain link.'} />
  {#if runLinks&&(runLinks.fractionNext||runLinks.looseNext||runLinks.notes.length)}<button class="btn" disabled={linksBusy} onclick={()=>loadRunGrainLinks(!runLinks?.notes.length)}>Load more grain links</button>{/if}
  <div class="status" role="status">{error||notice||(busy?'Loading stored TIMS results…':'')}{#if fractionCursor||(selectedRun&&(fractionChunk+1)*500<selectedRun.fractionIds.length)}<button class="btn" disabled={busy} onclick={()=>loadFractions(true)}>Load more fractions</button>{/if}</div>
  {/snippet}
  {#snippet concordia()}<ConcordiaPlot compact viewer="review-tims-band" rows={rows} {selected} onselect={select} hidden={hidden} onhide={keys=>hidden=new Set([...hidden,...keys])} onrestore={()=>hidden=new Set()} bind:mode styleMarks={style} />{/snippet}
  {#snippet ranked()}<RankedDates {rows} {selected} onselect={select} {mean} tims />{/snippet}
  {#snippet left()}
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
    <p class="identity"><Facts values={{Fraction: picked?.label??'Select a fraction', Capsule: fraction?.capsule_label??'Not recorded'}} /><br /><strong title={timsPairTitle(revision?.date68_ma,revision?.date68_2s_ma)}>{preferredText}{preferredText!=='–'?' Ma':''}</strong></p>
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
    {:else if tab==='Grain & spots'}{#if fraction?.sources.length}{#each fraction.sources.filter(s=>!s.retired_at) as source}<GrainImage {source} size={180} loadGeometry enabled={active} /><p><Facts values={{Grain: source.grain_label??source.grain_id??'Not recorded', Mount: source.mount_label??source.mount_id??'Not recorded'}} /></p>{/each}{/if}{#each linkedSpots as spot}<p><Facts values={{Spot: spot.label, Date: `${spot.date?.value??'—'} ± ${spot.date?.two_sigma??'—'} Ma`, Session: spot.sessionKey??spot.sessionId??'Not recorded'}} /></p>{/each}{#if !linkedSpots.length}<p class="muted">{linkedError||'No linked laser dates in the loaded results.'}</p>{/if}{#if linkedCursor}<button class="btn" onclick={()=>loadSpots(true)}>Load more linked results</button>{/if}
    {:else if tab==='Metadata'}<dl>{#each [['Sample',fraction?.sample.name??picked?.sampleName],['Mineral',fraction?.mineral],['Mount',fraction?.sources[0]?.mount_label??fraction?.sources[0]?.mount_id],['Picked by',resultObject(revision?.canonical_results).picked_by],['Picked at',resultObject(revision?.canonical_results).picked_at],['Spiked by',spike?.weighed_by_name],['Spiked at',spike?.weighed_at],['Measured by',resultObject(revision?.canonical_results).measured_by],['Analysis date',selectedRun?.date],['Revision author',revision?.created_by_name]] as [label,value]}<dt>{label}</dt><dd>{typeof label==='string' && ['Picked at','Spiked at','Analysis date'].includes(label) && typeof value==='string' ? displayDate(value) : basisValue(value)}</dd>{/each}</dl>
    {:else}<p class="muted">{historyError}</p>{#each dateHistory as d}<p><Facts values={{Created: formatRunTime(d.created_at), Person: d.created_by_name??'Unknown person', State: revisionState(d).text}} /><small>{d.id}</small></p>{/each}{#each history as h}<p>{basisValue(h)}</p>{/each}{#if historyCursor||datesCursor}<button class="btn" onclick={()=>loadHistory(true)}>Load more history</button>{/if}{#if !dateHistory.length&&!history.length}<p>No history recorded in the loaded pages.</p>{/if}{/if}
    {/if}</div>
  {/snippet}
  {#snippet bottom()}<ResultsTable {rows} {selected} onselect={select} {capsules} timsRevisions={displayedRevisions} />{/snippet}
  <PlotWorkspace {header} viewer="review-tims" {left} {right} {bottom} plots={[{id:'concordia',title:'Concordia',content:concordia},{id:'ranked',title:'Ranked dates (± 2σ)',content:ranked}]} />
</div>
<style>
.tims-review{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;padding:6px 10px;gap:4px;overflow:hidden}.run-picker{display:flex;gap:6px;align-items:center;flex:none;min-width:0;height:var(--control-height);font-size:var(--font-label)}.run-picker h1{display:flex;align-items:center;gap:6px;font-size:var(--font-title);margin:0;flex:none}.run-picker input{width:125px;min-width:70px}.layout-actions{margin-left:auto;display:flex;align-items:center;gap:5px;flex:none}.run-count{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.run-label{flex:0 1 260px}.run-caption{white-space:nowrap}.run-picker select{width:100%;max-width:280px;min-width:0}.run-picker label{display:flex;gap:4px;align-items:center;min-width:0}.btn{font-size:var(--font-label);padding:3px 6px;white-space:nowrap}.status:empty{display:none}.status{min-height:0;max-height:60px;flex:none;font-size:var(--font-label);overflow:auto;overflow-wrap:anywhere}.puck{height:225px;flex:none;display:flex;min-width:0;overflow:hidden}@media(max-width:1100px){.run-count,.run-caption{display:none}.run-picker{gap:4px}.run-picker input{max-width:100px}.run-picker input{width:105px}.run-label{flex:1 1 160px}}h3{font-size:var(--font-label);margin:8px 0}.chem{border-top:1px solid var(--hairline);padding:7px 0;font-size:var(--font-label)}small{display:block;color:var(--text-muted);overflow-wrap:anywhere}.identity{min-height:53px;flex:none;margin:0;overflow:hidden;font-size:var(--font-label)}.identity strong{font-size:var(--font-heading)}.inspector-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));height:58px;flex:none;gap:3px}.inspector-tabs button{font:inherit;font-size:var(--font-label);border:0;border-bottom:2px solid transparent;background:transparent;color:var(--text-muted);padding:2px;min-width:0}.inspector-tabs [aria-selected=true]{color:var(--accent);border-color:var(--accent)}.inspector{flex:1;min-height:0;overflow:auto;font-size:var(--font-label);overflow-wrap:anywhere}.inspector p{margin:7px 0}dl{display:grid;grid-template-columns:80px minmax(0,1fr);gap:8px 5px;margin:8px 0}dt{color:var(--text-muted)}dd{margin:0;overflow-wrap:anywhere}
</style>
