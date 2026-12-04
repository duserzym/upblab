<script lang="ts">
  import { getContext, type Snippet } from 'svelte';
  import { viewerRead, viewerSave } from '../../lib/viewer-settings.svelte';
  import { GRAIN_COLOUR, grainLegend, grainStyle, readColour, writeColour, type GrainColourContext } from '../../lib/grain-colour';
  import type { ReviewSpot } from '../../lib/review-data';
  let { rows, fallback = 'Sample', note = '', extra, grainOnly = false, selectOnly = false, legendOnly = false }: {selectOnly?:boolean;legendOnly?:boolean;grainOnly?:boolean; rows: ReviewSpot[]; fallback?: string; note?: string; extra?: Snippet } = $props();
  const context = getContext<GrainColourContext | undefined>(GRAIN_COLOUR);
  const mode = $derived(grainOnly?'grain':readColour(viewerRead('plot-colour')));
  const entries = $derived(grainLegend(rows));
</script>
<div class="colour-control" class:select-only={selectOnly} class:empty={legendOnly&&mode!=='grain'}>
  {@render extra?.()}
  {#if !legendOnly}<label>Colour <select aria-label="Colour" disabled={grainOnly} title={grainOnly?'Grains with TIMS dates uses grain colours':undefined} value={mode} onchange={e=>void viewerSave('plot-colour',writeColour(e.currentTarget.value==='grain'?'grain':'default'))}><option value="default">{fallback}</option><option value="grain">Grain</option></select></label>{/if}
  {#if mode==='grain'&&!selectOnly}<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll the bounded grain legend.) -->
  <div class="grain-legend" aria-label="Grain legend" role="region" tabindex="0">
    {#each entries as entry (entry.id)}{@const style=entry.id && context?.styles?.().get(entry.id) || grainStyle(entry.id)}<span class="grain-entry" data-grain-id={entry.id??''} title={`${entry.label}; ${entry.count} analyses`}><svg width="22" height="14" aria-hidden="true"><path d="M1 7H21" stroke={style.ink} stroke-width={style.strokeWidth} stroke-dasharray={style.dash?.join(' ')} />{#if style.marker==='square'}<rect x="8" y="4" width="6" height="6" fill={style.ink} />{:else if style.marker==='diamond'}<polygon points="11,2 15,7 11,12 7,7" fill={style.ink} />{:else if style.marker==='triangle'}<polygon points="11,2 15,11 7,11" fill={style.ink} />{:else}<circle cx="11" cy="7" r="3" fill={style.ink} />{/if}</svg><span>{entry.label}</span><small>{entry.count}</small></span>{/each}
    <span class="muted">{grainOnly?'Dashed outlines and lighter fills: outside dataset filters.':'Grey: no available single grain link, or explicitly rejected analysis.'}{note?` ${note}`:''}</span>
  </div>{/if}
</div>
<style>
.select-only{padding:0!important}.empty{display:none!important}.colour-control{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;min-width:0;flex:none;padding:3px 0;font-size:var(--font-label)}:global(.colour-control>label),label{display:flex;align-items:center;gap:5px;flex:0 1 auto;max-width:100%;flex-wrap:wrap}:global(.colour-control>label>select),select{font:inherit;max-width:220px;min-width:0}.grain-legend{display:flex;flex-wrap:wrap;gap:3px 12px;max-height:48px;min-width:0;overflow:auto;flex:1 1 180px;padding:3px}.grain-entry{display:inline-flex;align-items:center;gap:4px;max-width:100%;overflow-wrap:anywhere}.grain-entry svg,.grain-entry small{flex:none}.grain-entry small{color:var(--text-muted)}.grain-legend:focus-visible{outline:2px solid var(--focus);outline-offset:1px}
</style>
