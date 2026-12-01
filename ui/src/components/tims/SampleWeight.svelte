<script lang="ts">
  import { untrack } from 'svelte';
  import { tims, type FractionOut, type BatchDetail } from '../../lib/tims-api';
  import { outbox } from '../../lib/outbox.svelte';
  import { bulkPayload } from '../../lib/tims-group';
  import { identity } from '../../lib/identity.svelte';
  import { sampleWeightLabel, sampleWeightPatch } from '../../lib/tims-sample-weight';
  let { fractions, editable, group = false, batch }: {fractions:FractionOut[];editable:boolean;group?:boolean;batch?:BatchDetail}=$props();
  let value=$state(''), estimated=$state(true), weightEdited=$state(false), estimateEdited=$state(false), error=$state(''), notice=$state(''), busy=$state(false);
  const source=$derived(JSON.stringify([identity.target?.server,identity.account?.id,identity.revision]));
  const ids=$derived(fractions.map(f=>f.id).join(','));
  const pending=$derived(outbox.entries.filter(e=>fractions.some(f=>e.objectKey===`fraction:${f.id}`)||(group&&e.objectKey===`batch:${batch?.id}`)));
  const mixed=$derived(new Set(fractions.map(f=>f.sample_weight_mg??null)).size>1);
  $effect(()=>{void ids;void source; untrack(()=>{value=mixed?'':fractions[0]?.sample_weight_mg??'';estimated=fractions[0]?.sample_weight_estimated??true;weightEdited=estimateEdited=false;busy=false;error=notice='';});});
  async function save(){
    if(!editable||busy||pending.length||!(weightEdited||estimateEdited))return;
    busy=true;error=notice='';const owner=JSON.stringify([source,ids]);
    try{
      const body=sampleWeightPatch(value,estimated,weightEdited,estimateEdited);
      if(group&&batch)await tims.queueBulk(batch.id,bulkPayload(batch,fractions,'fraction',undefined,body));
      else if(fractions[0])await tims.patchFraction(fractions[0].id,body);
      if(owner===JSON.stringify([source,ids]))notice='Sample weight request saved here.';
    }catch(e){if(owner===JSON.stringify([source,ids]))error=String(e);}finally{if(owner===JSON.stringify([source,ids]))busy=false;}
  }
</script>
<section class="stack sample-weight" aria-label={group?'Selected capsule sample weights':'Fraction sample weight'}>
  <h4>Sample weight</h4>
  {#if !group}<p class="small">{sampleWeightLabel(fractions[0])}</p>{:else}<p class="small muted">{fractions.length} selected capsules · only edited fields apply{mixed?' · mixed weights':''}.</p>{/if}
  <form class="stack" onsubmit={event=>{event.preventDefault();void save();}}>
    <label>Sample weight (mg)<input type="text" inputmode="decimal" bind:value disabled={!editable||busy||!!pending.length} placeholder={mixed?'Mixed · unchanged':'Not recorded'} oninput={()=>weightEdited=true} /></label>
    {#if group && editable}<button class="btn" type="button" disabled={busy||!!pending.length} onclick={()=>{value='';weightEdited=true;}}>Clear selected sample weights</button>{/if}
    <label class="check"><input type="checkbox" bind:checked={estimated} disabled={!editable||busy||!!pending.length} onchange={()=>estimateEdited=true} /> Estimated{group&&!estimateEdited?' · unchanged':''}</label>
    <p class="small muted">0 &lt; weight ≤ 1000 mg, up to six decimals. Empty clears the weight when edited. Estimated records metadata only; it never changes the value.</p>
    {#if editable}<button class="btn" disabled={busy||!!pending.length||!fractions.length||!(weightEdited||estimateEdited)}>Save {group?'selected sample weights':'sample weight'}</button>{/if}
  </form>
  {#each pending as entry}<p class="small" role="status">{entry.stopped?'Needs reconciliation':'Saved here, not sent yet'} · {entry.lastError??'Sample weight or other fraction edit'}</p>{/each}
  {#if error||notice}<p class="small" role="status" class:error={!!error}>{error||notice}</p>{/if}
</section>
<style>.sample-weight{min-width:0;gap:5px}h4,p{margin:0}label{display:grid;gap:3px;font-size:11px}input:not([type=checkbox]){width:100%;min-width:0}.check{display:flex;align-items:center;gap:5px}.small{font-size:11px}button{white-space:normal}</style>
