<script lang="ts">
  import type { Revision } from '../../lib/tims-reduction-api';
  import { personName, revisionState } from '../../lib/tims-reduction-display';
  import { formatRunTime } from '../../lib/review-header';
  import StatusChip from '../ui/StatusChip.svelte';
  let { revision, none = 'None', status = true }: { revision: Revision | null; none?: string; status?: boolean } = $props();
</script>
<div class="revision">
  {#if revision}{#if status}<StatusChip {...revisionState(revision)} />{/if}<time datetime={revision.created_at} title={revision.created_at}>{formatRunTime(revision.created_at)}</time><span class="person" title={personName(revision.created_by_name)}>{personName(revision.created_by_name)}</span>
  {:else}<StatusChip text={none} />{/if}
</div>
<style>
  .revision { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; min-width: 0; padding: 2px 0 4px; line-height: 1.45; }
  .revision :global(.status) { font-size: var(--font-label); font-weight: 550; padding: 1px 7px; flex: none; }
  time { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; font-size: var(--font-label); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .person { display: block; flex-basis: 100%; font-size: var(--font-label); white-space: normal; overflow-wrap: anywhere; color: var(--text-muted); }
</style>
