<script lang="ts">
  import type { Revision } from '../../lib/tims-reduction-api';
  import { datePairs, formatTimsPair, formatTimsMetric, formatTimsRatio, stored, unavailable, timsPairTitle } from '../../lib/tims-reduction-display';
  import StatusChip from '../ui/StatusChip.svelte';
  let { date, stale = false, chemistry = true, ratios = false }: { date: Revision | null; stale?: boolean; chemistry?: boolean; ratios?: boolean } = $props();
</script>
<div class="dates" aria-label="Stored TIMS dates">
  {#if stale || date?.is_stale}<StatusChip text="Stale" tone="warning" />{/if}
  <table><caption>Dates (Ma; ± 2σ)</caption><tbody>{#each datePairs as pair}<tr><th scope="row">{pair.label}</th><td class="num" title={date ? timsPairTitle(date[pair.value], date[pair.error]) : undefined}>{date ? formatTimsPair(date[pair.value], date[pair.error]) : unavailable}</td></tr>{/each}</tbody></table>
  {#if chemistry && date}<dl class="chemistry small">{#each [{key:'th_u',label:'Th/U'},{key:'pb_star_pbc',label:'Pb*/Pbc'},{key:'pbc_pg',label:'Pbc (pg)'}] as metric}<dt>{metric.label}</dt><dd class="num" title={stored(date[metric.key] as number | string | null)}>{formatTimsMetric(date[metric.key] as number | string | null, metric.key as 'th_u' | 'pb_star_pbc' | 'pbc_pg')}</dd>{/each}</dl>{/if}
  {#if ratios && date}<table><caption>Ratios (± 2σ %)</caption><tbody>{#each [{label:'206Pb/238U',value:'ratio68',error:'ratio68_2s_pct'},{label:'207Pb/235U',value:'ratio75',error:'ratio75_2s_pct'},{label:'207Pb/206Pb',value:'ratio76',error:'ratio76_2s_pct'}] as pair}<tr><th scope="row">{pair.label}</th><td class="num" title={timsPairTitle(date[pair.value] as number | string | null, date[pair.error] as number | string | null, true)}>{formatTimsRatio(date[pair.value] as number | string | null, date[pair.error] as number | string | null)}</td></tr>{/each}</tbody></table>{/if}
</div>
<style>.dates{min-width:0;font-size:var(--font-label)}.dates :global(.status){font-size:var(--font-label);padding:1px 4px}table{width:100%;border-collapse:collapse;table-layout:fixed}caption{text-align:left;font-size:var(--font-label);color:var(--text-muted);margin:2px 0}th{width:40%;font-weight:400;color:var(--text-muted);text-align:left}th,td{padding:2px 0;border-bottom:1px solid var(--hairline);overflow-wrap:anywhere}td{text-align:right}.num{font-variant-numeric:tabular-nums}.chemistry{display:grid;grid-template-columns:1fr auto;gap:2px 8px;margin:4px 0 0;font-size:var(--font-label)}dd{margin:0;text-align:right}</style>
