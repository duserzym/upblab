<script lang="ts">
  import { usageRead, usageSave } from '../../lib/usage-settings.svelte';
  import { availableAxis } from '../../lib/usage-defaults';
  import { referenceBand } from '../../lib/chart-colors';
  import { formatTimsPair } from '../../lib/tims-reduction-display';
  import { timsDateAxes, rankedMarks, matchingMean, type EngineMean } from '../../lib/tims-ranked';
  import { isotopeLabel } from '../review/plot-data';
  import Plot from '../review/Plot.svelte';
  import type { ReviewSpot } from '../../lib/review-data';
  import type { Mark } from '../review/plot-data';
  import type { Bounds } from '../review/plot-viewport';
  let { rows, selected, onselect, styleMarks, mean, engineMeans = [], tims = false, viewer = 'review-tims' }: {rows:ReviewSpot[];selected:string|null;onselect:(r:ReviewSpot)=>void;styleMarks?:(m:Mark[])=>Mark[];mean?:{value:number;two_sigma?:number|null;label?:string}|null;engineMeans?:EngineMean[];tims?:boolean;viewer?:string}=$props();
  let viewport=$state<Bounds|null>(null);
  const preferences=$derived(usageRead(viewer));
  const axes=$derived(timsDateAxes(rows));
  const axis=$derived(availableAxis(preferences.rankedAxis,axes));
  const chosen=$derived(axes.find(a=>a.key===axis)??axes[0]);
  const storedMean=$derived(tims&&chosen?matchingMean(engineMeans,chosen.key,rows):null);
  const shownMean=$derived(tims?storedMean:mean);
  const sorted=$derived([...rows].filter(r=>r.date).sort((a,b)=>(preferences.sort==='oldest'?-1:1)*(a.date!.value-b.date!.value)));
  const raw=$derived(tims?rankedMarks(rows,chosen?.key??axis,storedMean,preferences.sort):sorted.map((spot,i):Mark=>({spot,point:[i+1,spot.date!.value],path:spot.date?.two_sigma==null?undefined:[[i+1,spot.date.value-spot.date.two_sigma],[i+1,spot.date.value+spot.date.two_sigma]]})));
  const marks=$derived(styleMarks?styleMarks(raw):raw);
  const guides=$derived(shownMean?(bounds:Bounds)=>[{path:[[bounds.x[0],shownMean!.value],[bounds.x[1],shownMean!.value]] as [number,number][],label:tims?'Engine weighted mean':'Stored mean'}]:undefined);
  const yTitle=$derived(tims?`${chosen?.label.match(/^(206Pb\/238U|207Pb\/235U|207Pb\/206Pb)/)?.[0]??'Date'} (Ma)`:'206Pb/238U date (Ma), ± 2σ');
  const missing=$derived(raw.filter(mark=>!mark.path).length);
</script>
{#if tims}<div class="ranked-tools"><label>Date <select aria-label="Ranked date axis" value={chosen?.key??axis} disabled={!axes.length} onchange={event=>{void usageSave(viewer,{rankedAxis:event.currentTarget.value});viewport=null;}}>{#each axes as item}<option value={item.key}>{isotopeLabel(item.label)}</option>{/each}</select></label><label>Order <select aria-label="Ranked sort order" value={preferences.sort} onchange={e=>{void usageSave(viewer,{sort:e.currentTarget.value as 'youngest'|'oldest'});viewport=null;}}><option value="youngest">Youngest first</option><option value="oldest">Oldest first</option></select></label><span class="muted">Analytical ± 2σ</span></div><p class="axis-basis">{isotopeLabel(chosen?.label??'No stored dates')}</p>{/if}
<div class="ranked-chart" data-testid="ranked-dates" data-axis={chosen?.key??axis} data-fraction-order={raw.map(m=>m.spot.key).join(',')} data-error-bars={raw.filter(m=>m.path).length} data-excluded={storedMean?raw.filter(m=>!storedMean.included_fraction_ids.includes(m.spot.key)).map(m=>m.spot.key).join(','):''} data-engine-mean={storedMean?'true':'false'}>
<Plot compact readableAxes={tims} plotLabel="Ranked dates" fitPadding={8} backgroundForBounds={shownMean?.two_sigma!=null?(b)=>[{upper:[[b.x[0],shownMean!.value+shownMean!.two_sigma!],[b.x[1],shownMean!.value+shownMean!.two_sigma!]],lower:[[b.x[0],shownMean!.value-shownMean!.two_sigma!],[b.x[1],shownMean!.value-shownMean!.two_sigma!]],color:referenceBand}]:undefined} {marks} {selected} {onselect} guidesForBounds={guides} bind:viewport onbox={b=>{const row=raw.find(m=>m.point&&m.point[0]>=b.x[0]&&m.point[0]<=b.x[1]&&m.point[1]>=b.y[0]&&m.point[1]<=b.y[1]);if(row)onselect(row.spot);}} legend={false} xLabel="Rank" yLabel={yTitle} />
</div>
<p class="small muted" role="status">{#if tims}{#if storedMean}<span data-testid="engine-mean-label">Engine weighted mean: {formatTimsPair(storedMean.value,storedMean.two_sigma)} Ma (2σ); n = {storedMean.n}; MSWD = {storedMean.mswd}. Dashed bars and crosses: excluded fractions.</span>{:else}No engine weighted mean for this date.{/if}{#if missing} {missing} fraction{missing===1?'':'s'} without a recorded analytical uncertainty.{/if}{:else}{mean?`Stored mean: ${mean.value}${mean.two_sigma==null?'':` ± ${mean.two_sigma}`} Ma (2σ). `:''}Fits: open in Studio{/if}</p>
<style>.ranked-tools{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;font-size:var(--font-label);flex:none}.ranked-tools label{display:flex;align-items:center;gap:5px;min-width:0}.axis-basis{font-size:var(--font-label);color:var(--text-muted)}.ranked-tools select{min-width:0;max-width:100%;font-size:var(--font-label)}.ranked-chart{display:flex;flex:1;min-height:0;min-width:0}p{margin:0;flex:none;font-size:var(--font-label);line-height:1.4;overflow-wrap:anywhere}</style>
