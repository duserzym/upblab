<script lang="ts">
  import Facts from './ui/Facts.svelte';
  import { timsUpload } from '../lib/tims-upload.svelte';
  import { oversight } from '../lib/oversight.svelte';
  import { shell } from '../lib/shell.svelte';
  let { open, onclose, labNames }: { open:boolean; onclose:()=>void; labNames:Record<string,string> } = $props();
</script>
{#if open && timsUpload.rows.length}
  <section id="tims-upload-queue" class="glass panel stack evidence-queue" aria-label="TIMS upload queue">
    <header class="row"><h2>TIMS files</h2><span class="spacer"></span><button class="btn small" onclick={()=>{shell.timsReduceRequest++;void shell.show('reduce');}}>Open TIMS Reduction</button><button class="btn small" onclick={onclose}>Hide queue</button></header>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users scroll the bounded file list.) -->
    <div class="queue" aria-live="polite" tabindex="0" role="group" aria-label="TIMS files and progress">
      {#each timsUpload.rows as row (row.key)}
        <div class="file-row" data-testid="tims-upload-row" data-state={row.state}>
          <strong title={row.source.name}>{row.source.name}</strong><span>{row.source.size.toLocaleString()} bytes</span><span class="destination" title={labNames[row.lab]||row.lab}>{labNames[row.lab]||row.lab}</span>
          <span><Facts values={{State: row.state, Hashed: row.state==='hashing' ? `${Math.round(row.hashed/Math.max(1,row.source.size)*100)}%` : null, 'Bytes sent': row.state==='uploading' ? row.sent.toLocaleString() : null}} /></span>
          {#if row.error}<span class="warning" title={row.error}>{row.error}</span>{/if}
          {#if row.state==='failed'}<button class="btn small" disabled={timsUpload.busy||!!oversight.viewAs} onclick={()=>timsUpload.retry(row)}>Retry {row.source.name}</button>{/if}
        </div>
      {/each}
    </div>
  </section>
{/if}
<style>
  .evidence-queue { flex:none; min-width:0; height:100px; padding:var(--space-1) var(--space-2); gap:var(--space-1); margin:0; }
  header { flex:none; flex-wrap:nowrap; gap:var(--space-2); }
  h2 { margin:0; font-size:var(--font-label); }
  header button, .file-row button { font-size:var(--font-label); padding:0 var(--space-2); }
  .queue { flex:1; min-height:0; overflow:auto; }
  .file-row { display:flex; flex-wrap:wrap; align-items:center; gap:4px 12px; border-top:1px solid var(--hairline); padding:4px 0; font-size:var(--font-label); overflow-wrap:anywhere; }
  .file-row strong { max-width:240px; overflow:hidden; text-overflow:ellipsis; }
  .destination { max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .warning { color:var(--warning); }
</style>
