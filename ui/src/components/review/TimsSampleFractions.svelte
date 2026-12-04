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
<style>.sample-fractions{min-width:0;overflow:auto;font-size:var(--font-label)}article{padding:8px 6px;border-bottom:1px solid var(--hairline);overflow-wrap:anywhere}.selected{background:var(--accent-soft)}.row{flex-wrap:wrap;gap:6px}.fraction-link{font:inherit;color:var(--accent);border:0;background:transparent;padding:2px 0;cursor:pointer;text-align:left}.fraction-link:focus-visible{outline:2px solid var(--focus)}p{margin:4px 0}p span{color:var(--text-muted)}strong{font-weight:500}</style>
