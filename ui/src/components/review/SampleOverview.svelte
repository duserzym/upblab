<script lang="ts">
  import { tick, untrack, onDestroy } from 'svelte';
  import { discoveryOwner, parentSamples, type ParentSample, type SampleParent } from '../../lib/sample-discovery-api';
  import { parentSampleKey, sampleGroups, SampleOverviewState } from '../../lib/sample-overview';
  let { parent, onclose, onselect }: {
    parent: SampleParent;
    onclose: () => void;
    onselect: (sample: ParentSample, additive: boolean) => Promise<void>;
  } = $props();
  const model = new SampleOverviewState(parentSamples, value => view = value);
  let view = $state.raw(model.value);
  let filter = $state<HTMLInputElement>();
  let dialog = $state<HTMLDivElement>();
  let choosing = $state(false), selectError = $state('');
  const groups = $derived(sampleGroups(view.items, view.filter));
  const unknowns = $derived(view.items.filter(s => !s.is_standard).length);
  const standards = $derived(view.items.filter(s => s.is_standard).length);
  $effect(() => { const target = parent; untrack(() => { void model.open(target); }); });
  let owner = discoveryOwner();
  $effect(() => { const next = discoveryOwner(); if (next !== owner) { owner = next; untrack(() => { model.close(); onclose(); }); } });
  const restore = typeof document === 'undefined' ? null : document.activeElement;
  $effect(() => { void tick().then(() => filter?.focus()); });
  onDestroy(() => { model.close(); if (restore instanceof HTMLElement && restore.isConnected) restore.focus(); });
  async function choose(sample: ParentSample, event: MouseEvent) {
    if (choosing) return;
    choosing = true; selectError = '';
    try { await onselect(sample, event.metaKey || event.ctrlKey); onclose(); }
    catch (error) { selectError = String(error); }
    finally { choosing = false; }
  }
  function keyboard(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onclose(); }
    if (event.key === 'Tab' && dialog) {
      const items = [...dialog.querySelectorAll<HTMLElement>('input,button:not(:disabled)')];
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }
</script>
<div class="sample-overview panel" role="dialog" aria-modal="true" aria-label={`Samples in ${parent.name}`} data-testid="sample-overview" tabindex="-1" bind:this={dialog} onkeydown={keyboard}>
  <div class="overview-header row">
    <strong>Samples in {parent.name}</strong>
    <span class="muted">{unknowns} Unknowns · {standards} Standards</span>
    <button class="btn" data-testid="sample-overview-close" aria-label="Close samples" onclick={onclose}>Close</button>
  </div>
  <input data-testid="sample-overview-filter" type="search" aria-label="Filter samples" placeholder="Filter samples…" value={view.filter} bind:this={filter} oninput={event => model.filter(event.currentTarget.value)} />
  {#if view.loading}<p role="status">Loading samples… {view.items.length} loaded</p>{/if}
  {#if view.notice}<p role="status">{view.notice}</p>{/if}
  {#if view.error || selectError}<p role="alert">{view.error || selectError}</p><button class="btn" onclick={() => void model.open(parent)}>Retry samples</button>{/if}
  <div class="sample-groups" aria-busy={view.loading}>
    {#each groups as group}
      {#if group.items.length}
        <section aria-label={group.name}>
          <h2>{group.name} ({group.items.length})</h2>
          <div class="sample-grid">
            {#each group.items as sample (parentSampleKey(sample))}
              <button class="overview-item" data-testid="sample-overview-item" data-sample-id={sample.id ?? `label:${sample.name}`} disabled={choosing}
                title={`${sample.name} · ${sample.material} · ${sample.spot_count} spots${sample.is_standard ? ` · Standard: ${sample.reference_material_names.join(', ')}` : ''} · ${sample.unknown_count} unknown / ${sample.standard_count} standard acquisitions`}
                onclick={event => void choose(sample, event)}>
                <span class="sample-name">{sample.name}</span><span class="sample-facts">{sample.material} · {sample.spot_count} spots{#if sample.is_standard} · Standard {sample.reference_material_names.join(', ')}{/if}</span>
              </button>
            {/each}
          </div>
        </section>
      {/if}
    {/each}
    {#if !view.loading && !view.error && !groups.some(g => g.items.length)}<p>No samples match.</p>{/if}
  </div>
</div>
<style>
  .sample-overview {position:absolute;inset:0;z-index:40;background:var(--bg);display:flex;flex-direction:column;gap:8px;padding:12px;min-height:0;min-width:0;overflow:hidden;border-radius:0;}
  .overview-header {flex:none;gap:12px;flex-wrap:wrap;}.overview-header strong {overflow-wrap:anywhere;}.overview-header .btn {margin-left:auto;}
  input {flex:none;font-size:var(--font-label);}
  p {font-size:var(--font-label);margin:0;}
  .sample-groups {overflow:auto;min-height:0;overscroll-behavior:contain;}
  h2 {font-size:var(--font-label);margin:6px 0;}
  .sample-grid {display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:1px 6px;}
  .overview-item {display:flex;align-items:baseline;gap:5px;min-width:0;padding:1px 4px;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:transparent;color:var(--text);text-align:left;cursor:pointer;height:19px;font-size:var(--font-label);line-height:1.1;}
  .overview-item:hover {background:var(--row-hover);}.overview-item:focus-visible {outline:2px solid var(--focus);}
  .sample-name {font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;}
  .sample-facts {font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;color:var(--text-muted);}
</style>
