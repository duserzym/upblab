<script lang="ts">
  import { recordedMethods } from '../../lib/tims-methods';
  import type { BatchDetail } from '../../lib/tims-api';
  import { displayDate } from '../../lib/display-date';
  import StatusChip from '../ui/StatusChip.svelte';
  let { batch, fractionId }: { batch: BatchDetail; fractionId: string } = $props();
  const methods = $derived(recordedMethods(batch, fractionId));
  let root: HTMLElement;
  function jump(id: string) {
    const section = [...root.querySelectorAll<HTMLElement>('[data-method-id]')].find(node => node.dataset.methodId === id);
    section?.scrollIntoView({ block: 'start' });
    section?.focus({ preventScroll: true });
  }
</script>
<section class="methods" aria-label="Recorded methods" bind:this={root}>
  <h3>Recorded methods</h3>
  {#if methods.length > 3}<nav aria-label="Method steps" class="method-nav">{#each methods as method}<button type="button" onclick={() => jump(method.id)}>{method.name}</button>{/each}</nav>{/if}
  {#each methods as method (method.id)}
    <section class="method" data-method-id={method.id} tabindex="-1" aria-label={method.name}>
      <h4>{method.name}</h4>
      {#if method.name !== method.method}<p class="muted">{method.method}</p>{/if}
      {#if method.skipped}<StatusChip tone="warning" text="Skipped" />{/if}
      <dl>
        <dt>Performed</dt><dd>{displayDate(method.performedOn)}</dd>
        {#if method.scheduledOn && !method.performedOn}<dt>Scheduled</dt><dd>{displayDate(method.scheduledOn)}</dd>{/if}
        {#if method.operator}<dt>Operator</dt><dd>{method.operator}</dd>{/if}
        {#each method.fields as field (field.key)}
          <dt>{field.label}</dt><dd>{field.value}{#if field.difference}<span class="difference" data-recipe-difference>{field.difference}</span>{/if}</dd>
        {/each}
        {#if method.outcome}<dt>Outcome</dt><dd>{method.outcome.replace(/_/g, ' ')}</dd>{/if}
      </dl>
      {#if !method.hasRecord}<p class="muted">No capsule step record; showing saved batch values.</p>{/if}
      <p class="muted provenance">{method.comparison}</p>
      {#if method.notes}<p class="notes">{method.notes}</p>{/if}
    </section>
  {:else}<p class="muted">No recorded method steps for this batch.</p>{/each}
</section>
<style>
  .methods { min-width:0; margin-top:16px; font-size:var(--font-label); }
  h3 { margin:0 0 8px; font-size:var(--font-heading); }
  .method-nav { display:flex; flex-wrap:wrap; gap:5px; margin-bottom:10px; }
  .method-nav button { min-width:0; max-width:100%; min-height:var(--control-compact); text-align:left; overflow-wrap:anywhere; font:inherit; color:var(--text); background:var(--glass); border:1px solid var(--hairline); border-radius:var(--radius-sm); padding:3px 7px; }
  .method-nav button:focus-visible, .method:focus-visible { outline:2px solid var(--focus); outline-offset:2px; }
  .method { border-top:1px solid var(--hairline); padding:12px 0; scroll-margin-top:8px; }
  h4 { margin:0 0 6px; font-size:var(--font-heading); font-weight:650; color:var(--text); overflow-wrap:anywhere; }
  dl { display:grid; grid-template-columns:minmax(75px,.9fr) minmax(0,1.6fr); gap:6px 10px; margin:8px 0; }
  dt { color:var(--text-muted); overflow-wrap:anywhere; }
  dd { margin:0; min-width:0; color:var(--text); overflow-wrap:anywhere; }
  p { margin:5px 0; overflow-wrap:anywhere; }
  .difference { display:block; margin-top:4px; color:var(--warning); font-weight:600; }
  .provenance { font-size:var(--font-label); }
  .notes { white-space:pre-wrap; }
</style>
