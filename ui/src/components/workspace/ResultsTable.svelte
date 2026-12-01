<script lang="ts">
  import { untrack } from 'svelte';
  import type { ReviewSpot } from '../../lib/review-data';
  let { rows, selected, onselect, capsules = {} }: {rows:ReviewSpot[];selected:string|null;onselect:(r:ReviewSpot)=>void;capsules?:Record<string,string>}=$props();
  let ratios=$state(false),table=$state<HTMLTableElement>();
  const axes=$derived(ratios?['206Pb/238U','207Pb/235U','207Pb/206Pb']:['206Pb/238U date','207Pb/235U date','207Pb/206Pb date']);
  const fmt=(v:unknown)=>typeof v==='number'?Number(v.toPrecision(8)).toString():'—';
  $effect(()=>{const key=selected;void rows;untrack(()=>{const row=table?.querySelector<HTMLTableRowElement>(`tr[data-key="${CSS.escape(key??'')}"]`),scroller=table?.parentElement;if(!row||!scroller)return;const r=row.getBoundingClientRect(),s=scroller.getBoundingClientRect();if(r.top<s.top+30)scroller.scrollTop-=s.top+30-r.top;else if(r.bottom>s.bottom)scroller.scrollTop+=r.bottom-s.bottom;});});
  function keydown(e:KeyboardEvent){
    if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key)||!rows.length)return;
    e.preventDefault();const i=rows.findIndex(r=>r.key===selected),next=e.key==='Home'?0:e.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,i+(e.key==='ArrowDown'?1:-1)));onselect(rows[next]);
  }
</script>
<div class="row table-tools"><button class="btn" aria-pressed={!ratios} onclick={()=>ratios=false}>Dates</button><button class="btn" aria-pressed={ratios} onclick={()=>ratios=true}>Ratios</button><span class="muted">{ratios?'Ratios ± absolute 2σ':'Ma ± 2σ'} · {rows.length} loaded</span><button class="btn" disabled={!rows.length} onclick={()=>onselect(rows[(rows.findIndex(r=>r.key===selected)+1)%rows.length])}>Next fraction</button></div>
<div class="table-scroll">
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Arrow keys navigate the linked result selection) -->
<table bind:this={table} tabindex="0" onkeydown={keydown} aria-label="Individual results"><thead><tr><th>Fraction / spot · capsule</th><th>Sample</th>{#each axes as axis}<th>{axis.replace(' date','')} {ratios?'ratio':'(Ma)'}</th>{/each}<th>rho</th><th>Pbc (pg)</th><th>% disc</th></tr></thead><tbody>
{#each rows as row (row.key)}<tr data-key={row.key} aria-selected={row.key===selected} onclick={()=>onselect(row)}><td><button onclick={()=>onselect(row)}>{row.label} {capsules[row.key]??''}</button>{#if row.flags.length}<small>{row.flags.join(' · ')}</small>{/if}</td><td title={row.sampleName}>{row.sampleName}</td>{#each axes as axis}<td>{fmt(row.values[axis])}<span class="unc"> ± {fmt(row.values[axis+(ratios?'_2e':' ±')])}</span></td>{/each}<td>{fmt(row.values.err_corr)}</td><td>{fmt(row.values['Pbc (pg)'])}</td><td>{fmt(row.values['disc%'])}</td></tr>{/each}
</tbody></table></div>
<style>
.table-tools{flex:none;gap:5px;flex-wrap:wrap;font-size:11px}.btn{font-size:11px;padding:1px 6px}.table-scroll{flex:1;min-width:0;min-height:0;overflow:auto}table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:11px;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:5px 3px;border-bottom:1px solid var(--hairline);overflow:hidden;text-overflow:ellipsis}th{position:sticky;top:0;background:var(--plot-bg);font-weight:500;white-space:normal}th:first-child{width:18%}th:nth-child(2){width:15%}th:nth-last-child(-n+3){width:7%}td:first-child,th:first-child,td:nth-child(2){text-align:left}td{white-space:nowrap}td button{font:inherit;font-weight:600;color:var(--text);border:0;background:transparent;max-width:100%;overflow:hidden;text-overflow:ellipsis;padding:0}.unc{display:block;color:var(--text-muted)}tr[aria-selected=true]{background:var(--accent-soft)}small{display:block;overflow:hidden;text-overflow:ellipsis;color:var(--warning)}tr:hover{background:var(--row-hover)}
</style>
