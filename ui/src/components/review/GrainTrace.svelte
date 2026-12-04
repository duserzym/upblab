<script lang="ts">
  import { untrack, onDestroy } from 'svelte';
  import { grainTraceRegistryPage } from '../../lib/grain-trace-api';
  import { grainTraceDatePage } from '../../lib/grain-trace-dates';
  import { timsSpot } from '../../lib/tims-review';
  import { traceOwner } from '../../lib/grain-trace-navigation.svelte';
  import GrainImage from '../tims/GrainImage.svelte';
  import { dateLabel, type ReviewSpot } from '../../lib/review-data';
  import { grainTraceSpots, grainTraceFractions } from '../../lib/grain-trace';
  import { traceNavigation, type TraceLocation } from '../../lib/grain-trace-navigation.svelte';
  import { capsuleLabel, type FractionOut, type SourceOut, type ListPage } from '../../lib/tims-api';
  import { review } from '../../lib/review.svelte';
  let { source, spots = [], fractions = [], origin, enabled = true }: {
    source: SourceOut; spots?: ReviewSpot[];
    fractions?: { fraction: FractionOut; date?: ReviewSpot | null }[];
    origin?: TraceLocation; enabled?: boolean;
  } = $props();
  let geometryProject = $state<string | null>(null);
  const linked = $derived(grainTraceSpots(source, spots));
  let registry = $state.raw<FractionOut[]>([]), registryPage = $state.raw<ListPage<FractionOut> | null>(null), registryBusy = $state(false), registryError = $state('');
  let registryGeneration = 0;
  const fractionIndex = $derived.by(() => {
    const index = new Map(fractions.map(item => [item.fraction.id, item]));
    for (const fraction of registry) index.set(fraction.id,{fraction,date:index.get(fraction.id)?.date});
    return index;
  });
  const linkedFractions = $derived(grainTraceFractions(source, [...fractionIndex.values()].map(item => item.fraction)));
  $effect(() => {
    const owner=traceOwner(), key=JSON.stringify([source.id,source.grain_id,source.atlas_grain_id,source.spot_id,source.atlas_spot_id,source.retired_at]), allowed=enabled;
    const generation=++registryGeneration;
    void key;
    untrack(()=>{registry=[];registryPage=null;registryError='';registryBusy=false;if(allowed)void loadRegistry(false,generation,owner);});
    return ()=>{registryGeneration++;};
  });
  async function loadRegistry(more=false,generation=registryGeneration,owner=traceOwner()) {
    if(registryBusy)return;
    registryBusy=true;registryError='';
    const current=()=>generation===registryGeneration&&owner===traceOwner();
    try {
      const page=more?await registryPage?.more():await grainTraceRegistryPage(source);
      if(!current())return;
      registry=more?[...registry,...(page?.items??[])]:page?.items??[];registryPage=page??null;
    } catch(error){if(current())registryError=`Could not read registered TIMS links: ${String(error)}`;}
    finally{if(current())registryBusy=false;}
  }
  const project = $derived(linked.find(spot => spot.atlasProjectId)?.atlasProjectId
    ?? review.mounts.find(mount => mount.id === source.mount_id)?.atlas?.project_id ?? geometryProject);
  const current = $derived(origin ?? (review.selected ? { method: 'la' as const, spot: review.selected } : undefined));
  let shown = $state(20);
  let dates = $state.raw<Record<string, ReviewSpot>>({}), datesError = $state(''), datesBusy = $state(false);
  let requested = $state(0), dateCursor = $state<string | null>(null), dateGeneration = 0;
  const missingIds = $derived(linkedFractions.filter(fraction => !fractionIndex.get(fraction.id)?.date).map(fraction => fraction.id));
  const dateKey = $derived(missingIds.join(','));
  let dateContext = '';
  $effect(() => {
    const owner = traceOwner(), context = JSON.stringify([owner,source.id]), key = dateKey, allowed = enabled && !registryBusy;
    untrack(() => {
      if (dateContext !== context) { dateContext=context;dateGeneration++;dates={};datesError='';requested=0;dateCursor=null;datesBusy=false; }
      if (allowed && key && requested===0 && !datesBusy) void loadDates();
    });
  });
  onDestroy(()=>{dateGeneration++;});
  async function loadDates(more=false, generation=dateGeneration, owner=traceOwner()) {
    if (datesBusy) return;
    const start = more ? dateCursor ? Math.max(0,requested-200) : requested : 0;
    const ids=missingIds.slice(start,start+200);
    if (!ids.length) return;
    datesBusy=true; datesError='';
    const current=()=>generation===dateGeneration && owner===traceOwner();
    try {
      const page=await grainTraceDatePage(ids,more?dateCursor??undefined:undefined);
      if (!current()) return;
      const next={...dates};
      for (const row of page.items) {
        const revision=row.current_date??row.latest_date;
        if (revision) next[row.fraction_id]=timsSpot(revision,fractionIndex.get(row.fraction_id)?.fraction,row);
      }
      dates=next;requested=start+ids.length;dateCursor=page.next;
    } catch(error) {if(current())datesError=`Could not read linked TIMS dates: ${String(error)}`;}
    finally {if(current())datesBusy=false;}
  }
  $effect(() => { void source.id; shown = 20; geometryProject = null; });
</script>
<section class="grain-trace stack" aria-label="Grain trace" data-testid="grain-trace">
  <header><h3>Grain trace</h3><span class="muted">{source.grain_label ?? 'Registered grain'}</span></header>
  <div class="trace-image">
    <GrainImage {source} size={96} loadGeometry {enabled} ongeometry={geometry => geometryProject = geometry.current_project_uuid ?? null} />
    <div class="stack image-link">
      <strong>Image / SEM</strong>
      {#if project && (source.atlas_grain_id || source.atlas_spot_id)}
        <button class="trace-link" onclick={() => traceNavigation.go({ method:'image', source, project:project!, spot:linked[0] }, current)}>Open grain image</button>
      {:else}<span class="muted">No registered image link.</span>{/if}
    </div>
  </div>
  <div class="trace-dataset"><strong>LA-ICP-MS spots</strong>
    {#each linked.slice(0, shown) as spot (spot.key)}
      <button class="trace-link" onclick={() => traceNavigation.go({method:'la',spot}, current)}><span>{spot.label}</span><span>{dateLabel(spot)}{spot.date ? ' Ma' : ''}</span></button>
    {:else}<p class="muted">No registered LA-ICP-MS results in the loaded page.</p>{/each}
    {#if linked.length > shown}<button class="trace-link" onclick={() => shown += 20}>Show more linked spots ({linked.length - shown})</button>{/if}
  </div>
  <div class="trace-dataset"><strong>TIMS fractions</strong>
    {#each linkedFractions.slice(0, shown) as fraction (fraction.id)}
      {@const date = fractionIndex.get(fraction.id)?.date ?? dates[fraction.id]}
      <button class="trace-link" onclick={() => traceNavigation.go({method:'tims',fractionId:fraction.id,sampleId:fraction.sample.id},current)}><span>{fraction.name} ({capsuleLabel(fraction)})</span><span>{date?.date ? `${dateLabel(date)} Ma` : datesBusy ? 'Loading recorded dates…' : 'No date in the loaded results'}</span></button>
    {:else}<p class="muted">No registered TIMS fraction in the loaded page.</p>{/each}
    {#if registryError}<p class="muted" role="status">{registryError}</p><button class="trace-link" onclick={() => void loadRegistry()}>Retry registered links</button>{/if}
    {#if registryPage?.nextCursor}<button class="trace-link" disabled={registryBusy} onclick={() => void loadRegistry(true)}>Load more registered fractions</button>{/if}
    {#if datesError}<p class="muted" role="status">{datesError}</p><button class="trace-link" onclick={() => void loadDates(requested>0)}>Retry linked dates</button>{/if}
    {#if dateCursor || requested > 0 && requested < missingIds.length}<button class="trace-link" disabled={datesBusy} onclick={() => void loadDates(true)}>Load more linked dates</button>{/if}
    {#if linkedFractions.length > shown}<button class="trace-link" onclick={() => shown += 20}>Show more linked fractions ({linkedFractions.length - shown})</button>{/if}
  </div>
</section>
<style>
  .grain-trace { min-width: 0; max-width: 640px; gap: 12px; border-top: 1px solid var(--hairline); padding: 12px 0 8px; margin-top: 4px; font-size: var(--font-label); overflow-wrap: anywhere; }
  header { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; justify-content: space-between; }
  h3 { font-size: var(--font-body); font-weight: 600; color: var(--text); margin: 0; letter-spacing: -0.01em; }
  .trace-image { display: flex; gap: 12px; align-items: center; min-width: 0; padding: 8px 10px; border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: color-mix(in srgb, var(--plot-bg) 65%, transparent); }
  .image-link { min-width: 0; gap: 4px; }
  .image-link strong { font-weight: 600; color: var(--text); }
  .trace-dataset { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding-top: 10px; border-top: 1px solid var(--hairline); }
  .trace-dataset strong { font-size: var(--font-label); font-weight: 600; color: var(--text-muted); margin-bottom: 3px; }
  .trace-link { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; justify-content: space-between; width: 100%; min-height: var(--control-compact); color: var(--accent); font-size: var(--font-label); font-weight: 550; background: transparent; border: 0; border-radius: var(--radius-sm); padding: 4px 6px; text-align: left; cursor: pointer; min-width: 0; white-space: normal; overflow-wrap: anywhere; }
  .trace-image .trace-link { width: auto; padding: 4px 0; }
  .trace-link span:last-child:not(:first-child) { color: var(--text); font-weight: 450; font-variant-numeric: tabular-nums; margin-left: auto; }
  .trace-link:hover { background: var(--row-hover); text-decoration: none; }
  .trace-link:hover span:first-child, .trace-image .trace-link:hover { text-decoration: underline; }
  .trace-link:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .trace-link:active { background-image: linear-gradient(var(--press), var(--press)); }
  p { margin: 2px 0; line-height: 1.45; }
</style>
