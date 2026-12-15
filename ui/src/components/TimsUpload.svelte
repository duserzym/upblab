<script lang="ts">
  import { untrack } from 'svelte';
  import { uploadLabs, type TimsLab } from '../lib/tims-labs';
  import { timsRights } from '../lib/tims-rights.svelte';
  import { identity } from '../lib/identity.svelte';
  import { oversight, READ_ONLY_REASON } from '../lib/oversight.svelte';
  import { resultPage } from '../lib/review-results-api';
  import { ApiReadError } from '../lib/server-error';
  import { isDesktop } from '../lib/platform';
  import Icon from './home/Icon.svelte';
  import { timsUpload, browserEvidence, nativeEvidence, droppedEvidence, type EvidenceSource } from '../lib/tims-upload.svelte';

  let { active, showQueue = $bindable(false), labNames = $bindable<Record<string,string>>({}) }: { active: boolean; showQueue?: boolean; labNames?: Record<string,string> } = $props();
  let labs = $state<TimsLab[]>([]);
  let lab = $state(''), cursor = $state<string|null>(null), busy = $state(false), error = $state(''), authError = $state(false);
  let input = $state<HTMLInputElement>(), folder = $state<HTMLInputElement>();
  const source = $derived(JSON.stringify([identity.revision, identity.authentication, identity.target?.server]));
  const eligible = $derived(uploadLabs(labs, identity.account?.is_superuser).filter(l => timsRights.canEdit(l.id)));
  // Rights can arrive after the destination page, or change on another screen.
  $effect(() => {
    if (eligible.length === 1) lab = eligible[0].id;
    else if (lab && !eligible.some(l => l.id === lab)) lab = '';
  });
  let checkedAt: number | null = null;
  const completed = $derived(timsUpload.rows.filter(r => r.state === 'stored' || r.state === 'duplicate already stored').length);
  const failed = $derived(timsUpload.rows.filter(r => r.state === 'failed').length);
  const status = $derived(!identity.signedIn ? 'Sign in to upload TIMS files' : error || (busy ? 'Checking labs…' : !lab ? (eligible.length ? 'Choose a destination lab' : 'No lab available for TIMS uploads') : timsUpload.rows.length ? `Stored ${completed} of ${timsUpload.rows.length} files.${failed ? ` Failed: ${failed}.` : timsUpload.busy ? ' Uploading.' : ''}` : 'Choose files or a folder'));
  const detail = 'Original bytes are hashed and stored unchanged. Uploads need a connection. Keep originals; retry here or reselect after reopening to resume.';
  $effect(() => { void source; untrack(() => { timsUpload.syncIdentity(); checkedAt=null; labs=[]; labNames={}; lab=''; cursor=null; error=''; authError=false; busy=false; showQueue=false; }); });
  let loaded = '';
  $effect(() => { const owner=source; if(!active) { loaded=''; return; } if(identity.signedIn) untrack(() => { if(loaded!==owner) { loaded=owner; void loadLabs(); } }); });

  async function loadLabs(more=false, force=false) {
    if (busy || !more && !force && checkedAt !== null && Date.now()-checkedAt < 60_000) return;
    const owner=source; busy=true; error=''; authError=false;
    try {
      const p=await resultPage<(typeof labs)[number]>('/v1/labs', {}, more ? cursor??undefined : undefined);
      if(owner!==source)return;
      labs=more ? [...labs,...p.items] : p.items; cursor=p.next;
      labNames=Object.fromEntries(labs.map(l=>[l.id,l.name||l.handle||l.id]));
    } catch(e) { if(owner===source) { error=e instanceof Error ? e.message : String(e); authError=e instanceof ApiReadError && e.status===401; } }
    finally { if(owner===source) { busy=false; checkedAt=Date.now(); } }
  }
  function add(files:EvidenceSource[], destination=lab) {
    try { if (!eligible.some(l => l.id === destination)) throw new Error('TIMS editing access is required to upload to this lab.'); timsUpload.add(files,destination); error=''; showQueue=true; }
    catch(e) { error=e instanceof Error ? e.message : String(e); }
  }
  function chosen(element:HTMLInputElement|undefined) {
    if(!element?.files?.length)return;
    add(Array.from(element.files,browserEvidence)); element.value='';
  }
  async function chooseFolder() {
    if(!isDesktop) { folder?.click(); return; }
    const owner=source;
    try { const {open}=await import('@tauri-apps/plugin-dialog'); const picked=await open({directory:true,multiple:true,title:'Upload TIMS raw folders'}); if(picked && owner===source)await native(Array.isArray(picked)?picked:[picked]); }
    catch(e) { error=e instanceof Error ? e.message : String(e); }
  }
  export function choose() { input?.click(); }
  async function drop(e:DragEvent) {
    e.preventDefault(); e.stopPropagation();
    if(e.dataTransfer) { const owner=source,destination=lab; try { const files=await droppedEvidence(e.dataTransfer); if(owner===source)add(files,destination); } catch(e) { if(owner===source)error=e instanceof Error ? e.message : String(e); } }
  }
  async function native(paths:string[]) {
    const owner=source,destination=lab;
    try { const files=await nativeEvidence(paths); if(owner===source)add(files,destination); }
    catch(e) { if(owner===source)error=e instanceof Error ? e.message : String(e); }
  }
  async function signIn() { if(identity.signedIn)await identity.logout('TIMS upload sign-in'); identity.dialog=true; }
  $effect(() => { if(!active)return; const handler=(e:Event)=>{void native((e as CustomEvent<string[]>).detail);}; window.addEventListener('tims-upload-paths',handler); return()=>window.removeEventListener('tims-upload-paths',handler); });
</script>
<svelte:window onfocus={() => { if (active && identity.signedIn && !busy) void loadLabs(); }} />
<section class="glass panel home-upload-card" data-native-upload="tims" aria-label="TIMS uploads" aria-describedby="tims-upload-description" ondragover={e=>{e.preventDefault();e.stopPropagation();}} ondrop={drop}>
  <header class="upload-heading"><Icon kind="tims" size={40} /><h2>TIMS</h2>
    {#if eligible.length>1 || cursor}<select aria-label="TIMS upload lab" title="Destination lab" bind:value={lab} disabled={busy||timsUpload.busy}><option value="">Choose lab</option>{#each eligible as l}<option value={l.id}>{l.name||l.handle||l.id}</option>{/each}</select>{/if}
  </header>
  <p id="tims-upload-description" class="upload-description" title={detail}>Raw runs, workbooks and folders</p>
  <div class="upload-buttons">
    <button class="btn action-tile" aria-label="Upload TIMS files…" disabled={!identity.signedIn||!!oversight.viewAs||!eligible.some(l => l.id === lab)||authError} title={oversight.viewAs ? READ_ONLY_REASON : detail} onclick={choose}><Icon kind="tims" /><strong>Upload files…</strong></button>
    <button class="btn small" aria-label="Choose TIMS folder…" title="Choose TIMS folder…" disabled={!identity.signedIn||!!oversight.viewAs||!eligible.some(l => l.id === lab)||authError} onclick={()=>void chooseFolder()}>Upload folder…</button>
  </div>
  <div class="upload-status" class:warning={!!error||failed>0} role="status" aria-label="TIMS upload status" data-testid="tims-upload-status">
    <span title={status}>{status}</span>
    {#if !identity.signedIn || authError}<button onclick={()=>void signIn()}>Sign in</button>
    {:else if error || (!busy && !eligible.length && !cursor)}<button disabled={busy} onclick={()=>void loadLabs(false,true)}>Retry</button>{/if}
    {#if cursor}<button disabled={busy} onclick={()=>void loadLabs(true)}>Load more labs</button>{/if}
    {#if timsUpload.rows.length}<button aria-expanded={showQueue} aria-controls="tims-upload-queue" onclick={()=>showQueue=!showQueue}>{showQueue ? 'Hide queue' : 'Show queue'}</button>{/if}
  </div>
  <input type="file" multiple hidden bind:this={input} aria-label="TIMS files" onchange={()=>chosen(input)} />
  <input type="file" multiple webkitdirectory hidden bind:this={folder} aria-label="TIMS folder" onchange={()=>chosen(folder)} />
</section>
<style>
  select { margin-left:auto; max-width:60%; height:var(--control-height); padding:0 2px; font-size:var(--font-label); line-height:20px; }
</style>
