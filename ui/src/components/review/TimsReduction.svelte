<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { identity } from '../../lib/identity.svelte';
  import { reduction, type ReductionFraction } from '../../lib/tims-reduction-api';
  import type { FractionOut, ListPage } from '../../lib/tims-api';
  import { overviewRevisions, revisionState } from '../../lib/tims-reduction-display';
  import StatusChip from '../ui/StatusChip.svelte';
  import ReductionRevision from '../tims/ReductionRevision.svelte';
  import { outbox } from '../../lib/outbox.svelte';
  import ReductionDates from '../tims/ReductionDates.svelte';
  import ReductionDetail from '../tims/ReductionDetail.svelte';
  let { fractions, onopen }: { fractions: FractionOut[]; onopen?: (fraction: FractionOut) => void } = $props();
  let rows = $state.raw<ReductionFraction[]>([]), page = $state.raw<ListPage<ReductionFraction> | null>(null), detail = $state(''), error = $state(''), busy = $state(false);
  let generation = 0, selectorPage = $state(0);
  const ids = $derived([...new Set(fractions.map(fraction => fraction.id))]);
  const selector = $derived(ids.join(','));
  const source = $derived(JSON.stringify([identity.target?.server, identity.account?.id, identity.revision]));
  const selected = $derived(fractions.find(fraction => fraction.id === detail));
  const context = $derived(JSON.stringify([source, selector]));
  $effect(() => { void selector; void source; untrack(() => { selectorPage = 0; rows = []; page = null; detail = ''; void load(); }); });
  onDestroy(() => generation++);
  onMount(() => outbox.subscribe(entry => { if (ids.some(id => entry.objectKey === `reduction:${id}`)) void load(); }));
  async function load(more = false) {
    if (!ids.length) return;
    const gen = ++generation, owner = context; busy = true; error = '';
    try {
      let next: ListPage<ReductionFraction> | null | undefined;
      if (more && page?.nextCursor) next = await page.more();
      else { const index = more ? selectorPage + 1 : 0; next = await reduction.overview({ fraction_ids: ids.slice(index * 500, (index + 1) * 500) }); if (gen === generation && owner === context) selectorPage = index; }
      if (gen !== generation || owner !== context || !next) return;
      rows = more ? [...rows, ...next.items] : next.items; page = next;
    } catch (e) { if (gen === generation && owner === context) error = String(e); } finally { if (gen === generation && owner === context) busy = false; }
  }
</script>
{#if ids.length}<section class="stack tims-dates" aria-label="TIMS dates beside LA-ICP-MS" data-testid="review-tims-reduction"><h3>TIMS dates</h3>{#if busy}<p role="status">Loading TIMS dates…</p>{/if}{#if error}<p class="error" role="status">{error}</p><button class="btn small" onclick={() => void load()}>Retry TIMS dates</button>{/if}
{#each rows as row (row.fraction_id)}<article class="fraction-dates stack" data-testid="review-fraction-dates">
  {#each overviewRevisions(row.current_date, row.latest_date) as revision}<div class="stack date-revision"><header><strong>{row.name}</strong><StatusChip {...revisionState(revision)} /></header><ReductionDates date={revision} stale={revision.is_stale} chemistry={false} /><ReductionRevision {revision} status={false} /></div>{:else}<header><strong>{row.name}</strong><StatusChip text="None" /></header><ReductionDates date={null} chemistry={false} />{/each}
  <div class="ratio-states"><span>Ratios</span>{#each overviewRevisions(row.current_ratio, row.latest_ratio) as revision}<StatusChip {...revisionState(revision)} />{:else}<StatusChip text="None" />{/each}</div>
  <button class="fraction-link" onclick={() => { const fraction = fractions.find(item => item.id === row.fraction_id); if (onopen && fraction) onopen(fraction); else detail = row.fraction_id; }}>Review fraction {row.name}</button>
</article>{/each}
{#if page?.nextCursor || (selectorPage + 1) * 500 < ids.length}<button class="btn small" disabled={busy} onclick={() => void load(true)}>Load more TIMS fractions</button>{/if}
{#if selected}<ReductionDetail fraction={selected.id} lab={selected.lab_id} onclose={() => detail = ''} />{/if}</section>{/if}
<style>.tims-dates{min-width:0;overflow-wrap:anywhere;gap:5px}h3,p{margin:0}h3{font-size:11px;color:var(--text-muted);font-weight:500}.fraction-dates{gap:3px;padding:0 0 6px;border-bottom:1px solid var(--hairline)}.date-revision{gap:2px}.date-revision+.date-revision{margin-top:5px}header,.ratio-states{display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:11px}header :global(.status),.ratio-states :global(.status){font-size:10px;padding:1px 4px}.ratio-states{font-size:10px;color:var(--text-muted)}.fraction-link{border:0;padding:1px 0;background:transparent;text-align:left;color:var(--accent);font-size:11px;cursor:pointer;align-self:start}.fraction-link:hover{text-decoration:underline}.fraction-link:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.btn{white-space:normal;font-size:11px}</style>
