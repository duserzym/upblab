<script lang="ts">
  import { tick, untrack, onDestroy } from 'svelte';
  import { discoveryOwner, searchSamples, type SampleSearchHit } from '../../lib/sample-discovery-api';
  import { editable, matchParts, SampleSearchState, searchShortcut, type SampleDestination } from '../../lib/sample-search';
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
<div class="sample-search" class:expanded={view.open} bind:this={root}>
  <button class="btn search-icon" aria-label="Find sample" title="Find sample (⌘F / Ctrl+F or /)" onclick={() => void focus()}><span aria-hidden="true">⌕</span></button>
  <div class="search-field">
    <input data-testid="sample-search-input" type="search" role="combobox" aria-label="Find sample" placeholder="Find sample… (⌘F)"
      aria-autocomplete="list" aria-expanded={view.open} aria-controls={listId}
      aria-activedescendant={view.open && view.items[view.index] ? `${listId}-${view.index}` : undefined}
      maxlength="255" value={view.query} bind:this={input} onfocus={() => model.focus()}
      oninput={event => model.query(event.currentTarget.value)} onkeydown={inputKey} />
    {#if view.open}
      <div class="search-popover panel">
        {#if view.loading}<p role="status">Searching samples…</p>{/if}
        {#if view.opening}<p role="status">Opening sample…</p>{/if}
        {#if view.error}<p data-testid="sample-search-error" role="alert">{view.error}</p>{/if}
        {#if view.notice}<p data-testid="sample-search-error" role="status">{view.notice}</p>{/if}
        {#if !view.loading && !view.error && !view.items.length}<p data-testid="sample-search-empty">{view.query.trim() ? 'No samples found.' : 'Search sample names or aliases.'}</p>{/if}
        <div id={listId} role="listbox" aria-label="Sample search results" aria-busy={view.loading} data-testid="sample-search-results">
          {#each view.items as hit, index (hit.id)}
            <div id={`${listId}-${index}`} role="option" aria-selected={view.index === index} tabindex="-1"
              class="search-hit" data-testid="sample-search-hit" data-sample-id={hit.id}
              onkeydown={event => { if (event.key === 'Enter') void model.choose(hit); }} onclick={() => void model.choose(hit)}>
              <button class="hit-name" tabindex="-1" disabled={view.opening} onclick={event => { event.stopPropagation(); void model.choose(hit); }}>
                {#each matchParts(hit.name, view.query) as part}{#if part.match}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}
                {#if isStandard(hit)}<small>Standard</small>{/if}
              </button>
              <small>{hit.material}{#if hit.minerals.length} · {hit.minerals.join(', ')}{/if}</small>
              {#each hit.sessions.slice(0, 3) as session (session.id)}
                <button class="session-preview" disabled={view.opening} onclick={event => { event.stopPropagation(); void model.choose(hit, session); }}>
                  {session.date?.slice(0, 10) ?? 'Undated'} · {session.name} · {session.spot_count} spots
                </button>
              {/each}
              {#if hit.session_count > 3}<small>+{hit.session_count - 3} more sessions</small>{/if}
              {#if hit.mounts.length}<small>Mounts: {hit.mounts.map(m => m.label).join(', ')}{hit.mounts_remaining ? ` (+${hit.mounts_remaining} more)` : ''}</small>{/if}
            </div>
          {/each}
        </div>
        {#if view.next}<button class="btn" disabled={view.loading} onclick={() => void model.loadMore()}>Load more samples</button>{/if}
      </div>
    {/if}
  </div>
</div>
<style>
  .sample-search {position:relative;width:220px;min-width:0;flex:none;}
  .search-field input {width:100%;min-width:0;font-size:var(--font-label);}
  .search-icon {display:none;}
  .search-popover {position:absolute;top:100%;right:0;z-index:50;width:min(460px,calc(100vw - 32px));max-height:60vh;overflow:auto;overscroll-behavior:contain;background:var(--bg);padding:8px;}
  .search-popover p {font-size:var(--font-label);margin:6px;overflow-wrap:anywhere;}
  .search-hit {padding:6px;display:flex;flex-direction:column;gap:3px;border-bottom:1px solid var(--hairline);cursor:pointer;overflow-wrap:anywhere;}
  .search-hit[aria-selected='true'] {background:var(--accent-soft);}
  .hit-name,.session-preview {border:0;background:transparent;text-align:left;color:inherit;cursor:pointer;padding:0;font:inherit;}
  .hit-name {font-weight:600;}.hit-name small {margin-left:8px;}
  .session-preview,small {font-size:var(--font-label);}.session-preview:hover {text-decoration:underline;}
  mark {background:var(--accent-soft);color:var(--text);}
  @media (max-width:1300px) {
    .sample-search {width:var(--control-height);}
    .search-icon {display:flex;justify-content:center;width:var(--control-height);padding:0;}
    .search-field {display:none;position:absolute;right:0;top:100%;width:260px;z-index:50;}
    .expanded .search-field {display:block;}
  }
</style>
