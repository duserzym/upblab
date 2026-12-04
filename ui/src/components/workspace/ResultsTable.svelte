<script lang="ts">
  import { usageRead, usageSave } from '../../lib/usage-settings.svelte';
  import Facts from '../ui/Facts.svelte';
  import { formatTimsPair, formatTimsRatio, formatTimsMetric, timsPairTitle } from '../../lib/tims-reduction-display';
  import type { Revision } from '../../lib/tims-reduction-api';
  import type { Snippet } from 'svelte';
  import { untrack } from 'svelte';
  import type { ReviewSpot } from '../../lib/review-data';
  let { rows, selected, onselect, capsules = {}, timsRevisions = {}, viewer = 'review-tims', filterNotes = new Map<string,string>(), toolbar }: {toolbar?:Snippet;filterNotes?:ReadonlyMap<string,string>;rows:ReviewSpot[];selected:string|null;onselect:(r:ReviewSpot)=>void;capsules?:Record<string,string>;timsRevisions?:Record<string,Revision>;viewer?:string}=$props();
  let table=$state<HTMLTableElement>();
  const ratios=$derived(usageRead(viewer).ratios);
  const axes=$derived(ratios?['206Pb/238U','207Pb/235U','207Pb/206Pb']:['206Pb/238U date','207Pb/235U date','207Pb/206Pb date']);
  // Compile's keys identify stored TIMS datasets; selected uncertainty-level cells
  // stay authoritative there. Review supplies exact original revision cells.
  function timsCells(row:ReviewSpot):Partial<Revision>|null {
    if(timsRevisions[row.key])return timsRevisions[row.key];
    if(!row.key.startsWith('tims_date_revision:'))return null;
    return Object.fromEntries([['68','206Pb/238U'],['75','207Pb/235U'],['76','207Pb/206Pb']].flatMap(([suffix,isotope])=>[
      ['date'+suffix+'_ma',row.values[isotope+' date']],['date'+suffix+'_2s_ma',row.values[isotope+' date ±']],
      ['ratio'+suffix,row.values[isotope]],['ratio'+suffix+'_2s_pct',row.values[isotope+' % err']],
    ]).concat([['pbc_pg',row.values['Pbc (pg)']]])) as Partial<Revision>;
  }
  const fmt=(v:unknown)=>typeof v==='number'?Number(v.toPrecision(8)).toString():'—';
  $effect(()=>{const key=selected;void rows;untrack(()=>{const row=table?.querySelector<HTMLTableRowElement>(`tr[data-key="${CSS.escape(key??'')}"]`),scroller=table?.parentElement;if(!row||!scroller)return;const r=row.getBoundingClientRect(),s=scroller.getBoundingClientRect();if(r.top<s.top+30)scroller.scrollTop-=s.top+30-r.top;else if(r.bottom>s.bottom)scroller.scrollTop+=r.bottom-s.bottom;});});
  function keydown(e:KeyboardEvent){
    if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key)||!rows.length)return;
    e.preventDefault();const i=rows.findIndex(r=>r.key===selected),next=e.key==='Home'?0:e.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,i+(e.key==='ArrowDown'?1:-1)));onselect(rows[next]);
  }
</script>
<div class="row table-tools">{@render toolbar?.()}<button class="btn" aria-pressed={!ratios} onclick={()=>void usageSave(viewer,{ratios:false})}>Dates</button><button class="btn" aria-pressed={ratios} onclick={()=>void usageSave(viewer,{ratios:true})}>Ratios</button><span class="muted"><Facts values={{Uncertainty: ratios?rows.some(row=>!!timsCells(row))?'TIMS relative 2σ %, LA absolute 2σ':'Ratios ± absolute 2σ':'Ma ± 2σ', Loaded: rows.length}} /></span><button class="btn" disabled={!rows.length} onclick={()=>onselect(rows[(rows.findIndex(r=>r.key===selected)+1)%rows.length])}>Next fraction</button></div>
<div class="table-scroll">
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Arrow keys navigate the linked result selection) -->
<table bind:this={table} tabindex="0" onkeydown={keydown} aria-label="Individual results"><thead><tr><th>Fraction / spot (capsule)</th><th>Sample</th>{#each axes as axis}<th>{axis.replace(' date','')} {ratios?'ratio':'(Ma)'}</th>{/each}<th>rho</th><th>Pbc (pg)</th><th>% disc</th></tr></thead><tbody>
{#each rows as row (row.key)}{@const d=timsCells(row)}<tr data-filtered={filterNotes.has(row.key)?'true':undefined} title={filterNotes.get(row.key)} data-key={row.key} aria-selected={row.key===selected} onclick={()=>onselect(row)}><td><button onclick={()=>onselect(row)}>{row.label} {capsules[row.key]??''}</button>{#if filterNotes.has(row.key)}<small>{filterNotes.get(row.key)} (dashed)</small>{/if}{#if row.flags.length}<small>{#each row.flags as flag}<span>{flag}</span> {/each}</small>{/if}</td><td title={row.sampleName}>{row.sampleName}</td>{#each axes as axis,index}<td>{#if d}{@const key=['68','75','76'][index]}<span title={timsPairTitle(d[ratios?'ratio'+key:'date'+key+'_ma'] as number|string|null,d[ratios?'ratio'+key+'_2s_pct':'date'+key+'_2s_ma'] as number|string|null,ratios)}>{ratios?formatTimsRatio(d['ratio'+key] as number|string|null,d['ratio'+key+'_2s_pct'] as number|string|null):formatTimsPair(d['date'+key+'_ma'] as number|string|null,d['date'+key+'_2s_ma'] as number|string|null)}</span>{:else}{fmt(row.values[axis])}<span class="unc"> ± {fmt(row.values[axis+(ratios?'_2e':' ±')])}</span>{/if}</td>{/each}<td>{fmt(row.values.err_corr)}</td><td>{d?formatTimsMetric(d.pbc_pg,'pbc_pg'):fmt(row.values['Pbc (pg)'])}</td><td>{fmt(row.values['disc%'])}</td></tr>{/each}
</tbody></table></div>
<style>
  .table-tools { flex: none; gap: 6px; flex-wrap: wrap; align-items: center; font-size: var(--font-label); padding: 2px 2px 4px; }
  .table-tools .btn { font-size: var(--font-label); font-weight: 500; padding: 0 10px; border-radius: var(--radius-sm); }
  .table-tools .btn[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); font-weight: 600; }
  .table-tools .btn:last-child { margin-left: auto; }
  .table-scroll { flex: 1; min-width: 0; min-height: 0; overflow: auto; }
  table { width: 100%; min-width: 960px; table-layout: fixed; border-collapse: collapse; font-size: var(--font-label); font-variant-numeric: tabular-nums; }
  th, td { text-align: right; padding: 3px 4px; border-bottom: 1px solid var(--hairline); vertical-align: middle; }
  th { position: sticky; top: 0; z-index: 1; background: var(--plot-bg); font-weight: 600; color: var(--text-muted); line-height: 1.25; vertical-align: bottom; white-space: nowrap; overflow-wrap: normal; word-break: normal; border-bottom-color: color-mix(in srgb, var(--text) 16%, transparent); }
  th:first-child { width: 180px; }
  th:first-child,td:first-child {position:sticky;left:0;background:var(--plot-bg);z-index:1;}
  th:first-child {z-index:2;}
  th:nth-child(2) { width: 12%; }
  th:nth-child(3), th:nth-child(4), th:nth-child(5) { width: 19.5%; }
  th:nth-child(6) { width: 5.5%; }
  th:nth-child(7) { width: 6.5%; }
  th:nth-child(8) { width: 6%; }
  td:first-child, th:first-child, td:nth-child(2), th:nth-child(2) { text-align: left; }
  td { white-space: normal; overflow-wrap: break-word; line-height: 1.3; color: var(--text); }
  td:nth-child(2) { color: var(--text-muted); overflow-wrap: anywhere; }
  td:nth-child(6), td:nth-child(7), td:nth-child(8) { overflow-wrap: anywhere; }
  td button { font: inherit; font-weight: 600; color: var(--text); border: 0; background: transparent; max-width: 100%; text-align: left; white-space: normal; overflow-wrap: anywhere; padding: 2px 0; cursor: pointer; }
  td button:hover { color: var(--accent); }
  .unc { display: block; color: var(--text-muted); font-size: 0.92em; }
  tbody tr { cursor: pointer; }
  tbody tr:hover { background: var(--row-hover); }
  tr[aria-selected=true] { background: var(--accent-soft); }
  tr[aria-selected=true] td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
  tr[aria-selected=true] td button { color: var(--accent); }
  small { display: block; overflow-wrap: anywhere; color: var(--warning); font-size: 0.92em; margin-top: 1px; }
</style>
