<script lang="ts">
  import { tick, untrack, onDestroy } from 'svelte';
  import { discoveryOwner, searchSamples, type SampleSearchHit } from '../../lib/sample-discovery-api';
  import { editable, matchParts, sampleIsStandard, SampleSearchState, searchShortcut, type SampleDestination } from '../../lib/sample-search';
  let { active, onopen, isStandard = () => false }: {
    active: boolean;
    onopen: (hit: SampleSearchHit, destination: SampleDestination) => Promise<void>;
    isStandard?: (hit: SampleSearchHit) => boolean;
  } = $props();
  const model = new SampleSearchState(searchSamples, (hit, destination) => onopen(hit, destination), value => view = value);
  let view = $state.raw(model.value);
  let input = $state<HTMLInputElement>();
  let root = $state<HTMLDivElement>();
  const componentId = $props.id();
  const listId = `${componentId}-sample-results`;
  $effect(() => { void discoveryOwner(); untrack(() => model.close()); });
  $effect(() => { if (!active) untrack(() => model.close()); });
  $effect(() => {
    if (view.open) root?.querySelector(`#${CSS.escape(`${listId}-${view.index}`)}`)?.scrollIntoView({ block: 'nearest' });
  });
  onDestroy(() => model.dispose());
  async function focus() { model.focus(); await tick(); input?.focus(); }
  function keyboard(event: KeyboardEvent) {
    if (!active || event.isComposing) return;
    if (searchShortcut(event, editable(event.target))) { event.preventDefault(); void focus(); }
    else if (event.key === 'Escape' && view.open) { event.preventDefault(); model.close(); input?.blur(); }
  }
  function inputKey(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (model.key(event.key)) { event.preventDefault(); event.stopPropagation(); if (event.key === 'Escape') input?.blur(); }
  }
  function outside(event: PointerEvent) { if (view.open && !root?.contains(event.target as Node)) model.close(); }
</script>
<svelte:window onkeydown={keyboard} onpointerdown={outside} />
<div class="sample-search" class:expanded={view.open} class:is-loading={view.loading} bind:this={root}>
  <button class="search-icon" aria-label="Find sample" title="Find sample (⌘F / Ctrl+F or /)" onclick={() => void focus()}>
    <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
  </button>
  <div class="search-field">
    <div class="search-box-wrap">
      <div class="search-box">
        <svg class="ico search-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
        <input data-testid="sample-search-input" type="search" role="combobox" aria-label="Find sample" placeholder="Find sample… (⌘F)"
          aria-autocomplete="list" aria-expanded={view.open} aria-controls={listId}
          aria-activedescendant={view.open && view.items[view.index] ? `${listId}-${view.index}` : undefined}
          maxlength="255" value={view.query} bind:this={input} onfocus={() => model.focus()}
          oninput={event => model.query(event.currentTarget.value)} onkeydown={inputKey} />
        {#if view.loading}<span class="spinner input-spinner" aria-hidden="true"></span>{/if}
      </div>
    </div>
    {#if view.open}
      <div class="search-popover">
        {#if view.items.length}
          <div class="results-meta">
            <span class="results-count">{view.items.length} {view.items.length === 1 ? 'sample' : 'samples'}</span>
            <span class="results-kbd" aria-hidden="true">↑↓ move · ↵ open · Esc close</span>
          </div>
        {/if}
        {#if view.loading}
          <p class="search-state-loading" role="status"><span class="spinner" aria-hidden="true"></span><span>Searching samples…</span></p>
        {/if}
        {#if view.opening}
          <p class="search-state-loading" role="status"><span class="spinner" aria-hidden="true"></span><span>Opening sample…</span></p>
        {/if}
        {#if view.error}
          <p class="search-state-error" data-testid="sample-search-error" role="alert">
            <svg class="ico err-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
            <span class="err-copy">{view.error}</span>
          </p>
        {/if}
        {#if view.notice}
          <p class="search-state-error" data-testid="sample-search-error" role="status">
            <svg class="ico err-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>
            <span class="err-copy">{view.notice}</span>
          </p>
        {/if}
        {#if !view.loading && !view.error && !view.items.length}
          <div class="search-state-empty">
            <p class="empty-title" data-testid="sample-search-empty">{view.query.trim() ? 'No samples found.' : 'Search sample names or aliases.'}</p>
            {#if view.query.trim()}<p class="empty-hint">Try part of a sample name, mineral, or mount label.</p>{/if}
          </div>
        {/if}
        <div class="results-list" id={listId} role="listbox" aria-label="Sample search results" aria-busy={view.loading} data-testid="sample-search-results">
          {#each view.items as hit, index (hit.id)}
            <div id={`${listId}-${index}`} role="option" aria-selected={view.index === index} tabindex="-1"
              class="search-hit" data-testid="sample-search-hit" data-sample-id={hit.id}
              onkeydown={event => { if (event.key === 'Enter') void model.choose(hit); }} onclick={() => void model.choose(hit)}>
              <div class="hit-top">
                <button class="hit-name" tabindex="-1" disabled={view.opening} onclick={event => { event.stopPropagation(); void model.choose(hit); }}>
                  <span class="hit-name-text">{#each matchParts(hit.name, view.query) as part}{#if part.match}<mark class="search-match">{part.text}</mark>{:else}{part.text}{/if}{/each}</span>
                  {#if sampleIsStandard(hit, isStandard)}<small class="std-badge">Standard{#if hit.reference_materials?.length}{' · '}{hit.reference_materials.join(', ')}{/if}</small>{/if}
                </button>
                {#if hit.material || hit.minerals.length}
                  <span class="hit-taxonomy">
                    {#if hit.material}<span class="hit-material">{hit.material}</span>{/if}
                    {#if hit.minerals.length}<span>·</span>{/if}
                    {#each hit.minerals as mineral, mineralIndex}<span class="mineral-tag">{mineral}</span>{#if mineralIndex < hit.minerals.length - 1}{', '}{/if}{/each}
                  </span>
                {/if}
              </div>
              {#if hit.sessions.length}
                <div class="hit-sessions">
                  {#each hit.sessions.slice(0, 3) as session (session.id)}
                    <button class="session-preview" disabled={view.opening} onclick={event => { event.stopPropagation(); void model.choose(hit, session); }}>
                      <span class="s-date">{session.date?.slice(0, 10) ?? 'Undated'} ·</span>
                      <span class="s-name">{session.name} ·</span>
                      <span class="s-spots">{session.spot_count} spots</span>
                    </button>
                  {/each}
                </div>
              {/if}
              {#if hit.session_count > 3 || hit.mounts.length}
                <div class="hit-foot">
                  {#if hit.session_count > 3}<small class="more-sessions">+{hit.session_count - 3} more sessions</small>{/if}
                  {#if !hit.sessions.length && hit.mounts.length}<small class="mount-only-note">No sessions yet · opens mount view</small>{/if}
                  {#each hit.mounts as mount (mount.id)}
                    <span class="mount-pill"><span class="m-dot" aria-hidden="true"></span>{mount.label}</span>
                  {/each}
                  {#if hit.mounts_remaining}<small class="more-sessions">+{hit.mounts_remaining} more</small>{/if}
                </div>
              {/if}
            </div>
          {/each}
        </div>
        {#if view.next}
          <div class="results-more">
            <button class="btn load-more" disabled={view.loading} onclick={() => void model.loadMore()}>Load more samples</button>
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>
<style>
  .sample-search {
    position: relative;
    flex: 0 1 248px;
    width: 248px;
    min-width: 210px;
    max-width: 280px;
  }

  .ico {
    width: 15px;
    height: 15px;
    stroke: currentColor;
    fill: none;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    flex: none;
  }

  .search-icon {
    display: none;
    width: var(--control-height);
    height: var(--control-height);
    min-height: var(--control-height);
    padding: 0;
    border-radius: var(--radius-sm);
    border: 1px solid var(--hairline);
    background: var(--glass-strong);
    color: var(--text-muted);
    place-items: center;
    font-size: var(--font-label);
    cursor: pointer;
    transition: border-color var(--motion), background var(--motion), color var(--motion);
  }
  .search-icon:hover {
    border-color: var(--accent);
    color: var(--text);
  }
  .expanded .search-icon {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .search-field {
    position: relative;
    min-width: 0;
  }

  .search-box {
    position: relative;
    display: flex;
    align-items: center;
    height: var(--control-height);
    border-radius: var(--radius-sm);
    border: 0;
    background: var(--glass-strong);
    transition: border-color var(--motion), box-shadow var(--motion), background var(--motion);
  }
  .search-box:hover input {
    border-color: color-mix(in srgb, var(--text) 20%, transparent);
  }
  .search-box:focus-within,
  .expanded .search-box {
    background: var(--plot-bg);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }
  .search-box:focus-within input,
  .expanded .search-box input {
    border-color: var(--accent);
  }

  .search-ico {
    position: absolute;
    left: 9px;
    width: 14px;
    height: 14px;
    color: var(--text-faint);
    pointer-events: none;
  }
  .search-box:focus-within .search-ico,
  .expanded .search-ico {
    color: var(--accent);
  }

  .search-box input {
    width: 100%;
    height: 100%;
    min-height: var(--control-height);
    min-width: 0;
    border: 1px solid var(--hairline);
    border-radius: inherit;
    background: transparent;
    padding: 0 8px 0 29px;
    font-size: var(--font-label);
    color: var(--text);
    outline: none;
    transition: border-color var(--motion);
  }
  .search-box input:focus-visible {
    outline: none;
  }
  .search-box input::placeholder {
    color: var(--text-faint);
  }
  .is-loading .search-box input {
    padding-right: 28px;
  }
  .is-loading .search-box input::-webkit-search-cancel-button {
    display: none;
  }

  .input-spinner {
    position: absolute;
    right: 8px;
    width: 14px;
    height: 14px;
    pointer-events: none;
  }

  .search-popover {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 50;
    width: 492px;
    max-width: calc(100vw - 24px);
    max-height: min(60vh, 570px);
    display: flex;
    flex-direction: column;
    background: var(--plot-bg);
    border: 1px solid color-mix(in srgb, var(--text) 20%, transparent);
    border-radius: 12px;
    box-shadow: var(--glass-shadow);
    overflow: hidden;
  }

  .results-meta {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--hairline);
    background: color-mix(in srgb, var(--bg) 52%, var(--plot-bg));
    font-size: 11.5px;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .results-kbd {
    font-size: 11px;
    color: var(--text-faint);
    white-space: nowrap;
  }

  .results-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .search-hit {
    padding: 8px 12px;
    border-bottom: 1px solid var(--hairline);
    cursor: pointer;
    overflow-wrap: anywhere;
    transition: background 90ms ease;
  }
  .search-hit:last-child {
    border-bottom: 0;
  }
  .search-hit:hover {
    background: var(--row-hover);
  }
  .search-hit[aria-selected='true'] {
    background: var(--accent-soft);
    box-shadow: inset 3px 0 0 var(--accent);
  }

  .hit-top {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex-wrap: wrap;
  }

  .hit-name {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-height: var(--control-compact);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    text-align: left;
    font-family: var(--font-sans);
    font-size: 13.5px;
    font-weight: 620;
    letter-spacing: -0.01em;
    line-height: 1.3;
    cursor: pointer;
  }

  mark.search-match {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--text);
    font-weight: 700;
    border-radius: 3px;
    padding: 0 2px;
  }
  .search-hit[aria-selected='true'] mark.search-match {
    background: color-mix(in srgb, var(--accent) 30%, transparent);
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-underline-offset: 2px;
  }

  .std-badge {
    display: inline-flex;
    align-items: center;
    padding: 0 6px;
    min-height: 18px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    color: var(--kind-primary_standard);
    background: color-mix(in srgb, var(--kind-primary_standard) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--kind-primary_standard) 30%, transparent);
    white-space: normal;
  }

  .hit-taxonomy {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    font-size: 12px;
    color: var(--text-muted);
  }
  .hit-material {
    font-size: 12px;
    color: var(--text-muted);
  }
  .mineral-tag {
    display: inline-flex;
    align-items: center;
    padding: 0 5px;
    height: 18px;
    border-radius: 4px;
    font-size: 11px;
    line-height: 1;
    color: var(--text-muted);
    background: color-mix(in srgb, var(--text) 6%, transparent);
    border: 1px solid var(--hairline);
    white-space: nowrap;
  }

  .hit-sessions {
    margin-top: 4px;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .session-preview {
    display: grid;
    grid-template-columns: 78px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    width: calc(100% + 12px);
    min-height: var(--control-compact);
    border: 0;
    background: transparent;
    padding: 2px 6px;
    margin: 0 -6px;
    border-radius: 5px;
    text-align: left;
    color: inherit;
    font-size: var(--font-label);
    cursor: pointer;
    transition: background 90ms ease;
  }
  .session-preview:hover {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .session-preview .s-date {
    color: var(--text-faint);
    font-variant-numeric: tabular-nums;
    font-size: 11.5px;
    white-space: nowrap;
  }
  .session-preview .s-name {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: var(--font-label);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .session-preview:hover .s-name {
    color: var(--accent);
  }
  .session-preview .s-spots {
    color: var(--text-faint);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .hit-foot {
    margin-top: 4px;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .more-sessions {
    font-size: 11.5px;
    color: var(--text-faint);
    font-weight: 500;
  }
  .mount-only-note {
    font-size: 11.5px;
    color: var(--text-faint);
  }
  .mount-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0 6px;
    height: 18px;
    border-radius: 4px;
    font-size: 11px;
    line-height: 1;
    color: var(--text-muted);
    background: color-mix(in srgb, var(--method-images-soft) 55%, var(--plot-bg));
    border: 1px solid color-mix(in srgb, var(--method-images) 24%, var(--hairline));
    white-space: nowrap;
  }
  .mount-pill .m-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--method-images);
    flex: none;
  }

  .search-state-loading {
    flex: none;
    margin: 0;
    padding: 12px 14px;
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 12.5px;
    color: var(--text-muted);
  }
  .search-state-loading + .results-list:not(:empty) {
    border-top: 1px solid var(--hairline);
  }
  .search-state-loading .spinner {
    width: 14px;
    height: 14px;
  }

  .search-state-error {
    flex: none;
    margin: 10px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 42%, transparent);
    background: color-mix(in srgb, var(--danger) 8%, transparent);
    color: var(--danger);
    display: flex;
    align-items: flex-start;
    gap: 9px;
    font-size: 12.5px;
    font-weight: 550;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .err-ico {
    width: 16px;
    height: 16px;
    margin-top: 1px;
    flex: none;
  }
  .err-copy {
    flex: 1;
    min-width: 0;
  }

  .search-state-empty {
    flex: none;
    padding: 18px 14px;
  }
  .empty-title {
    margin: 0;
    font-size: var(--font-label);
    font-weight: 600;
    color: var(--text);
  }
  .empty-hint {
    margin: 3px 0 0;
    font-size: 12px;
    color: var(--text-muted);
  }

  .results-more {
    flex: none;
    padding: 6px 12px;
    border-top: 1px solid var(--hairline);
    background: color-mix(in srgb, var(--bg) 42%, var(--plot-bg));
  }
  .load-more {
    width: 100%;
    height: var(--control-height);
    min-height: var(--control-height);
    justify-content: center;
    border-radius: var(--radius-sm);
    font-size: var(--font-label);
    font-weight: 550;
  }

  @media (max-width: 1300px) {
    .sample-search {
      flex: none;
      width: var(--control-height);
      min-width: var(--control-height);
      max-width: var(--control-height);
    }
    .search-icon {
      display: inline-grid;
    }
    .search-field {
      display: none;
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      width: 440px;
      max-width: calc(100vw - 24px);
      z-index: 50;
      background: var(--plot-bg);
      border: 1px solid color-mix(in srgb, var(--text) 20%, transparent);
      border-radius: 12px;
      box-shadow: var(--glass-shadow);
      overflow: hidden;
    }
    .expanded .search-field {
      display: flex;
      flex-direction: column;
    }
    .search-box-wrap {
      flex: none;
      padding: 8px 10px;
      border-bottom: 1px solid var(--hairline);
    }
    .search-popover {
      position: static;
      width: 100%;
      max-width: none;
      max-height: min(56vh, 480px);
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }
  }
</style>
