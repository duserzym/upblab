<script lang="ts">
  import type { FractionOut, BatchOut } from '../../lib/tims-api';
  import type { ReductionFraction } from '../../lib/tims-reduction-api';
  import { sampleFractionRows } from '../../lib/tims-sample';
  import StatusChip from '../ui/StatusChip.svelte';
  let {fractions, results, batches, selected, onselect}: {fractions:FractionOut[];results:ReductionFraction[];batches:BatchOut[];selected:string|null;onselect:(id:string)=>void}=$props();
  const rows=$derived(sampleFractionRows(fractions,results,batches));
</script>
<div class="sample-fractions" role="list" aria-label="Sample TIMS fractions">
{#each rows as row (row.fraction.id)}<article role="listitem" class:selected={row.fraction.id===selected}>
  <div class="row"><button class="fraction-link" aria-pressed={row.fraction.id===selected} onclick={()=>onselect(row.fraction.id)}>{row.fraction.name}</button><strong>{row.date}</strong><StatusChip text={row.fraction.status.replaceAll('_',' ')} /></div>
  <p><span>Capsule</span> {row.fraction.capsule_label??'Not recorded'}; <span>Set</span> {row.fraction.capsule_set_name??'Not recorded'}; <span>Batch</span> {row.batch}</p>
  <p><span>Batch methods</span> {row.methods}</p>
</article>{:else}<p class="muted">No TIMS fractions in the loaded sample page.</p>{/each}
</div>
<style>
  .sample-fractions { display: flex; flex-direction: column; min-width: 0; overflow: auto; font-size: var(--font-label); }
  article { display: flex; flex-direction: column; gap: 4px; padding: 9px 10px; border-bottom: 1px solid var(--hairline); border-left: 3px solid transparent; overflow-wrap: anywhere; }
  article:hover { background: var(--row-hover); }
  .selected { background: var(--accent-soft); border-left-color: var(--accent); }
  .row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; }
  .row :global(.status) { margin-left: auto; font-size: var(--font-label); padding: 1px 7px; }
  .fraction-link { font: inherit; font-weight: 650; color: var(--accent); border: 0; background: transparent; padding: 2px 0; min-height: var(--control-compact); cursor: pointer; text-align: left; }
  .fraction-link:hover { text-decoration: underline; }
  .fraction-link:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  strong { font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
  p { margin: 0; color: var(--text); line-height: 1.45; }
  p + p { color: var(--text-muted); }
  p span { color: var(--text-muted); font-weight: 500; }
</style>
