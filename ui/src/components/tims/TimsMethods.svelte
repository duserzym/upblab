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
          <dt>{field.label}</dt><dd class:has-diff={!!field.difference}><span class="value">{field.value}</span>{#if field.difference}<span class="difference" data-recipe-difference>{field.difference}</span>{/if}</dd>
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
  .methods { min-width: 0; max-width: 680px; margin-top: 16px; font-size: var(--font-label); }
  h3 { margin: 0 0 8px; font-size: var(--font-label); font-weight: 600; color: var(--text-muted); }
  .method-nav { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
  .method-nav button { min-width: 0; max-width: 100%; min-height: var(--control-compact); text-align: left; overflow-wrap: anywhere; font: inherit; font-weight: 500; color: var(--text); background: var(--glass); border: 1px solid var(--hairline); border-radius: var(--radius-sm); padding: 3px 9px; cursor: pointer; }
  .method-nav button:hover { border-color: var(--accent); background: var(--row-hover); }
  .method-nav button:focus-visible, .method:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .method { border-top: 1px solid var(--hairline); padding: 14px 0; scroll-margin-top: 8px; }
  h4 { margin: 0 0 4px; font-size: var(--font-heading); font-weight: 650; color: var(--text); letter-spacing: -0.01em; overflow-wrap: anywhere; }
  .method > p.muted:first-of-type { margin-top: 0; margin-bottom: 8px; }
  dl { display: grid; grid-template-columns: minmax(92px, 140px) minmax(0, 1fr); gap: 6px 16px; margin: 10px 0; max-width: 640px; }
  dt { color: var(--text-muted); font-weight: 450; line-height: 1.45; overflow-wrap: anywhere; }
  dd { margin: 0; min-width: 0; color: var(--text); line-height: 1.45; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  dd.has-diff { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
  .value { min-width: 0; overflow-wrap: anywhere; }
  p { margin: 6px 0; line-height: 1.45; overflow-wrap: anywhere; }
  .difference {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: var(--font-label);
    font-weight: 550;
    line-height: 1.35;
    color: var(--warning);
    background: color-mix(in srgb, var(--warning) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--warning) 32%, transparent);
  }
  .provenance { font-size: var(--font-label); color: var(--text-faint); margin-top: 8px; }
  .notes { margin-top: 8px; padding: 6px 10px; border-left: 2px solid var(--hairline); color: var(--text); white-space: pre-wrap; }
</style>
