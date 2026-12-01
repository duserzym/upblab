<script lang="ts">
  import { referenceBand } from '../../lib/chart-colors';
  import { formatTimsPair } from '../../lib/tims-reduction-display';
  import Plot from '../review/Plot.svelte';
  import type { ReviewSpot } from '../../lib/review-data';
  import type { Mark } from '../review/plot-data';
  import type { Bounds } from '../review/plot-viewport';
  let { rows, selected, onselect, styleMarks, mean, tims = false }: {rows:ReviewSpot[];selected:string|null;onselect:(r:ReviewSpot)=>void;styleMarks?:(m:Mark[])=>Mark[];mean?:{value:number;two_sigma?:number|null;label?:string}|null;tims?:boolean}=$props();
  let viewport=$state<Bounds|null>(null);
  const sorted=$derived([...rows].filter(r=>r.date).sort((a,b)=>a.date!.value-b.date!.value));
  const raw=$derived(sorted.map((spot,i):Mark=>({spot,point:[i+1,spot.date!.value],path:spot.date?.two_sigma==null?undefined:[[i+1,spot.date.value-spot.date.two_sigma],[i+1,spot.date.value+spot.date.two_sigma]]})));
  const marks=$derived(styleMarks?styleMarks(raw):raw);
  const guides=$derived(mean?(bounds:Bounds)=>[{path:[[bounds.x[0],mean!.value],[bounds.x[1],mean!.value]] as [number,number][],label:'Stored mean'}]:undefined);
</script>
<Plot compact backgroundForBounds={mean?.two_sigma!=null?(b)=>[{upper:[[b.x[0],mean!.value+mean!.two_sigma!],[b.x[1],mean!.value+mean!.two_sigma!]],lower:[[b.x[0],mean!.value-mean!.two_sigma!],[b.x[1],mean!.value-mean!.two_sigma!]],color:referenceBand}]:undefined} {marks} {selected} {onselect} guidesForBounds={guides} bind:viewport onbox={b=>{const row=raw.find(m=>m.point&&m.point[0]>=b.x[0]&&m.point[0]<=b.x[1]&&m.point[1]>=b.y[0]&&m.point[1]<=b.y[1]);if(row)onselect(row.spot);}} legend={false} xLabel="Rank" yLabel="206Pb/238U date (Ma), ± 2σ" />
<p class="small muted">{mean ? `Stored mean: ${tims?formatTimsPair(mean.value,mean.two_sigma):`${mean.value}${mean.two_sigma==null?'':` ± ${mean.two_sigma}`}`} Ma (2σ). ` : ''}Fits: open in Studio</p>
<style>p{margin:0;flex:none;font-size:var(--font-label);height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}</style>
