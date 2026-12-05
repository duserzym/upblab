<script lang="ts">
  import Facts from '../ui/Facts.svelte';
  import { displayDate } from '../../lib/display-date';
  import { getContext, setContext, onMount, untrack, tick } from 'svelte';
  import Plot from '../review/Plot.svelte';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import { blanks, blankScope, blankUnavailable, type BlankUse, type BlankStat, type BlankKind, type BlankBin, type BlankPage, type BlankObservationInput } from '../../lib/tims-blank-api';
  import { historyMarks, statisticPlot, plottedUses, excludedUses, sourceLabels, revisionLabel, valueLabel, statKey, statSummary, pg } from '../../lib/tims-blank-display';
  import type { CapsuleOut } from '../../lib/tims-api';
  import type { Bounds } from '../review/plot-viewport';
  import { markBounds } from '../review/plot-bounds';
  import { ReplyScope } from '../../lib/tims-requests';
  import { timsRights } from '../../lib/tims-rights.svelte';
  import { outbox } from '../../lib/outbox.svelte';
  import { settings } from '../../lib/settings.svelte';
  import { shell } from '../../lib/shell.svelte';
  import { CapsulePalette, type capsulePalette } from '../../lib/tims-capsule-palette';
  let { sets, lab, active=true, capsule=null, currentUse='', readonly=false, palette, onempty }: {
    sets:CapsuleOut[]; lab:string; active?:boolean; capsule?:{set:string;position:number}|null; currentUse?:string; readonly?:boolean;
    palette?:{get:(id:string)=>typeof capsulePalette[number]};
    onempty?:(empty:boolean)=>void;
  }=$props();
  const historyColumns=[['used_on','Date / basis'],['batch_label','Batch'],['fraction_name','Fraction'],['mineral','Mineral'],['run_kind','Run kind'],['pb_blank_pg','Value ± u (σ)'],['source','Source'],['stale','Revision state']] as const;
  const parentVisible=getContext<()=>boolean>('upbstudio.review-visible')??(()=>true);
  // TIMS keeps its tabs mounted. Release this plot's canvas and observers when
  // its section is hidden, as well as when its enclosing Review view is hidden.
  setContext('upbstudio.review-visible',()=>active&&parentVisible());
  let level=$state('capsule'),setId=$state(''),position=$state(1),kind=$state<BlankKind>('both'),bin=$state<BlankBin>('batch');
  let showExcluded=$state(false),overlay=$state(false),hidden=$state<string[]>([]),viewport=$state<Bounds|null>(null);
  let history=$state.raw<BlankUse[]>([]),stats=$state.raw<BlankStat[]>([]),overlays=$state.raw<BlankStat[]>([]);
  let cursor=$state<string|null>(null),overlayCursor=$state<string|null>(null),busy=$state(false),error=$state(''),available=$state(true),loaded=$state(false);
  let formula=$state(''),selected=$state<string|null>(null),sort=$state('used_on'),descending=$state(true),table=$state<HTMLDivElement>();
  let entry=$state(false),useId=$state(''),source=$state<BlankObservationInput['source']>('measured_lab_blank'),value=$state(''),uncertainty=$state(''),sigma=$state<1|2>(2),date=$state(''),note=$state(''),supersedes=$state(''),saving=$state(false),message=$state(''),saveError=$state('');
  let root=$state<HTMLElement>();
  let revision=$state(0),seen=new Set<string>(),seenOverlay=new Set<string>();
  const chosen=$derived(sets.find(s=>s.id===setId));
  const editKey=$derived(`capsule_blank:${setId}:${position}`);
  const canAdd=$derived(!readonly&&!!chosen&&timsRights.canEdit(chosen.lab_id,editKey));
  const pending=$derived(outbox.pending(editKey));
  const scope=$derived(blankScope());
  const requestKey=$derived(JSON.stringify([scope,lab,active,level,setId,position,kind,bin,showExcluded,entry,overlay,currentUse,revision]));
  const replies=new ReplyScope(()=>requestKey);
  $effect(()=>{const target=capsule;if(target)untrack(()=>{setId=target.set;position=target.position;level='capsule';if(!readonly)void tick().then(()=>{if(capsule===target&&active)root?.scrollIntoView({block:'start'});});});});
  $effect(()=>{if(!capsule&&!sets.some(s=>s.id===setId)&&sets.length){setId=sets[0].id;position=1;}});
  $effect(()=>{if(chosen&&position>chosen.positions)position=1;});
  $effect(()=>{void scope;untrack(()=>{entry=false;message='';saveError='';hidden=[];});});
  $effect(()=>{void requestKey;untrack(()=>{
    replies.invalidate();history=[];stats=[];overlays=[];cursor=null;overlayCursor=null;error='';available=true;loaded=false;busy=false;viewport=null;selected=null;seen=new Set();seenOverlay=new Set();
    if(active&&(level==='all'||setId))void load();
  });return()=>replies.invalidate();});
  onMount(()=>outbox.subscribe(saved=>{if(saved.path==='/v1/tims/capsule-blank-observations'&&active)revision++;}));
  async function load(more=false,moreOverlay=false){
    if(busy)return;
    const current=replies.capture();busy=true;error='';
    try{
      if(level==='capsule'){
        const p=await blanks.history(setId,position,kind,showExcluded||entry||!!currentUse,more?cursor??undefined:undefined);
        if(!current())return;
        const safe=p.items.filter(r=>r.capsule_set_id===setId&&r.position===position&&(!chosen||r.lab_id===chosen.lab_id));
        history=[...new Map((more?[...history,...safe]:safe).map(r=>[r.row_id,r])).values()];accept(p);
        if(currentUse&&!selected)selected=history.find(r=>r.fraction_id===currentUse)?.row_id??null;
      }else{
        const p=level==='set'?await blanks.setSeries(setId,bin,kind,more?cursor??undefined:undefined):moreOverlay?null:await blanks.allSeries(bin,kind,false,more?cursor??undefined:undefined);
        if(!current())return;
        if(p){stats=[...new Map((more?[...stats,...p.items]:p.items).map(r=>[statKey(r),r])).values()];accept(p);formula=p.uncertainty_formula??'';}
        if(level==='all'&&overlay&&(!more||moreOverlay)){
          const o=await blanks.allSeries(bin,kind,true,moreOverlay?overlayCursor??undefined:undefined);
          if(!current())return;
          if(o.next&&seenOverlay.has(o.next))throw new Error('The server repeated a capsule blank overlay cursor.');
          if(o.next)seenOverlay.add(o.next);
          overlays=[...new Map((moreOverlay?[...overlays,...o.items]:o.items).map(r=>[statKey(r),r])).values()];overlayCursor=o.next;available=available&&o.available;
        }
      }
      if(current())loaded=true;
    }catch(e){if(current())error=String(e);}finally{if(current())busy=false;}
  }
  function accept(p:BlankPage<unknown>){if(p.next&&seen.has(p.next))throw new Error('The server repeated a capsule blank cursor.');if(p.next)seen.add(p.next);cursor=p.next;available=p.available;}
  const eligible=$derived(plottedUses(history));
  const exclusions=$derived(excludedUses(history));
  const uses=$derived([...new Map(history.map(r=>[r.fraction_id,r])).values()]);
  const use=$derived(uses.find(r=>r.fraction_id===useId));
  const corrections=$derived(history.filter(r=>r.fraction_id===useId&&r.source===source&&!!r.observation_id&&!r.superseded));
  const selectedUse=$derived(history.find(r=>r.fraction_id===currentUse));
  const series=$derived([...stats,...(overlay?overlays:[])].filter(r=>!hidden.includes(r.set_key)));
  const setKeys=$derived([...new Set(overlays.map(r=>r.set_key))]);
  const fallbackPalette=$derived.by(()=>{const p=new CapsulePalette();p.register(setKeys);return p;});
  const ink=(id:string)=>!id?'var(--chart-default)':(palette&&sets.some(s=>s.id===id)?palette.get(id):fallbackPalette.get(id))[settings.effectiveTheme==='dark'?'dark':'light'][1];
  const statPlot=$derived(statisticPlot(series,ink));
  const marks=$derived(level==='capsule'?historyMarks(history,currentUse):statPlot.marks);
  const bands=$derived(level==='capsule'?[]:statPlot.bands);
  const loadedCount=$derived(level==='capsule'?history.length:stats.length+(overlay?overlays.length:0));
  const hasPlotted=$derived(marks.length>0||bands.length>0);
  const showEmptyPlot=$derived(!busy&&!hasPlotted&&(loaded||!available||!!error||!setId&&level!=='all'));
  const compactEmpty=$derived(!readonly&&!entry&&!showExcluded&&!cursor&&!overlayCursor&&!busy&&!error&&(loaded&&loadedCount===0||!available||!setId&&level!=='all'));
  $effect(()=>{onempty?.(compactEmpty);});
  const fit=$derived.by(()=>{
    const b=markBounds(marks,bands,false,false,{x:[0,1],y:[0,1]});
    let lo=Infinity,hi=-Infinity;for(const m of marks)if(m.point){lo=Math.min(lo,m.point[0]);hi=Math.max(hi,m.point[0]);}
    if(Number.isFinite(lo)&&lo===hi)b.x=[lo-15,hi+15];
    return b;
  });
  function order<T>(rows:T[]):T[]{return [...rows].sort((a,b)=>{const av=(a as Record<string,unknown>)[sort],bv=(b as Record<string,unknown>)[sort];const numeric=['pb_blank_pg','mean_pg','sd_pg','weighted_mean_pg','n'].includes(sort);const diff=numeric?Number(av??-Infinity)-Number(bv??-Infinity):String(av??'').localeCompare(String(bv??''),undefined,{numeric:true});return(descending?-1:1)*diff;});}
  const orderedUses=$derived(order(eligible)),orderedStats=$derived(order(series));
  function sortBy(key:string){if(sort===key)descending=!descending;else{sort=key;descending=false;}}
  function changeLevel(v:string){level=v;sort=v==='capsule'?'used_on':'bin_date';descending=true;entry=false;}
  async function select(key:string){selected=key;await tick();const row=table?.querySelector<HTMLElement>(`[data-blank-row="${CSS.escape(key)}"]`);if(row&&table){const a=row.getBoundingClientRect(),b=table.getBoundingClientRect();if(a.top<b.top)table.scrollTop+=a.top-b.top;else if(a.bottom>b.bottom)table.scrollTop+=a.bottom-b.bottom;}}
  function tableKey(e:KeyboardEvent){if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;const buttons=[...(table?.querySelectorAll<HTMLButtonElement>('tbody button[data-select]')??[])];if(!buttons.length)return;e.preventDefault();const i=buttons.findIndex(b=>b===document.activeElement),next=e.key==='Home'?0:e.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,i+(e.key==='ArrowDown'?1:-1)));buttons[next].focus();buttons[next].click();}
  function clearForm(){useId='';value='';uncertainty='';date='';note='';supersedes='';source='measured_lab_blank';saveError='';}
  async function save(){
    if(!canAdd||saving||pending.length||!use)return;
    if(source==='measured_lab_blank'&&use.run_kind!=='lab_blank'){saveError='Measured lab blank requires a registered blank run. Choose an assumption for this use.';return;}
    if(!/^[0-9]+(?:\.[0-9]{1,24})?$/.test(value)||Number(value)>=1e12||uncertainty&&(!/^[0-9]+(?:\.[0-9]{1,24})?$/.test(uncertainty)||Number(uncertainty)>=1e12)){saveError='Enter nonnegative decimal values below 1,000,000,000,000 pg, with at most 24 decimal places.';return;}
    if(supersedes&&!note.trim()){saveError='Explain the correction in the note.';return;}
    const signature=()=>JSON.stringify([scope,lab,setId,position,level,entry,useId,source,value,uncertainty,sigma,date,note,supersedes]);
    const owner=signature(),current=()=>owner===signature();saving=true;saveError='';
    try{
      const body:BlankObservationInput={lab_id:use.lab_id,capsule_set_id:setId,position,batch_id:use.batch_id,fraction_id:use.fraction_id,source,pb_blank_pg:value,uncertainty_pg:uncertainty||null,uncertainty_sigma:uncertainty?sigma:null,publisher:'UPb Lab',supersedes_id:supersedes||null,note,...(date?{used_on:date}:{})};
      await blanks.add(body);
      if(current()){message='Saved here. The entry stays in Saved edits until the server accepts it.';entry=false;clearForm();}
    }catch(e){if(current())saveError=String(e);}finally{saving=false;}
  }
</script>
<section class="panel blank-history" class:compact={readonly} bind:this={root} aria-label="Blank history" data-testid="blank-history">
  <div class="blank-scroll">
    <header class="row"><h3 tabindex="-1">Blank history</h3>{#if canAdd&&available&&level==='capsule'}<button class="btn small" disabled={!loaded||saving} onclick={()=>{entry=!entry;clearForm();}}>{entry?'Close blank entry':'Add measured blank'}</button>{/if}</header>
    <div class="controls-frame">
    <div class="row filters">
    {#if !readonly}<SegmentedControl label="Blank history level" size="small" wrap options={[{value:'capsule',label:'By capsule'},{value:'set',label:'Set average'},{value:'all',label:'All sets'}]} value={level} onchange={changeLevel} />{/if}
      {#if !(readonly&&capsule)&&level!=='all'}<label>Blank capsule set <select bind:value={setId} disabled={saving}>{#each sets as s}<option value={s.id}>{s.name} {s.code}{s.active?'':' (archived)'}</option>{/each}</select></label>{/if}
      {#if !(readonly&&capsule)&&level==='capsule'}<label>Position <select bind:value={position} disabled={saving}>{#each Array.from({length:chosen?.positions??0},(_,i)=>i+1) as p}<option value={p}>{chosen?.capsule_labels[p-1]||p}</option>{/each}</select></label>{/if}
      {#if level!=='capsule'}<label>Bin <select bind:value={bin}><option value="batch">Batch</option><option value="month">Month</option></select></label>{/if}
      <SegmentedControl label="Blank run filter" wrap size="small" options={[{value:'blank',label:'Blank runs'},{value:'zircon',label:'Zircon'},{value:'both',label:'Both'}]} value={kind} onchange={v=>kind=v as BlankKind} />
      <label><input type="checkbox" bind:checked={showExcluded} /> Show excluded</label>
      {#if level==='all'}<label><input type="checkbox" bind:checked={overlay} /> Per-set overlay</label>{/if}
    </div>

    {#if currentUse}
      <p class="small">{#if selectedUse}<Facts values={{'Selected fraction': selectedUse.eligibility==='eligible'?'eligible':selectedUse.eligibility==='unknown'?'eligibility unknown':'not eligible', Reason: selectedUse.eligibility_reason}} />{:else}{busy?'Reading selected use eligibility…':cursor?'The selected use is not in the loaded page. Load more history to find it.':'The selected use is not present in this history.'}{/if}</p>
      <button class="btn small" onclick={()=>{if(chosen)void shell.openCapsuleBlanks(lab,setId,position,chosen);}}>Open in Capsule sets</button>
    {/if}
    </div>
    <div class="plot-frame" class:empty-plot={showEmptyPlot} data-testid="blank-plot-frame" data-sd-band={bands.some(b=>b.upper.some(Boolean))} data-weighted={series.some(r=>r.weighted_mean_pg!==null)&&level!=='capsule'}>
    <div class="plot-caption">
    <div class="read-status small" role="status">{error||(!available?blankUnavailable:busy?'Loading blank history…':!setId&&level!=='all'?'Choose a capsule set.':loaded?`${level==='capsule'?history.length:stats.length} loaded rows${cursor||overlayCursor?'. Partial history. Load more below.':''}`:'')}{#if error}<button class="btn small" onclick={()=>{seen=new Set();seenOverlay=new Set();void load();}}>Retry blank history</button>{/if}</div>
    {#if overlay&&level==='all'}<div class="row small overlay-legend" aria-label="Capsule set legend">{#each setKeys as key}<button class="btn small" style:color={ink(key)} aria-pressed={!hidden.includes(key)} onclick={()=>hidden=hidden.includes(key)?hidden.filter(k=>k!==key):[...hidden,key]}>{sets.find(s=>s.id===key)?.name??key}</button>{/each}</div>{/if}
    {#if !showEmptyPlot}
    {#if level!=='capsule'}
      <ul class="plot-legend small muted" aria-label="Blank statistics legend" title={formula}>
        <li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M0 3H16V13H0Z" fill="currentColor" opacity=".15"/><path d="M0 8H16" stroke="currentColor"/></svg>Mean ± sample SD</li>
        <li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2L13 8L8 14L3 8Z" fill="currentColor"/></svg>Weighted mean ± stored 1σ</li>
        <li>Missing uncertainty stays missing. Server bins are complete.</li>
      </ul>
    {:else}
      <ul class="plot-legend small muted" aria-label="Blank sources and notation">
        <li><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>Reduction Pbc</li>
        <li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3H13V13H3Z" fill="currentColor"/></svg>Measured lab blank</li>
        <li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2L13 13H3Z" fill="currentColor"/></svg>Entered assumption</li>
        <li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8H14M8 2V14" stroke="currentColor" stroke-width="2"/></svg>Stale revision</li>
        <li>Bars: stored σ</li><li>Faded: superseded</li><li>Dates: measurement or chemistry</li>
      </ul>
    {/if}
    {#if level==='all'}<p class="small muted">All sets visible to your account, across accessible labs. Active eligible assertions; sources can coexist.</p>{/if}
    {/if}
    </div>
      {#if hasPlotted}
      <Plot compact plotLabel="Blank history" pointActions={false} hoverSummary {marks} {bands} fitBounds={fit} emptyBounds={{x:[0,1],y:[0,1]}} {selected} onselect={s=>void select(s.key)} onbox={()=>{}} bind:viewport sharedHover={false} keyboardPoints legend={false} xLabel="Date (UTC)" xCalendar fitPadding={16} yLabel="Pb blank (pg)" yAxisInset={10} />
      {:else if busy}
        <div class="blank-loading small" aria-hidden="true">Loading blank history…</div>
      {:else if available && !error && (setId || level==='all')}
        <div class="blank-empty" data-testid="blank-empty-state">
          <p class="small">{level==='capsule' ? (loadedCount ? 'No eligible blank values to plot for this capsule.' : `No stored blank history for ${chosen ? `${chosen.name} ${chosen.code}, position ${chosen.capsule_labels[position-1] || position}` : 'this capsule'}.`) : loadedCount ? 'No stored blank values to plot for the visible selection.' : 'No stored blank statistics for this selection.'}</p>
          <p class="small muted">Reduction Pbc values, measured lab blanks and assumptions appear here once recorded.</p>
        </div>
      {/if}
    </div>

    {#if level!=='capsule' && series.length}<div class="row count-strip small" aria-label="Blank counts per bin">{#each series as r (statKey(r))}<button class="btn small" title={statSummary(r)} onclick={()=>void select(statKey(r))}><Facts values={{Bin: r.batch_label??r.bin_key, Set: r.set_key ? sets.find(s=>s.id===r.set_key)?.code??r.set_key : null, n: r.n}} /></button>{/each}</div>{/if}
    {#if !compactEmpty && (loadedCount > 0 || readonly || showExcluded || cursor || overlayCursor)}
    <div class="table-scroll" bind:this={table} onkeydown={tableKey} role="grid" tabindex="0" aria-label="Blank history records">
      {#if level==='capsule'}
        <div class="record-sort"><label>Sort <select aria-label="Sort blank history" value={`${sort}:${descending?'desc':'asc'}`} onchange={event=>{const [key,direction]=event.currentTarget.value.split(':');sort=key;descending=direction==='desc';}}>
          {#each historyColumns as [key,title]}<option value={`${key}:desc`}>{title}; descending</option><option value={`${key}:asc`}>{title}; ascending</option>{/each}
        </select></label></div>
        <table class="record-table" aria-label="Capsule blank points"><thead><tr>{#each historyColumns as [key,title]}<th aria-sort={sort===key?(descending?'descending':'ascending'):'none'}><button onclick={()=>sortBy(key)}>{title}</button></th>{/each}</tr></thead><tbody>
          {#each orderedUses as r (r.row_id)}<tr data-blank-row={r.row_id} aria-selected={selected===r.row_id} class:current-use={r.fraction_id===currentUse}><td data-label="Date / basis"><span class="record-value">{displayDate(r.used_on)}<br /><span class="muted">{r.date_basis}</span></span></td><td data-label="Batch"><span class="record-value">{r.batch_label}</span></td><td data-label="Fraction"><span class="record-value"><button class="btn small" data-select onclick={()=>void select(r.row_id)}>{r.fraction_name}{r.fraction_id===currentUse?' (selected use)':''}</button></span></td><td data-label="Mineral"><span class="record-value">{r.mineral??'not recorded'}</span></td><td data-label="Run kind"><span class="record-value">{r.run_kind??'unknown'}</span></td><td data-label="Value ± u (σ)"><span class="record-value">{valueLabel(r.pb_blank_pg,r.uncertainty_pg,r.uncertainty_sigma)}</span></td><td data-label="Source"><span class="record-value">{sourceLabels[r.source]}</span></td><td data-label="Revision state"><span class="record-value">{revisionLabel(r)}</span></td></tr>{/each}
        </tbody></table>
        {#if loaded&&!eligible.length&&available}<p class="small muted">No eligible blank values in the loaded history.</p>{/if}
      {:else}
        <table aria-label="Blank statistics"><thead><tr>{#each [['bin_date','Date / bin'],['set_key','Set'],['mean_pg','Mean ± SD (pg)'],['weighted_mean_pg','Weighted mean ± u'],['n','Counts and sources']] as [key,title]}<th aria-sort={sort===key?(descending?'descending':'ascending'):'none'}><button onclick={()=>sortBy(key)}>{title}</button></th>{/each}</tr></thead><tbody>{#each orderedStats as r (statKey(r))}<tr data-blank-row={statKey(r)} aria-selected={selected===statKey(r)}><td><button class="btn small" data-select onclick={()=>void select(statKey(r))}>{r.batch_label??r.bin_key}</button><br />{r.bin_date??'date not recorded'}</td><td>{r.set_key?sets.find(s=>s.id===r.set_key)?.name??r.set_key:'Combined'}</td><td>{pg(r.mean_pg)} ± {pg(r.sd_pg)}</td><td>{valueLabel(r.weighted_mean_pg,r.weighted_uncertainty_pg,r.weighted_uncertainty_sigma)}</td><td>{statSummary(r)}</td></tr>{/each}</tbody></table>
        {#if loaded&&!series.length&&available}<p class="small muted">No blank statistics in the loaded history.</p>{/if}
      {/if}
    </div>
    {/if}
    {#if cursor}<button class="btn small" disabled={busy} onclick={()=>void load(true)}>Load more blank history</button>{/if}
    {#if overlayCursor&&overlay}<button class="btn small" disabled={busy} onclick={()=>void load(false,true)}>Load more set overlays</button>{/if}
    {#if showExcluded}
      {#if level==='capsule'}<table aria-label="Excluded and unrecorded capsule uses"><thead><tr><th>Date</th><th>Batch / fraction</th><th>State and reason</th></tr></thead><tbody>{#each exclusions as r (r.row_id)}<tr><td>{displayDate(r.used_on)}</td><td>{r.batch_label} / {r.fraction_name}</td><td>{r.eligibility}: {r.eligibility_reason}{r.source==='not_recorded'?'. No observation recorded for current capsule use.':''}</td></tr>{/each}</tbody></table>{:else}
        <p class="small muted">The server supplies exclusion counts here. Use By capsule to inspect individual excluded and unrecorded uses.</p>
        <table aria-label="Excluded and unrecorded blank counts"><thead><tr><th>Bin / set</th><th>Excluded / not recorded</th><th>Reasons (uses)</th></tr></thead><tbody>{#each series as r (statKey(r))}<tr><td>{r.batch_label??r.bin_key} {r.set_key}</td><td>{r.excluded_uses} / {r.not_recorded_uses}</td><td>{#each Object.entries(r.excluded_reasons) as [reason,n]}<div>{reason}: {n}</div>{/each}{#each Object.entries(r.not_recorded_reasons) as [reason,n]}<div>{reason}: {n}</div>{/each}</td></tr>{/each}</tbody></table>
      {/if}
    {/if}
    {#if message}<p class="small" role="status">{message}</p>{/if}
    {#if pending.length}<p class="small" role="status">{pending.length} blank entries saved here, not sent yet. Inspect Saved edits for delivery or permission errors.</p>{/if}
    {#if entry&&canAdd}
      <form class="panel stack" aria-label="Add measured blank" onsubmit={e=>{e.preventDefault();void save();}}>
        <h4>Add measured blank</h4><p class="small muted">Capsule: {chosen?.name}. Position: {position}. Saving adds an assertion. Corrections supersede a previous entry and require a note.</p>
        <label>Capsule use <select required bind:value={useId} disabled={saving} onchange={()=>supersedes=''}><option value="">Choose batch / fraction</option>{#each uses as r}<option value={r.fraction_id}>Batch: {r.batch_label}. Fraction: {r.fraction_name}. Run: {r.run_kind??'unknown'}</option>{/each}</select></label>
        {#if cursor}<p class="small muted">Only loaded uses are offered. Load more blank history for earlier uses.</p>{/if}
        <p class="small" role="status">{#if use}<Facts values={{Eligibility: use.eligibility, Reason: use.eligibility_reason}} />{:else}Choose a use to see server eligibility.{/if}</p>
        <label>Blank source <select bind:value={source} disabled={saving} onchange={()=>supersedes=''}><option value="measured_lab_blank">Measured lab blank</option><option value="entered_assumption">Assumption</option></select></label>
        {#if use&&source==='measured_lab_blank'&&use.run_kind!=='lab_blank'}<p class="small">Measured lab blank requires a registered blank run. This use can record an assumption.</p>{/if}
        <label>Correction <select bind:value={supersedes} disabled={saving}><option value="">New independent entry</option>{#each corrections as r}<option value={r.observation_id??''}>Supersede date: {displayDate(r.used_on)}. Blank: {r.pb_blank_pg} pg. ID: {r.observation_id}</option>{/each}</select></label>
        <div class="row"><label>Pb blank (pg)<input required inputmode="decimal" pattern={'[0-9]+([.][0-9]{1,24})?'} bind:value={value} disabled={saving} /></label><label>Uncertainty (pg)<input inputmode="decimal" pattern={'[0-9]+([.][0-9]{1,24})?'} bind:value={uncertainty} disabled={saving} /></label><label>Sigma<select bind:value={sigma} disabled={saving}><option value={1}>1σ</option><option value={2}>2σ</option></select></label></div>
        <label>Measurement date (optional)<input type="date" bind:value={date} disabled={saving} /></label><p class="small muted">Without a measurement date, the server uses the chemistry date.</p>
        <label>Note <textarea bind:value={note} required={!!supersedes} disabled={saving}></textarea></label>
        {#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
        <button class="btn primary" disabled={saving||busy||!!pending.length||!use||source==='measured_lab_blank'&&use.run_kind!=='lab_blank'}>Save blank here</button>
      </form>
    {/if}
  </div>
</section>
<style>
  .blank-history{flex:1;min-height:0;max-width:100%;min-width:0;padding:0;margin:0;overflow:hidden;container:blank-history / inline-size}
  .blank-scroll{height:100%;overflow:auto;overflow-x:hidden;padding:8px;display:flex;flex-direction:column;gap:4px;box-sizing:border-box;scrollbar-gutter:stable;overflow-wrap:anywhere}
  .controls-frame:has(>p){height:128px;min-height:128px}.controls-frame{overflow:auto;height:var(--control-height);min-height:var(--control-height);flex:none;display:flex;flex-direction:column;gap:4px}
  header .btn{height:var(--control-height);padding:3px 8px;font-size:var(--font-label);line-height:18px}header{justify-content:space-between;height:var(--control-height);min-height:var(--control-height);flex:none;overflow:hidden}h3,h4,p{margin:0}.row{flex-wrap:wrap;gap:6px}.filters{align-items:center;align-content:start;flex:none}
  label{display:flex;align-items:center;gap:5px;font-size:var(--font-label);min-width:0;white-space:nowrap}select,input,textarea{max-width:100%;min-width:0}select{font-size:var(--font-label);height:var(--control-height);padding:3px 5px;max-width:160px}input:not([type=checkbox]){width:125px}textarea{width:100%}
  .plot-frame{height:calc(100% - 76px);min-height:368px;flex:none;display:flex;flex-direction:column;min-width:0}
  .plot-frame.empty-plot{height:auto;min-height:0;gap:4px}
  .plot-caption{height:54px;min-height:54px;flex:none;display:flex;align-content:start;align-items:baseline;flex-wrap:wrap;gap:0 8px;overflow:auto;overflow-x:hidden}
  .plot-frame.empty-plot .plot-caption{height:auto;min-height:0;overflow:visible}
  .blank-empty{display:grid;gap:3px;padding:12px 14px;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--plot-bg)}
  .blank-loading{flex:1;min-height:120px;display:grid;place-items:center;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--plot-bg);color:var(--text-muted)}
  .plot-caption .small{font-size:var(--font-label);line-height:18px}.read-status{flex:none;max-width:100%}.read-status:empty{display:none}.overlay-legend{flex:1;min-width:0;max-height:calc(2 * var(--control-height));overflow:auto;overflow-x:hidden;flex-wrap:wrap}.overlay-legend .btn{flex:0 1 auto;min-width:0;white-space:normal;overflow-wrap:anywhere;font-size:var(--font-label);padding:2px 5px}
  .table-scroll{max-height:240px;overflow:auto;overflow-x:hidden;flex:none;min-height:70px}.count-strip{min-height:var(--control-height);max-height:70px;overflow:auto;flex:none}
  table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:var(--font-label)}th,td{padding:5px 3px;text-align:left;vertical-align:top;border-bottom:1px solid var(--hairline);overflow-wrap:anywhere}th{position:sticky;top:0;background:var(--plot-bg);z-index:1}th button{font:inherit;white-space:normal;text-align:left;color:inherit;background:none;border:0;padding:0;cursor:pointer}tr[aria-selected=true]{background:var(--accent-soft)}.current-use{outline:2px solid var(--focus);outline-offset:-1px}.small{font-size:var(--font-label)}.table-scroll .btn{font-size:var(--font-label);padding:2px;white-space:normal;text-align:left}form{padding:10px;min-width:0}form label{align-items:flex-start}form select{max-width:100%}
  .compact{height:760px;min-height:760px;flex:none}.compact .controls-frame:has(>p){height:auto;min-height:0;overflow:visible}.controls-frame{overflow:auto;height:auto;min-height:0}.compact .plot-caption{height:158px;min-height:158px}.compact .plot-frame{height:460px;min-height:460px}
  .record-sort{display:none}
  .plot-legend{list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:2px 14px;min-width:0}
  .plot-legend li{display:flex;align-items:center;gap:5px;min-width:0}
  .plot-legend svg{width:16px;height:16px;flex:none}
  @container blank-history (max-width:560px){
    .record-table,.record-table tbody,.record-table tr{display:block}
    .record-table thead{display:none}
    .record-sort{display:block;position:sticky;top:0;background:var(--plot-bg);padding:4px 0;z-index:2}
    .record-sort label{width:100%}.record-sort select{flex:1;max-width:100%}
    .record-table tr{padding:6px 0;border-bottom:1px solid var(--hairline)}
    .record-table td{display:grid;grid-template-columns:92px minmax(0,1fr);gap:8px;border:0;padding:3px}
    .record-table td::before{content:attr(data-label);color:var(--text-muted)}
    .record-value{min-width:0}.record-table .btn{justify-self:start}
  }
  @media(max-width:1100px){.filters{gap:4px}.controls-frame:has(>p){height:128px;min-height:128px}.controls-frame{overflow:auto;height:64px;min-height:64px}.plot-frame{height:calc(100% - 108px);min-height:392px}.plot-frame.empty-plot{height:auto;min-height:0}.plot-caption{height:78px;min-height:78px}.plot-frame.empty-plot .plot-caption{height:auto;min-height:0}.compact .controls-frame{height:auto;min-height:0}.compact .plot-frame{height:460px;min-height:460px}.compact .plot-frame.empty-plot{height:auto;min-height:0}}
</style>
