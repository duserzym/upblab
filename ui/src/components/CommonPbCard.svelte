<script lang="ts">
  import { untrack } from 'svelte';
  import { identity } from '../lib/identity.svelte';
  import { compositionPage,compositionDetail,sortCompositions,type PbComposition } from '../lib/common-pb-api';
  import { compositionPair } from '../lib/common-pb';
  let {sample}:{sample:string}=$props();
  let rows=$state<PbComposition[]>([]),next=$state<string|null>(null),busy=$state(false),error=$state(''),cached=$state(false);
  let details=$state<Record<string,PbComposition>>({}),detailErrors=$state<Record<string,string>>({}),pending=$state<string[]>([]);
  let generation=0;
  const scope=$derived(JSON.stringify([sample,identity.target?.server,identity.account?.id,identity.revision]));
  $effect(()=>{void scope;untrack(()=>{generation++;rows=[];details={};detailErrors={};pending=[];next=null;busy=false;cached=false;error='';if(sample&&identity.signedIn)void load();});return()=>{generation++;};});
  async function load(more=false){
    const gen=generation;busy=true;error='';
    try{const p=await compositionPage(sample,more?next??undefined:undefined);if(gen!==generation)return;rows=sortCompositions(more?[...rows,...p.items]:p.items);next=p.next;cached=more?cached||p.cached:p.cached;}
    catch(e){if(gen===generation)error=String(e);}finally{if(gen===generation)busy=false;}
  }
  async function history(id:string){
    if(details[id]||pending.includes(id))return;const gen=generation;pending=[...pending,id];detailErrors={...detailErrors,[id]:''};
    try{const r=await compositionDetail(id);if(gen===generation){details={...details,[id]:r.body};cached=cached||r.cached;}}
    catch(e){if(gen===generation)detailErrors={...detailErrors,[id]:String(e)};}finally{if(gen===generation)pending=pending.filter(v=>v!==id);}
  }
</script>
<section class="panel stack common-pb" aria-label="Common Pb" data-testid="common-pb-card">
  <div class="row"><h3>Common Pb</h3><button class="btn small" disabled={busy} onclick={()=>load()}>Refresh common Pb</button></div>
  {#if cached}<p class="small muted" role="status">Offline cached common Pb compositions</p>{/if}
  <p class="small muted">Current measured compositions · highest leach step, then newest in the loaded pages.</p>
  {#each rows as row(row.revision_id)}
    <article class="stack">
      <strong>{row.label}</strong><p class="small muted">{row.method?.replaceAll('_',' ')??'Method not recorded'} · leach step {row.leach_step??'not recorded'}</p>
      <dl class="grid-kv small">{#each [['r64','206Pb/204Pb'],['r74','207Pb/204Pb'],['r84','208Pb/204Pb'],['r76','207Pb/206Pb']] as [key,label]}<dt>{label}</dt><dd>{compositionPair(row,key)}</dd>{/each}</dl>
      <details ontoggle={e=>{if(e.currentTarget.open)void history(row.revision_id);}}><summary>Revision history · {row.revision_id}</summary>
        {#if details[row.revision_id]}{#each details[row.revision_id].history??[] as h}<p class="small">{String(h.revision_id??h.id??'Revision not recorded')} · {String(h.created_at??'Date not recorded')}</p>{:else}<p class="small">No earlier revisions recorded.</p>{/each}
        {:else if detailErrors[row.revision_id]}<p class="small error">{detailErrors[row.revision_id]}</p><button class="btn small" onclick={()=>history(row.revision_id)}>Retry history</button>{:else}<p class="small" role="status">Loading revision history…</p>{/if}
      </details>
    </article>
  {:else}<p class="small muted">{busy?'Loading common Pb…':error?'Compositions could not be loaded.':'No measured common Pb compositions recorded.'}</p>{/each}
  {#if error}<p class="small error" role="alert">{error}</p>{/if}
  {#if next}<button class="btn small" disabled={busy} onclick={()=>load(true)}>Load more common Pb</button>{/if}
</section>
<style>.common-pb{min-width:0;overflow-wrap:anywhere;padding:var(--space-3)}h3,p,dl{margin:0}.row{flex-wrap:wrap}article{padding:var(--space-2) 0;border-bottom:1px solid var(--hairline);gap:4px}.grid-kv{grid-template-columns:minmax(0,1fr) minmax(0,1.4fr)}dd{margin:0;overflow-wrap:anywhere}summary{cursor:pointer;font-size:12px}</style>
