<script lang="ts">
  import { usageRead, usageSave } from '../../lib/usage-settings.svelte';
  import Facts from '../ui/Facts.svelte';
  import { formatTimsPair, formatTimsRatio, formatTimsMetric, timsPairTitle } from '../../lib/tims-reduction-display';
  import type { Revision } from '../../lib/tims-reduction-api';
  import { untrack } from 'svelte';
  import type { ReviewSpot } from '../../lib/review-data';
  let { rows, selected, onselect, capsules = {}, timsRevisions = {}, viewer = 'review-tims' }: {rows:ReviewSpot[];selected:string|null;onselect:(r:ReviewSpot)=>void;capsules?:Record<string,string>;timsRevisions?:Record<string,Revision>;viewer?:string}=$props();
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
<div class="row table-tools"><button class="btn" aria-pressed={!ratios} onclick={()=>void usageSave(viewer,{ratios:false})}>Dates</button><button class="btn" aria-pressed={ratios} onclick={()=>void usageSave(viewer,{ratios:true})}>Ratios</button><span class="muted"><Facts values={{Uncertainty: ratios?rows.some(row=>!!timsCells(row))?'TIMS relative 2σ %, LA absolute 2σ':'Ratios ± absolute 2σ':'Ma ± 2σ', Loaded: rows.length}} /></span><button class="btn" disabled={!rows.length} onclick={()=>onselect(rows[(rows.findIndex(r=>r.key===selected)+1)%rows.length])}>Next fraction</button></div>
<div class="table-scroll">
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Arrow keys navigate the linked result selection) -->
<table bind:this={table} tabindex="0" onkeydown={keydown} aria-label="Individual results"><thead><tr><th>Fraction / spot (capsule)</th><th>Sample</th>{#each axes as axis}<th>{axis.replace(' date','')} {ratios?'ratio':'(Ma)'}</th>{/each}<th>rho</th><th>Pbc (pg)</th><th>% disc</th></tr></thead><tbody>
{#each rows as row (row.key)}{@const d=timsCells(row)}<tr data-key={row.key} aria-selected={row.key===selected} onclick={()=>onselect(row)}><td><button onclick={()=>onselect(row)}>{row.label} {capsules[row.key]??''}</button>{#if row.flags.length}<small>{#each row.flags as flag}<span>{flag}</span> {/each}</small>{/if}</td><td title={row.sampleName}>{row.sampleName}</td>{#each axes as axis,index}<td>{#if d}{@const key=['68','75','76'][index]}<span title={timsPairTitle(d[ratios?'ratio'+key:'date'+key+'_ma'] as number|string|null,d[ratios?'ratio'+key+'_2s_pct':'date'+key+'_2s_ma'] as number|string|null,ratios)}>{ratios?formatTimsRatio(d['ratio'+key] as number|string|null,d['ratio'+key+'_2s_pct'] as number|string|null):formatTimsPair(d['date'+key+'_ma'] as number|string|null,d['date'+key+'_2s_ma'] as number|string|null)}</span>{:else}{fmt(row.values[axis])}<span class="unc"> ± {fmt(row.values[axis+(ratios?'_2e':' ±')])}</span>{/if}</td>{/each}<td>{fmt(row.values.err_corr)}</td><td>{d?formatTimsMetric(d.pbc_pg,'pbc_pg'):fmt(row.values['Pbc (pg)'])}</td><td>{fmt(row.values['disc%'])}</td></tr>{/each}
</tbody></table></div>
<style>
.table-tools{flex:none;gap:5px;flex-wrap:wrap;font-size:var(--font-label)}.btn{font-size:var(--font-label);padding:1px 6px}.table-scroll{flex:1;min-width:0;min-height:0;overflow:auto}table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:var(--font-label);font-variant-numeric:tabular-nums}th,td{text-align:right;padding:5px 3px;border-bottom:1px solid var(--hairline);overflow:hidden;text-overflow:ellipsis}th{position:sticky;top:0;background:var(--plot-bg);font-weight:500;white-space:normal}th:first-child{width:18%}th:nth-child(2){width:15%}th:nth-last-child(-n+3){width:7%}td:first-child,th:first-child,td:nth-child(2){text-align:left}td{white-space:nowrap}td button{font:inherit;font-weight:600;color:var(--text);border:0;background:transparent;max-width:100%;overflow:hidden;text-overflow:ellipsis;padding:0}.unc{display:block;color:var(--text-muted)}tr[aria-selected=true]{background:var(--accent-soft)}small{display:block;overflow:hidden;text-overflow:ellipsis;color:var(--warning)}tr:hover{background:var(--row-hover)}
</style>
