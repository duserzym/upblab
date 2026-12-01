<script lang="ts">
  let { values }: { values: Record<string, string | number | null | undefined> } = $props();
</script>

<span class="facts">
  {#each Object.entries(values) as [label, value]}
    {#if value !== null && value !== undefined && value !== ''}
      <span class="fact"><span class="label">{label}:</span> <span>{value}</span></span>{' '}
    {/if}
  {/each}
</span>

<style>
  .facts { display: inline-flex; flex-wrap: wrap; gap: 2px 12px; min-width: 0; max-width: 100%; white-space: normal; text-align: left; font-size: var(--font-label); line-height: 1.35; }
  .fact { min-width: 0; overflow-wrap: anywhere; }
  .label { color: var(--text-muted); }
</style>
