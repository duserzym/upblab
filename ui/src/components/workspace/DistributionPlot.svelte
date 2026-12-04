<script lang="ts">
  import Plot from '../review/Plot.svelte';
  import type { ReviewSpot } from '../../lib/review-data';
  import type { Mark } from '../review/plot-data';
  import type { Bounds } from '../review/plot-viewport';
  import { distribution } from '../../lib/distribution';
  import { accepted } from '../../lib/compilation';
  let {rows,selected,onselect,styleMarks,fitAllRows=false,fitRows}:{fitAllRows?:boolean;fitRows?:ReviewSpot[];rows:ReviewSpot[];selected:string|null;onselect:(r:ReviewSpot)=>void;styleMarks?:(m:Mark[])=>Mark[]}=$props();
  let bandwidth=$state(1),histogram=$state(false),viewport=$state<Bounds|null>(null);
  const curve=$derived(distribution((fitRows??rows).filter(r=>accepted(r)!==false&&r.date).map(r=>r.date!.value),bandwidth,histogram));
  const fitBounds=$derived.by(()=>{if(!curve.length)return undefined;let lo=Infinity,hi=-Infinity,top=0;for(const [x,y] of curve){lo=Math.min(lo,x);hi=Math.max(hi,x);top=Math.max(top,y);}if(fitRows||fitAllRows)for(const row of fitRows??rows)if(row.date){lo=Math.min(lo,row.date.value);hi=Math.max(hi,row.date.value);}return {x:[lo,hi] as [number,number],y:[-top*.05,top*1.1||1] as [number,number]};});
  const raw=$derived(rows.filter(r=>r.date).map((spot):Mark=>({spot,point:[spot.date!.value,0]})));
  const marks=$derived(styleMarks?styleMarks(raw):raw);
</script>
{#snippet distributionControls()}<div class="row"><label><input type="checkbox" bind:checked={histogram} />Histogram</label><label>{histogram?'Bin width':'Bandwidth'} (Ma)<input type="number" min="0.0001" step="0.1" bind:value={bandwidth} /></label></div>{/snippet}
<Plot compact overflow={distributionControls} {marks} {fitBounds} {selected} {onselect} guidesForBounds={() => [{path:curve}]} bind:viewport onbox={b=>{const row=rows.find(r=>r.date&&r.date.value>=b.x[0]&&r.date.value<=b.x[1]);if(row)onselect(row);}} legend={false} xLabel="206Pb/238U date (Ma)" yLabel={histogram?'Count':'Density'} emptyBounds={{x:[0,1],y:[0,1]}} />
<div class="density-note" title="Density (Ma⁻¹); descriptive distribution, no fitted date">{histogram&&!curve.length&&rows.some(r=>r.date)?'Increase bin width to stay within 500 bins.':`${histogram?'Count':'Density (Ma⁻¹)'}. Descriptive distribution; no fitted date`}</div>
<style>.row{flex:none;flex-wrap:wrap;font-size:var(--font-label);gap:6px}label{display:flex;align-items:center;gap:4px}input[type=number]{width:70px;min-width:0;padding:2px}.density-note{min-height:0;line-height:1.35;flex:none;font-size:var(--font-label);color:var(--text-muted)}</style>
