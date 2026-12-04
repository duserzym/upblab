<script lang="ts">
  import { fitHeader } from '../lib/fit-chrome';
  import MethodIcon from '../components/ui/MethodIcon.svelte';
  import Facts from '../components/ui/Facts.svelte';
  import { untrack } from 'svelte';
  import { oversight, READ_ONLY_REASON } from '../lib/oversight.svelte';
  import { identity } from '../lib/identity.svelte';
  import { overview } from '../lib/overview.svelte';
  import { settings } from '../lib/settings.svelte';
  import { shell } from '../lib/shell.svelte';
  import { review } from '../lib/review.svelte';
  import { openInStudio } from '../lib/apps.svelte';
  import { reduceStatus } from '../lib/reduce-status';
  import { resultPage } from '../lib/review-results-api';
  import type { SessionOut } from '../lib/overview.svelte';
  import { reduction, type RunSummary } from '../lib/tims-reduction-api';
  import { launchReduction } from '../lib/tims-reduction-launch';
  import { viewerRead, viewerSave, viewerScope } from '../lib/viewer-settings.svelte';
  import { laserRecord,timsRecord,filterReduction,reductionGroups,emptyReduceFilters,reducePreferences,type ReduceRecord } from '../lib/reduce-browser';
  import StudioGuidance from '../components/StudioGuidance.svelte';
  import SegmentedControl from '../components/ui/SegmentedControl.svelte';
  import ReductionCard from '../components/ReductionCard.svelte';
  let {active}:{active:boolean}=$props();
  let preferences=$state(reducePreferences()),method=$state('la'),filters=$state(emptyReduceFilters()),selected=$state('');
  let sessions=$state<SessionOut[]>([]),sessionCursor=$state<string|null>(null),sessionBusy=$state(false),sessionError=$state('');
  let runs=$state<RunSummary[]>([]),cursor=$state<string|null>(null),busy=$state(false),error=$state(''),actionError=$state('');
  const source=$derived(JSON.stringify([viewerScope('reduce-browser'),identity.revision]));
  const stored=$derived(viewerRead('reduce-browser'));
  $effect(()=>{void source;const raw=stored;untrack(()=>{preferences=reducePreferences(raw);});});
  let loaded='';
  let openedTims = 0;
  $effect(()=>{const request=shell.timsReduceRequest;if(active&&request!==openedTims)untrack(()=>{openedTims=request;method='tims';});});
  // Hidden tabs must discard the previous access scope too; late replies use source guards below.
  $effect(()=>{void source;untrack(()=>{loaded='';sessions=[];runs=[];sessionCursor=cursor=null;sessionBusy=busy=false;sessionError=error=actionError='';selected='';filters=emptyReduceFilters();});});
  $effect(()=>{const owner=source;if(active&&settings.loaded)untrack(()=>{if(loaded!==owner){loaded=owner;void loadSessions();void loadRuns();}});});
  async function loadRuns(more=false){const owner=source;busy=true;error='';try{if(!identity.signedIn)return;const p=await reduction.runSummaries('',more?cursor??undefined:undefined,true);if(owner!==source)return;runs=more?[...runs,...p.items.filter(r=>!runs.some(old=>old.id===r.id))]:p.items;cursor=p.next;}catch(e){if(owner===source)error=String(e);}finally{if(owner===source)busy=false;}}
  async function loadSessions(more=false){const owner=source;sessionBusy=true;sessionError='';try{if(!identity.signedIn)return;const p=await resultPage<SessionOut>('/v1/sessions',{with_context:'true'},more?sessionCursor??undefined:undefined);if(owner!==source)return;sessions=more?[...sessions,...p.items.filter(s=>!sessions.some(old=>old.id===s.id))]:p.items;sessionCursor=p.next;}catch(e){if(owner===source)sessionError=String(e);}finally{if(owner===source)sessionBusy=false;}}
  function preference(key:'view'|'density',value:string){preferences={...preferences,[key]:value};void viewerSave('reduce-browser',JSON.stringify(preferences));}
  const records=$derived([...sessions.map(session=>{const known=overview.sessions.find(row=>row.session.id===session.id);const r=session.preferred_run;const result=laserRecord(known?{...known,session}:{session,runs:session.run_count??null,preferred:r?{...r,status:r.status==='complete'?'completed':r.status,completed_at:r.completed_at??(r as {finished_at?:string}).finished_at,started_at:r.started_at??(r as {created_at?:string}).created_at} as import('../lib/overview.svelte').RunOut:null,latest:null});result.workflow=reduceStatus(result.session!,settings.studioOpened[session.id]).label;return result;}),...runs.map(timsRecord)]);
  const filtered=$derived(filterReduction(records,filters));
  const visible=$derived(preferences.view==='grid'?filtered.filter(r=>r.method===method):filtered);
  const detail=$derived(visible.find(r=>r.id===selected)??visible[0]);
  const options=(key:'samples'|'projects'|'instrument')=>[...new Set(records.flatMap(r=>key==='instrument'?[r.instrument]:r[key]).filter(Boolean))].sort();
  function showReview(r:ReduceRecord){if(r.session){void shell.show('review');void review.open({kind:'session',id:r.session.session.id});}else if(r.run){shell.timsReviewRun=r.run;shell.timsReviewRequest++;void shell.show('review');}}
  async function next(r:ReduceRecord){actionError='';try{if(r.session)await openInStudio({session:r.session.session.id,run:null},'reduce');else if(r.run?.batches.count===1&&r.run.batches.items.length===1)await launchReduction('filament','batch',r.run.batches.items[0].id);else showReview(r);}catch(e){actionError=String(e);}}
</script>
<section class="view reduce" class:hidden={!active} data-testid="reduce-view">
  <header class="row wrap" data-design-header="reduce" use:fitHeader><h1>Reduce</h1><SegmentedControl label="Reduction view" options={[{value:'lanes',label:'Lanes'},{value:'grid',label:'Grid + details'}]} value={preferences.view} onchange={v=>preference('view',v)} /><SegmentedControl label="Reduction density" options={[{value:'cards',label:'Cards'},{value:'compact',label:'Compact'}]} value={preferences.density} onchange={v=>preference('density',v)} /><button class="btn small" onclick={()=>void shell.show('settings')}>Studio settings</button><button class="btn small" disabled={busy||sessionBusy} onclick={()=>{void loadSessions();void loadRuns();}}>Refresh reductions</button></header>
  <StudioGuidance />
  <div class="filters" role="search" aria-label="Find reductions">
    <label class="search">Search <input aria-label="Search reductions" type="search" bind:value={filters.q} placeholder="Session, sample, project…" /></label>
    <label>Sample <select bind:value={filters.sample}><option value="">All samples</option>{#each options('samples') as value}<option>{value}</option>{/each}</select></label>
    <label>Project <select bind:value={filters.project}><option value="">All projects</option>{#each options('projects') as value}<option>{value}</option>{/each}</select></label>
    <label>Instrument <select bind:value={filters.instrument}><option value="">All instruments</option>{#each options('instrument') as value}<option>{value}</option>{/each}</select></label>
    <label>Status <select bind:value={filters.status}><option value="">All states</option>{#each ['raw only','reduced','draft','current','stale','not recorded'] as state}<option>{state}</option>{/each}</select></label>
    <label>Acquired from <input type="date" bind:value={filters.from} /></label><label>Acquired to <input type="date" bind:value={filters.to} /></label>
    <label>Sort <select bind:value={filters.sort}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option><option value="count">Analysis count</option></select></label>
    <label>Group <select bind:value={filters.group}><option value="none">None</option><option value="project">Project</option><option value="sample">Sample</option><option value="month">Month</option></select></label>
    <button class="btn small" onclick={()=>filters={...emptyReduceFilters(),sort:filters.sort,group:filters.group}}>Clear filters</button>
  </div>
  <div class="load-status small muted" role="status" aria-label="Reduction list status">{!identity.signedIn?'Sign in to see sessions.':`${visible.length} matching records in loaded pages. Missing metadata is not recorded; filters apply to loaded metadata.`}{#if sessionError} {sessionError} <button class="btn small" disabled={sessionBusy} onclick={()=>void loadSessions()}>Retry sessions</button>{/if}{#if error} TIMS: {error} <button class="btn small" disabled={busy} onclick={()=>void loadRuns(!!cursor)}>Retry TIMS reads</button>{/if}{#if actionError}<span class="error">{actionError}</span>{/if}</div>
  <div class="method-slot">{#if preferences.view==='grid'}<SegmentedControl label="Reduction method" options={[{value:'la',label:'LA-ICP-MS reduction'},{value:'tims',label:'TIMS reduction'}]} bind:value={method} />{:else}<span class="small muted">Both methods. Each lane scrolls independently.</span>{/if}</div>
  <div class="workbench" class:grid={preferences.view==='grid'} data-testid="reduce-workbench">
    {#each (preferences.view==='lanes'?['la','tims']:[method]) as lane (lane)}
      <section class="lane glass" aria-label={lane==='la'?'LA-ICP-MS reduction':'TIMS reduction'}>
        <h2 class="method-heading"><MethodIcon kind={lane === 'la' ? 'la' : 'tims'} size={24} />{lane==='la'?'LA-ICP-MS reduction':'TIMS reduction'} <span class="muted small">{filtered.filter(r=>r.method===lane).length}</span></h2>
        <div class="records" class:card-grid={preferences.view==='grid'&&preferences.density==='cards'} data-testid={lane==='la'?'reduce-sessions':'tims-reduce-sessions'}>
          {#each reductionGroups(filtered.filter(r=>r.method===lane),filters.group) as group (group.label)}
            {#if group.label}<h3>{group.label}</h3>{/if}
            {#each group.records as record (record.id)}<ReductionCard {record} compact={preferences.density==='compact'} expanded={selected===record.id} select={()=>selected=selected===record.id?'':record.id} action={()=>void next(record)} review={record.method==='tims'||['reduced','current','stale'].includes(record.status)?()=>showReview(record):undefined} disabled={!!oversight.viewAs&&(record.method==='la'||record.run?.batches.count===1&&record.run.batches.items.length===1)} />{/each}
          {:else}<p class="muted small">{busy||sessionBusy?'Loading reductions…':'No matching records in loaded pages. Upload files from Home or load another page.'}</p>{/each}
        </div>
        <footer>{#if lane==='la'&&sessionCursor}<button class="btn small" disabled={sessionBusy} onclick={()=>void loadSessions(true)}>Load more sessions</button>{/if}{#if lane==='tims'&&cursor}<button class="btn small" disabled={busy} onclick={()=>void loadRuns(true)}>Load more TIMS runs</button>{/if}</footer>
      </section>
    {/each}
    {#if preferences.view==='grid'}<aside class="lane glass" aria-label="Reduction details"><h2>Details</h2><div class="records">{#if detail}<ReductionCard record={detail} action={()=>void next(detail)} disabled={!!oversight.viewAs&&(detail.method==='la'||detail.run?.batches.count===1&&detail.run.batches.items.length===1)} review={()=>showReview(detail)} />{#if detail.run}<p class="small muted"><Facts values={{Acquisitions: detail.run.acquisition_count, 'Current revisions': detail.run.current_revision_count, 'Draft revisions': detail.run.draft_revision_count, 'Stale revisions': detail.run.stale_revision_count}} /></p>{/if}{:else}<p class="muted">No matching record.</p>{/if}</div></aside>{/if}
  </div>
</section>
<style>.method-heading{display:flex;align-items:center;gap:6px;line-height:18px}.method-heading :global(.method-icon){margin-block:-3px}.method-slot{height:var(--control-height);flex:none;display:flex;align-items:center}.reduce{padding:14px;gap:10px;overflow:hidden;min-width:0;min-height:0}.reduce.hidden{display:none}h1,h2,h3,p{margin:0}h1{font-size:var(--font-title)}h2{font-size:var(--font-body);padding:12px;border-bottom:1px solid var(--hairline);flex:none}h3{font-size:var(--font-label);color:var(--text-muted);grid-column:1/-1}.wrap{flex-wrap:nowrap;gap:8px}.wrap h1{margin-right:auto;flex:none}.wrap .btn{white-space:nowrap}.filters{display:flex;flex-wrap:wrap;gap:6px;flex:none;max-height:150px;overflow:auto}.filters label{font-size:var(--font-label);display:grid;gap:3px;min-width:0;flex:1 1 110px}.filters .search{flex:2 1 180px}.filters input,.filters select{width:100%;min-width:0;max-width:100%;font-size:var(--font-label);padding:5px}.load-status{min-height:18px;max-height:64px;overflow:auto;flex:none}.workbench{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;flex:1;min-height:0;min-width:0;overflow:hidden}.lane{border:1px solid var(--hairline);border-radius:var(--radius);display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}.records{flex:1;min-height:0;overflow:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;padding:10px;display:flex;flex-direction:column;gap:10px;align-items:stretch}.records :global(.record){flex:none}.card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:start}.grid{grid-template-columns:minmax(0,1fr) 320px}footer{flex:none;display:flex;padding:0 10px 8px}footer:empty{padding:0}@media(min-width:1513px){.grid{grid-template-columns:minmax(0,3.6fr) minmax(0,1fr)}}@media(max-width:1100px){.reduce{padding:10px;gap:8px}.grid{grid-template-columns:minmax(0,1fr) 290px}.card-grid{grid-template-columns:minmax(0,1fr)}}@media(prefers-reduced-motion:reduce){.records :global(.record){transition:none}}</style>
