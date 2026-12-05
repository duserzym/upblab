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
<div class="overview-backdrop">
  <div class="sample-overview" data-density={view.items.length <= 40 ? 'comfortable' : view.items.length <= 120 ? 'compact' : 'dense'}
    role="dialog" aria-modal="true" aria-label={`Samples in ${parent.name}`} data-testid="sample-overview" tabindex="-1" bind:this={dialog} onkeydown={keyboard}>
    <div class="overview-header">
      <strong class="overview-title" title={`Samples in ${parent.name}`}>Samples in {parent.name}</strong>
      <div class="overview-counts">
        <span class="pill-count"><strong>{view.items.length}</strong> total</span>
        <span class="pill-count"><strong>{unknowns}</strong> Unknowns</span>
        <span aria-hidden="true">·</span>
        <span class="pill-count"><strong>{standards}</strong> Standards</span>
      </div>
      <div class="overview-filter-wrap">
        <svg class="ico search-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
        <input class="overview-filter" data-testid="sample-overview-filter" type="search" aria-label="Filter samples" placeholder="Filter samples…"
          value={view.filter} bind:this={filter} oninput={event => model.filter(event.currentTarget.value)} />
      </div>
      <span class="overview-hint" aria-hidden="true">Click to select · ⌘-click to add</span>
      <button class="overview-close" data-testid="sample-overview-close" aria-label="Close samples" onclick={onclose}>
        Close <kbd aria-hidden="true">Esc</kbd>
      </button>
    </div>
    {#if view.loading || view.notice || view.error || selectError}
      <div class="overview-banners">
        {#if view.loading}
          <p class="overview-status" role="status"><span class="spinner" aria-hidden="true"></span><span>Loading samples… {view.items.length} loaded</span></p>
        {/if}
        {#if view.notice}
          <p class="overview-status" role="status">{view.notice}</p>
        {/if}
        {#if view.error || selectError}
          <div class="overview-error">
            <svg class="ico err-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
            <p class="err-copy" role="alert">{view.error || selectError}</p>
            <button class="err-action" onclick={() => void model.open(parent)}>Retry samples</button>
          </div>
        {/if}
      </div>
    {/if}
    <div class="sample-groups" aria-busy={view.loading}>
      {#each groups as group}
        {#if group.items.length}
          <section class="overview-group" aria-label={group.name}>
            <h2 class="overview-group-head">
              <span>{group.name}</span>
              <span class="g-count">{group.items.length}</span>
              <span class="g-rule" aria-hidden="true"></span>
            </h2>
            <div class="sample-grid" class:standards-grid={group.name === 'Standards'}>
              {#each group.items as sample (parentSampleKey(sample))}
                <button class="overview-item" class:is-standard={sample.is_standard} data-testid="sample-overview-item" data-sample-id={sample.id ?? `label:${sample.name}`} disabled={choosing}
                  title={`${sample.name} · ${sample.material} · ${sample.spot_count} spots${sample.is_standard ? ` · Standard: ${sample.reference_material_names.join(', ')}` : ''} · ${sample.unknown_count} unknown / ${sample.standard_count} standard acquisitions`}
                  onclick={event => void choose(sample, event)}>
                  {#if sample.is_standard}
                    <span class="ov-std-flag">Standard</span>
                    <span class="ov-name">
                      {sample.name}{#if sample.reference_material_names.length && sample.reference_material_names.join(', ') !== sample.name}<span class="ov-ref">{' · '}{sample.reference_material_names.join(', ')}</span>{/if}
                    </span>
                    <span class="ov-mat">{sample.material}</span>
                    <span class="ov-spots">{sample.spot_count}</span>
                  {:else}
                    <span class="ov-dot" aria-hidden="true"></span>
                    <span class="ov-name">{sample.name}</span>
                    <span class="ov-mat">{sample.material}</span>
                    <span class="ov-spots">{sample.spot_count}</span>
                  {/if}
                </button>
              {/each}
            </div>
          </section>
        {/if}
      {/each}
      {#if !view.loading && !view.error && !groups.some(g => g.items.length)}
        <p class="overview-empty">No samples match.</p>
      {/if}
    </div>
  </div>
</div>
<style>
  .overview-backdrop {
    position: absolute;
    inset: 0;
    z-index: 40;
    background: color-mix(in srgb, var(--bg) 24%, var(--glass-edge));
    padding: 4px 8px 8px;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
  }

  .sample-overview {
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    container-type: inline-size;
    background: color-mix(in srgb, var(--plot-bg) 96%, transparent);
    border: 1px solid color-mix(in srgb, var(--text) 20%, transparent);
    border-radius: 12px;
    box-shadow: var(--glass-shadow);
    overflow: hidden;
    -webkit-backdrop-filter: blur(var(--blur));
    backdrop-filter: blur(var(--blur));
  }
  @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    .sample-overview {
      background: var(--plot-bg);
    }
  }

  .ico {
    width: 14px;
    height: 14px;
    stroke: currentColor;
    fill: none;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    flex: none;
  }

  .overview-header {
    flex: none;
    height: 44px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
    border-bottom: 1px solid var(--hairline);
    background: color-mix(in srgb, var(--bg) 45%, var(--plot-bg));
    min-width: 0;
  }

  .overview-title {
    margin: 0;
    font-size: 14px;
    font-weight: 650;
    letter-spacing: -0.01em;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .overview-counts {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }
  .pill-count {
    padding: 1px 7px;
    border-radius: 999px;
    border: 1px solid var(--hairline);
    background: var(--plot-bg);
    font-size: 11.5px;
    color: var(--text-muted);
    line-height: 1.4;
  }
  .pill-count strong {
    color: var(--text);
    font-weight: 620;
  }

  .overview-filter-wrap {
    position: relative;
    width: 240px;
    flex: 0 1 240px;
    min-width: 140px;
    margin-left: auto;
  }
  .overview-filter-wrap .search-ico {
    position: absolute;
    left: 8px;
    top: 50%;
    transform: translateY(-50%);
    width: 13px;
    height: 13px;
    color: var(--text-faint);
    pointer-events: none;
  }
  .overview-filter-wrap:focus-within .search-ico {
    color: var(--accent);
  }
  .overview-filter {
    width: 100%;
    height: var(--control-height);
    min-height: var(--control-height);
    padding: 0 8px 0 26px;
    border-radius: 7px;
    border: 1px solid var(--hairline);
    background: var(--plot-bg);
    font-size: var(--font-label);
    color: var(--text);
    transition: border-color var(--motion), box-shadow var(--motion);
  }
  .overview-filter:hover {
    border-color: color-mix(in srgb, var(--text) 20%, transparent);
  }
  .overview-filter:focus,
  .overview-filter:focus-visible {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
    outline: none;
  }
  .overview-filter::placeholder {
    color: var(--text-faint);
  }

  .overview-hint {
    font-size: 11.5px;
    color: var(--text-faint);
    white-space: nowrap;
    flex: none;
  }

  .overview-close {
    height: var(--control-compact);
    min-height: var(--control-compact);
    padding: 0 9px;
    border-radius: 7px;
    border: 1px solid var(--hairline);
    background: var(--plot-bg);
    color: var(--text-muted);
    font-size: var(--font-label);
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    flex: none;
    white-space: nowrap;
    transition: border-color var(--motion), color var(--motion);
  }
  .overview-close:hover {
    border-color: var(--accent);
    color: var(--text);
  }
  .overview-close kbd {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--text-faint);
  }

  .overview-banners {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 12px 0;
  }
  .overview-status {
    margin: 0;
    padding: 6px 10px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--bg) 52%, var(--plot-bg));
    border: 1px solid var(--hairline);
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12.5px;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .overview-status .spinner {
    width: 14px;
    height: 14px;
  }

  .overview-error {
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 42%, transparent);
    background: color-mix(in srgb, var(--danger) 8%, transparent);
    color: var(--danger);
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .err-ico {
    width: 16px;
    height: 16px;
    flex: none;
  }
  .err-copy {
    margin: 0;
    flex: 1;
    min-width: 0;
    font-size: 12.5px;
    font-weight: 550;
    overflow-wrap: anywhere;
  }
  .err-action {
    height: var(--control-compact);
    min-height: var(--control-compact);
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--danger) 50%, transparent);
    background: var(--plot-bg);
    color: var(--danger);
    font-size: var(--font-label);
    font-weight: 550;
    cursor: pointer;
    white-space: nowrap;
    flex: none;
  }
  .err-action:hover {
    background: color-mix(in srgb, var(--danger) 10%, var(--plot-bg));
  }

  .sample-groups {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
    padding: 8px 12px 10px;
  }

  .overview-group + .overview-group {
    margin-top: 8px;
  }
  .overview-group-head {
    height: 20px;
    margin: 0 0 4px;
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 11.5px;
    font-weight: 650;
    color: var(--text-muted);
    letter-spacing: 0.01em;
    line-height: 1;
  }
  .overview-group-head .g-count {
    font-weight: 500;
    color: var(--text-faint);
    font-variant-numeric: tabular-nums;
  }
  .overview-group-head .g-rule {
    flex: 1;
    height: 1px;
    background: var(--hairline);
  }

  /* Dense grid (> 120 samples): 14 cols unknowns / 6 cols standards at 1512x982.
     Keep 28px targets; use the width and remove row gaps to fit both groups. */
  .sample-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    gap: 0 4px;
  }
  .sample-grid.standards-grid {
    grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
    gap: 3px 5px;
  }

  .overview-item {
    height: auto;
    min-height: var(--control-compact);
    font-size: var(--font-label);
    min-width: 0;
    padding: 0 6px;
    border-radius: 5px;
    border: 1px solid transparent;
    background: color-mix(in srgb, var(--bg) 42%, var(--plot-bg));
    color: var(--text);
    display: grid;
    grid-template-columns: 6px minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 5px;
    text-align: left;
    cursor: pointer;
    transition: background 80ms ease, border-color 80ms ease;
  }
  .overview-item:hover {
    background: var(--row-hover);
    border-color: color-mix(in srgb, var(--accent) 32%, var(--hairline));
  }
  .overview-item:active:not(:disabled) {
    background-image: linear-gradient(var(--press), var(--press));
  }
  .overview-item:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  .overview-item:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .ov-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--kind-sample);
  }
  .ov-name {
    font-size: var(--font-label);
    font-weight: 560;
    color: var(--text);
    min-width: 0;
    overflow-wrap: anywhere;
    line-height: 1.15;
  }
  .ov-ref {
    font-weight: 450;
    color: var(--text-muted);
  }
  .ov-mat {
    font-size: 11px;
    color: var(--text-faint);
    white-space: nowrap;
    max-width: 48px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ov-spots {
    font-size: 11px;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
    min-width: 16px;
  }

  .overview-item.is-standard {
    height: auto;
    min-height: var(--control-compact);
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: minmax(var(--font-label), auto) 11px;
    gap: 0 5px;
    align-content: center;
    border-color: color-mix(in srgb, var(--hairline) 85%, transparent);
    background: var(--plot-bg);
  }
  .overview-item.is-standard:hover {
    background: var(--row-hover);
    border-color: var(--accent);
  }
  .overview-item.is-standard .ov-mat {
    max-width: 64px;
    grid-column: 2;
    grid-row: 2;
    line-height: 1;
  }
  .overview-item.is-standard .ov-name {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  .overview-item.is-standard .ov-spots {
    grid-column: 3;
    grid-row: 2;
    line-height: 1;
  }

  .ov-std-flag {
    grid-column: 1;
    grid-row: 2;
    font-size: 11px;
    font-weight: 650;
    line-height: 1;
    padding: 0 3px;
    border-radius: 4px;
    color: var(--kind-primary_standard);
    background: color-mix(in srgb, var(--kind-primary_standard) 12%, transparent);
    white-space: nowrap;
  }

  /* Give dense names the full row width, with material and count below.
     This keeps the readable type scale without squeezing names between metadata. */
  @container (max-width: 1879px) {
    .sample-overview[data-density='dense'] .overview-item:not(.is-standard) {
      grid-template-columns: 6px minmax(0, 1fr) auto;
      grid-template-rows: minmax(var(--font-label), auto) 11px;
      gap: 0 5px;
      align-content: center;
    }
    .sample-overview[data-density='dense'] .overview-item:not(.is-standard) .ov-dot {
      grid-row: 1 / 3;
    }
    .sample-overview[data-density='dense'] .overview-item:not(.is-standard) .ov-name {
      grid-column: 2 / 4;
      line-height: 1.15;
    }
    .sample-overview[data-density='dense'] .overview-item:not(.is-standard) .ov-mat {
      grid-column: 2;
      grid-row: 2;
      max-width: none;
      line-height: 1;
    }
    .sample-overview[data-density='dense'] .overview-item:not(.is-standard) .ov-spots {
      grid-column: 3;
      grid-row: 2;
      line-height: 1;
    }
  }

  /* Compact density (41–120 samples) */
  .sample-overview[data-density='compact'] .sample-grid {
    grid-template-columns: repeat(auto-fill, minmax(164px, 1fr));
    gap: 4px;
  }
  .sample-overview[data-density='compact'] .sample-grid.standards-grid {
    grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
    gap: 4px 6px;
  }
  .sample-overview[data-density='compact'] .overview-item {
    height: auto;
    min-height: var(--control-compact);
  }
  .sample-overview[data-density='compact'] .overview-item.is-standard {
    height: auto;
    min-height: 28px;
  }
  .sample-overview[data-density='compact'] .ov-mat {
    max-width: none;
  }

  /* Comfortable density (<= 40 samples) */
  .sample-overview[data-density='comfortable'] .sample-grid {
    grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
    gap: 6px;
  }
  .sample-overview[data-density='comfortable'] .sample-grid.standards-grid {
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 6px;
  }
  .sample-overview[data-density='comfortable'] .overview-item {
    height: auto;
    min-height: 34px;
    padding: 0 9px;
  }
  .sample-overview[data-density='comfortable'] .overview-item.is-standard {
    height: auto;
    min-height: 34px;
  }
  .sample-overview[data-density='comfortable'] .ov-name {
    font-size: var(--font-label);
  }
  .sample-overview[data-density='comfortable'] .ov-mat {
    max-width: none;
    font-size: 11.5px;
  }
  .sample-overview[data-density='comfortable'] .ov-spots {
    font-size: 11.5px;
  }

  .overview-empty {
    margin: 0;
    padding: 24px 12px;
    font-size: var(--font-label);
    color: var(--text-muted);
  }

  /* Container queries for large monitors (2560x1440) and narrow screens */
  @container (min-width: 1880px) {
    .sample-overview[data-density='dense'] .sample-grid {
      grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
      gap: 4px 6px;
    }
    .sample-overview[data-density='dense'] .sample-grid.standards-grid {
      grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
      gap: 4px 6px;
    }
    .sample-overview[data-density='dense'] .overview-item {
      height: auto;
      min-height: var(--control-compact);
    }
    .sample-overview[data-density='dense'] .overview-item.is-standard {
      height: auto;
      min-height: 28px;
    }
  }

  @container (max-width: 1100px) {
    .overview-hint {
      display: none;
    }
  }

  @container (max-width: 820px) {
    .overview-header {
      height: auto;
      padding: 6px 12px;
      flex-wrap: wrap;
      row-gap: 6px;
    }
    .overview-filter-wrap {
      margin-left: 0;
      flex: 1 1 180px;
    }
  }
</style>
