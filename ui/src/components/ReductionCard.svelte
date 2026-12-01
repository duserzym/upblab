<script lang="ts">
  import type { ReduceRecord } from '../lib/reduce-browser';
  import StatusChip from './ui/StatusChip.svelte';
  import { day } from '../lib/home';
  let {record:r,compact=false,expanded=false,select,action,review,disabled=false}:{record:ReduceRecord;compact?:boolean;expanded?:boolean;select?:()=>void;action:()=>void;review?:()=>void;disabled?:boolean}=$props();
  const remaining=$derived(Math.max(0,(r.sampleCount??r.samples.length)-Math.min(2,r.samples.length)));
  const known=(v:string)=>v||'Not recorded';
</script>
<article class="record panel glass" class:compact class:expanded data-testid="reduction-card" data-record={r.id}>
  {#snippet heading()}<strong title={r.name}>{r.name}</strong><span class="muted small" title={r.samples.join(', ')}>{r.samples.slice(0,2).join(', ')||'Samples not recorded'}{remaining?` +${remaining}`:''} · {r.projects.join(', ')||'Project not recorded'}</span>{/snippet}
  <div class="card-heading">{#if select}<button class="record-select" aria-expanded={compact?expanded:undefined} onclick={select}>{@render heading()}</button>{:else}<div class="record-select">{@render heading()}</div>{/if}<StatusChip text={r.status} tone={r.status==='stale'?'warning':r.status==='current'?'success':'neutral'} />
  {#if r.workflow}<span class="muted small">{r.workflow}</span>{/if}
  {#if compact}<span class="summary muted small">{known(r.instrument)} · {r.acquired?day(r.acquired):'Date not recorded'}</span>{/if}
  <button class="btn small" disabled={disabled} onclick={action}>{r.method==='la'?'Open in Studio':r.run?.batches.count===1&&r.run.batches.items.length===1?'Open in filament':'Review'}</button></div>
  {#if !compact||expanded}
  <p class="location small muted"><span aria-hidden="true">⊙</span> {r.locations.join(' · ')||'Location and coordinates not recorded'}</p>
  <dl><div><dt>Instrument · method</dt><dd>{known(r.instrument)} · {r.method==='la'?'LA-ICP-MS':'TIMS'}</dd></div><div><dt>{r.method==='la'?'Primary / secondary references':'Tracer / spike'}</dt><dd>{known(r.reference)}</dd></div><div><dt>Analyst</dt><dd>{known(r.analyst)}</dd></div><div><dt>Acquired · reduced</dt><dd>{r.acquired?day(r.acquired):'Not recorded'} · {r.reduced?day(r.reduced):'Not recorded'}</dd></div></dl>
  <footer><span class="small muted"><strong>{r.count}</strong> {r.countLabel} · {r.accepted??'—'} accepted / {r.rejected??'—'} rejected</span>{#if review&&(r.method==='la'||r.run?.batches.count===1&&r.run.batches.items.length===1)}<button class="btn small" onclick={review}>Review</button>{/if}</footer>
  {/if}
</article>
<style>.record{min-width:0;padding:12px;overflow-wrap:anywhere;transition:background var(--motion)}.card-heading{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.record-select{flex:1;min-width:130px;border:0;background:none;color:var(--text);text-align:left;padding:0;cursor:pointer;display:grid;gap:4px}.record-select:focus-visible{outline:2px solid var(--accent)}.record-select strong{font-size:14px}.record-select span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.location{margin:10px 0}dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0;padding-top:10px;border-top:1px solid var(--hairline)}dt{font-size:11px;color:var(--text-muted)}dd{font-size:12px;margin:3px 0 0}footer{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:10px;border-top:1px solid var(--hairline);padding-top:8px}.compact{padding:8px 10px}.summary{max-width:200px}.compact .card-heading{flex-wrap:nowrap;gap:6px}.compact .record-select{min-width:0}.compact .record-select strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}.compact .summary{flex:0 1 120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.compact .card-heading>.btn{white-space:nowrap;flex:none}.compact .card-heading>:global(.status){flex:none}.expanded{border-color:var(--accent)}.btn{white-space:normal}</style>
