<script lang="ts">
  import { onMount, onDestroy, setContext, untrack, tick } from 'svelte';
  import { oversight } from '../../lib/oversight.svelte';
  import { identity } from '../../lib/identity.svelte';
  import { timsRights } from '../../lib/tims-rights.svelte';
  import { tims, type BatchOut, type CapsuleOut, type CapsulePatch, type ListPage } from '../../lib/tims-api';
  import { outbox, onlineOnlyReason } from '../../lib/outbox.svelte';
  import { missingBsuDefaults } from '../../lib/tims-defaults';
  import { OnlineAction, ReplyScope } from '../../lib/tims-requests';
  import History from './History.svelte';
  import BlankHistory from './BlankHistory.svelte';
  import { shell } from '../../lib/shell.svelte';
  import CapsuleUsageHeatmap from './CapsuleUsageHeatmap.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { addDays, viewQuery } from '../../lib/tims-batch-list';
  import { emptyBatchFilters } from '../../lib/tims-model';
  import { usageBySet, usageWindow, usageSummary } from '../../lib/tims-capsule-usage';
  import Confirm from './Confirm.svelte';
  import { uniqueRecords, type CapsuleColor } from '../../lib/tims-capsule-palette';
  import { CapsuleColors } from '../../lib/tims-capsule-colors';
  import CapsuleColorPicker from './CapsuleColorPicker.svelte';
  let { lab, active: visible = true }: { lab: string; active?: boolean } = $props();
  let rows = $state.raw<CapsuleOut[]>([]), page = $state.raw<ListPage<CapsuleOut> | null>(null), busy = $state(false), error = $state('');
  let selected = $state<CapsuleOut | null>(null), creating = $state(false), name = $state(''), code = $state(''), positions = $state(15), notes = $state(''), confirm = $state(false);
  // Editing uses the content pane without discarding the history or fetching
  // it again on close. Hidden canvases still follow the shared cleanup path.
  setContext('upbstudio.review-visible',()=>visible&&!selected&&!creating);
  let creation = new OnlineAction<CapsuleOut>(); const defaultActions = new Map<string, OnlineAction<CapsuleOut>>();
  const today = new Date().toISOString().slice(0, 10);
  let colors = $state.raw(new CapsuleColors(null, '')), colorRevision = $state(0);
  let color = $state<CapsuleColor>('automatic'), showArchived = $state(false), feedback = $state('');
  let archiveConfirm = $state(false), archiveButton = $state<HTMLButtonElement>(), archiveToggle = $state<HTMLInputElement>();
  const colorScope = $derived(JSON.stringify([identity.signedIn, identity.target?.server, identity.account?.id, identity.revision, oversight.viewAs?.username, lab]));
  const palette = $derived.by(() => {
    void colorRevision;
    const registry = colors;
    return { get: registry.get.bind(registry), style: registry.style.bind(registry), automatic: (id: string) => registry.palette.get(id).name, persistent: registry.persistent };
  });
  let openDay = $state(''), setPage = $state(0);
  const setPageSize = 10;
  let weeks = $state(52), end = $state(today), usageRevision = $state(0);
  let usageRows = $state.raw<BatchOut[]>([]), usagePage = $state.raw<ListPage<BatchOut> | null>(null);
  let usageBusy = $state(false), usageError = $state('');
  const period = $derived(usageWindow(end, weeks));
  const usage = $derived(usageBySet(usageRows, period.start, period.end));
  const legacy = $derived(usageRows.some(row => row.schedule === undefined));
  const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
  const rangeLabel = $derived(dateFormat.formatRange(new Date(`${period.start}T00:00:00Z`), new Date(`${period.end}T00:00:00Z`)));
  const usageReplies = new ReplyScope(() => [lab, visible, period.start, period.end, usageRevision]);
  $effect(() => {
    void lab; void identity.revision; void period; void usageRevision;
    const enabled = visible;
    untrack(() => {
      usageReplies.invalidate(); openDay = ''; usageRows = []; usagePage = null; usageBusy = false; usageError = '';
      if (enabled) void loadUsage();
    });
    return () => usageReplies.invalidate();
  });
  async function loadUsage(more = false) {
    if (!visible || usageBusy) return;
    const current = usageReplies.capture();
    usageBusy = true; usageError = '';
    try {
      // One bounded, ETag-revalidated batch page for all sets, never a request per card.
      const next = more ? await usagePage?.more() : await tims.batches(viewQuery(lab, emptyBatchFilters(), 'calendar', period));
      if (!current() || !next) return;
      const scoped = next.items.filter(row => row.lab_id === lab);
      usageRows = uniqueRecords(more ? [...usageRows, ...scoped] : scoped);
      usagePage = next;
    } catch (e) { if (current()) usageError = String(e); }
    finally { if (current()) usageBusy = false; }
  }
  function nextRange() {
    const next = addDays(end, weeks * 7);
    end = next > today ? today : next;
  }
  let generation = 0, suggestionGeneration = 0;
  const replies = new ReplyScope(() => lab);
  const formReplies = new ReplyScope(() => [colorScope, visible, selected?.id, creating]);
  let saving = $state(false);
  let editorHeading = $state<HTMLHeadingElement>();
  let editorReturn: HTMLElement | null = null;
  onDestroy(() => { replies.invalidate(); formReplies.invalidate(); });
  const shown = $derived(rows.map(row => ({ ...row, ...Object.assign({}, ...outbox.pending(`capsule_set:${row.id}`).map(e => e.body)) }) as CapsuleOut));
  const listed = $derived(shown.filter(row => showArchived || row.active));
  const currentSetPage = $derived(Math.min(setPage,Math.max(0,Math.ceil(listed.length/setPageSize)-1)));
  const visibleSets = $derived(listed.slice(currentSetPage*setPageSize,(currentSetPage+1)*setPageSize));
  const missing = $derived(missingBsuDefaults(shown));
  const canCreate = $derived(timsRights.canEdit(lab));
  const editable = $derived(timsRights.canEdit(lab, selected ? `capsule_set:${selected.id}` : undefined));
  $effect(() => { void colorScope; untrack(() => {
    generation++; suggestionGeneration++; formReplies.invalidate(); selected = null; creating = false; confirm = false; archiveConfirm = false; saving = false;
    rows = []; page = null; showArchived = false; setPage = 0; feedback = ''; error = '';
    colors = new CapsuleColors(identity.signedIn && identity.target && identity.account?.id && !oversight.viewAs ? { server: identity.target.server, account: identity.account.id } : null, lab);
    defaultActions.clear(); creation = new OnlineAction<CapsuleOut>(); void load();
  }); });
  $effect(() => { if (!visible) untrack(() => { formReplies.invalidate(); suggestionGeneration++; selected = null; creating = false; archiveConfirm = false; saving = false; }); });
  onMount(() => { const saved = (event: Event) => { const key = (event as CustomEvent<{ objectKey: string }>).detail?.objectKey; if (rows.some(row => key === `capsule_set:${row.id}`)) void load(); if (visible && key?.startsWith('batch:')) usageRevision++; }; window.addEventListener('tims-saved', saved); return () => { generation++; suggestionGeneration++; window.removeEventListener('tims-saved', saved); }; });
  async function load(more = false) { const gen = ++generation, current = replies.capture(); busy = true; error = ''; try { const next = more ? await page?.more() : await tims.capsuleSets({ lab }); if (gen !== generation || !current()) return; if (next) { page = next; const scoped = next.items.filter(row => row.lab_id === lab); colors.register(scoped.map(row => row.id)); colorRevision++; rows = uniqueRecords(more ? [...rows, ...scoped] : scoped); } } catch (e) { if (gen === generation && current()) error = String(e); } finally { if (gen === generation && current()) busy = false; } }
  function close() {
    formReplies.invalidate(); suggestionGeneration++; saving = false; selected = null; creating = false; archiveConfirm = false;
    const target = editorReturn, current = replies.capture();
    void tick().then(() => { if (current() && visible) { if (target?.isConnected) target.focus(); else archiveToggle?.focus(); } });
  }
  async function edit(row: CapsuleOut | null, opener: HTMLElement) {
    if (saving) return;
    editorReturn = opener; formReplies.invalidate(); suggestionGeneration++; selected = row; creating = !row;
    creation = new OnlineAction<CapsuleOut>(); error = ''; feedback = ''; archiveConfirm = false;
    name = row?.name ?? ''; code = row?.code ?? ''; positions = row?.positions ?? 15; notes = row?.notes ?? ''; color = row ? colors.choice(row.id) : 'automatic';
    await tick(); editorHeading?.focus({ preventScroll: true }); editorHeading?.scrollIntoView({ block: 'start' });
  }
  async function suggest() {
    const gen = ++suggestionGeneration, input = name, originalCode = code, current = formReplies.capture(() => [name, code]);
    if (!input || !creating || saving || originalCode || onlineOnlyReason()) return;
    try { const reply = await tims.suggestCode(lab, input); if (gen === suggestionGeneration && current()) code = reply.suggestion; }
    catch (e) { if (gen === suggestionGeneration && current()) error = String(e); }
  }
  async function save() {
    if (saving || !visible || !editable || creating && onlineOnlyReason()) return;
    const settled = formReplies.capture(), current = formReplies.capture(() => [name, code, positions, notes, color]);
    const original = selected, localColors = colors, chosen = color;
    saving = true; error = ''; feedback = ''; suggestionGeneration++;
    try {
      let id: string, changed = false;
      if (original) {
        id = original.id;
        // Compare with the form's snapshot, which includes pending outbox edits.
        // A color-only save must never PATCH shared metadata or overwrite a queued edit.
        const patch: CapsulePatch = {};
        if (name !== original.name) patch.name = name;
        if (code !== original.code) patch.code = code;
        if (positions !== original.positions) patch.positions = positions;
        if (notes !== original.notes) patch.notes = notes;
        changed = !!Object.keys(patch).length;
        if (changed) await tims.patchCapsuleSet(id, patch);
      } else {
        const created = await creation.send('/v1/tims/capsule-sets', 'POST', { lab_id: lab, name, code, positions, positions_per_puck: 5, active: true, notes });
        if (!current()) return;
        if (!created.id || created.lab_id !== lab) throw new Error('The server returned a capsule set outside this lab. Reload the catalog before retrying.');
        id = created.id; changed = true;
        localColors.register([id]); rows = uniqueRecords([...rows, created]);
      }
      if (!current() || !editable) return;
      localColors.set(id, chosen); colorRevision++;
      close();
      feedback = original ? (changed ? 'Set changes saved here; queued edits appear in Saved edits until sent. ' : 'Set color saved. ') : 'Capsule set created. ';
      feedback += localColors.persistent ? 'Colors apply only on this device.' : 'Color storage is unavailable; colors last for this screen only.';
      if (!original) void load();
    } catch (e) { if (current()) error = String(e); }
    finally { if (settled()) saving = false; }
  }
  async function changeArchive() {
    if (saving || !visible || !selected || !editable) return;
    const current = formReplies.capture(), row = selected;
    saving = true; error = ''; feedback = '';
    try {
      await tims.patchCapsuleSet(row.id, { active: !row.active });
      if (!current()) return;
      close();
      feedback = `${row.name} ${row.code}: ${row.active ? 'archive' : 'restore'} saved here; queued edits appear in Saved edits until sent. Historical batches and usage are kept.`;
      await tick(); archiveToggle?.focus({ preventScroll: true });
    } catch (e) { if (current()) { error = String(e); archiveConfirm = false; saving = false; await tick(); archiveButton?.focus(); } }
    finally { if (current()) saving = false; }
  }
  async function cancelArchive() { archiveConfirm = false; await tick(); archiveButton?.focus(); }
  async function seed() {
    if (busy || !visible || !canCreate || onlineOnlyReason() || !page || page.nextCursor) return;
    const current = replies.capture(); busy = true; error = '';
    try { for (const d of missing) { if (!current()) return; let action = defaultActions.get(d.code); if (!action) { action = new OnlineAction<CapsuleOut>(); defaultActions.set(d.code, action); } const created = await action.send('/v1/tims/capsule-sets', 'POST', { lab_id: lab, ...d, positions: 15, positions_per_puck: 5 }); if (!current()) return; colors.register([created.id]); colorRevision++; rows = uniqueRecords([...rows, created]); } confirm = false; await load(); }
    catch (e) { if (!current()) return; confirm = false; const reason = String(e); await load(); if (current()) error = reason; } finally { if (current()) busy = false; }
  }
</script>
<section class="stack capsule-sets" aria-label="Capsule sets">
  <header class="row set-toolbar">
    <div><h2>Capsule sets</h2><p class="small muted">Daily capsule-step usage. Select a day for batch details.</p></div>
    <div class="row controls">
      <label class="archive-filter"><input type="checkbox" bind:this={archiveToggle} bind:checked={showArchived} /> Show archived sets</label>
      <button class="btn primary" disabled={!canCreate || saving || !!onlineOnlyReason()} title={onlineOnlyReason()} onclick={event => edit(null, event.currentTarget)}>New capsule set</button>
      <button class="btn" disabled={!canCreate || saving || busy || !page || !!onlineOnlyReason() || !!page?.nextCursor || !missing.length} title={page?.nextCursor ? 'Load the remaining capsule sets before checking missing defaults.' : onlineOnlyReason()} onclick={() => confirm = true}>Add BSU-IGL defaults</button>
    </div>
  </header>
  {#if feedback}<p class="small" role="status">{feedback}</p>{/if}
  {#if !palette.persistent}<p class="small muted">Color storage is unavailable; colors last for this screen only.</p>{/if}
  {#if error}<p class="error" role="status">{error}</p>{/if}
  <div class="capsule-content" class:editing={!!selected||creating}>
  <div class="usage-area" role="region" aria-label="Capsule usage">
  {#if shown.length}
    <div class="panel usage-toolbar">
      <div class="row controls">
        <IconButton icon="chevron-left" label="Earlier usage period" onclick={() => end = addDays(period.start, -1)} />
        <strong class="range" aria-live="polite">{rangeLabel}</strong>
        <IconButton icon="chevron-right" label="Later usage period" disabled={end >= today} onclick={nextRange} />
        <button class="btn small" disabled={end >= today} onclick={() => end = today}>Latest</button>
        <label class="period-label">Period <select aria-label="Period" bind:value={weeks}><option value={13}>13 weeks</option><option value={26}>26 weeks</option><option value={52}>52 weeks</option></select></label>
      </div>
      <div class="row legend small muted" role="group" aria-label="Daily capsule-step records">
        <span>Capsule-step records:</span>{#each ['No loaded records', '0–4', '5–9', '10–14', '15+'] as label, level}<span class="legend-band"><i style:background={level ? `var(--heat-${level})` : 'var(--plot-grid)'} aria-hidden="true"></i>{label}</span>{/each}
      </div>
      {#if !usageError}<p class="small muted usage-help">Capsules count again at each step. Arrows: day/week; Enter: details; Esc: close.</p>{/if}
      {#if usageBusy}<p class="small muted" role="status">{usagePage ? 'Loading more usage…' : 'Loading usage…'}</p>{/if}
      {#if usageError}<div class="row controls"><p class="error" role="status">{usageError}</p><button class="btn small" onclick={() => void loadUsage(!!usagePage)}>Retry usage</button></div>{/if}
      {#if usagePage?.nextCursor}<div class="row controls"><p class="small muted">Partial history: {usageRows.length} batches loaded.</p><button class="btn small" disabled={usageBusy} onclick={() => void loadUsage(true)}>Load more usage</button></div>{/if}
      {#if legacy}<p class="small muted">Striped days mark batch starts without step counts. Step history is partial: older server records may only show starts.</p>{/if}
    </div>
  {/if}
  {#if listed.length > setPageSize}<nav class="row controls" aria-label="Capsule set pages"><button class="btn small" disabled={currentSetPage===0} onclick={()=>setPage=currentSetPage-1}>Previous sets</button><span class="small muted">{Math.min(currentSetPage*setPageSize+1,listed.length)}–{Math.min((currentSetPage+1)*setPageSize,listed.length)} of {listed.length} loaded sets</span><button class="btn small" disabled={(currentSetPage+1)*setPageSize>=listed.length} onclick={()=>setPage=currentSetPage+1}>Next sets</button></nav>{/if}
  <div class="set-list">
  {#each visibleSets as row (row.id)}
    <article class="set-row" style={palette.style(row.id)} data-set-id={row.id} data-palette={palette.get(row.id).name} aria-label={`${row.name} ${row.code}`}>
      <div class="set-heading">
        <div class="set-name">
          <span class="set-code" aria-hidden="true">{row.code}</span>
          <div><h3 aria-label={`${row.name} ${row.code}`}>{row.name}</h3><p class="small muted">{row.positions} positions<br />{row.active ? 'Active' : 'Archived'}</p></div>
        </div>
        <button class="btn small set-edit" disabled={saving} aria-label={`${timsRights.canEdit(lab, `capsule_set:${row.id}`) ? 'Edit' : 'Open'} capsule set ${row.name} ${row.code}`} onclick={event => edit(row, event.currentTarget)}>{timsRights.canEdit(lab, `capsule_set:${row.id}`) ? 'Edit set' : 'Open set'}</button>
        <p class="small muted usage-summary">{usageSummary(usage.get(row.id), !!usagePage, !!usagePage?.nextCursor || legacy)}</p>
        {#if outbox.pending(`capsule_set:${row.id}`).length}<p class="small muted" role="status">Saved here, not sent yet</p>{/if}
      </div>
      {#key `${lab}:${identity.revision}:${period.start}:${period.end}`}
        <CapsuleUsageHeatmap name={`${row.name} ${row.code}`} pinned={openDay.startsWith(`${row.id}:`) ? openDay.slice(row.id.length + 1) : ''} onpick={date => openDay = date ? `${row.id}:${date}` : ''} start={period.start} end={period.end} {weeks} days={usage.get(row.id)} loaded={!!usagePage} partial={!!usagePage?.nextCursor || legacy} />
      {/key}
    </article>
  {:else}<p class="empty-sets">{busy ? 'Loading capsule sets…' : !page ? 'Capsule sets could not be loaded.' : page.nextCursor ? 'No matching capsule sets in the loaded pages. Load more capsule sets to continue.' : !showArchived && shown.length ? 'No active capsule sets. Show archived sets to see histories or restore a set.' : 'No capsule sets.'}</p>{/each}
  </div>
  {#if error && !saving}<button class="btn" onclick={() => void load()}>Reload capsule sets</button>{/if}
  {#if page?.nextCursor}<button class="btn" disabled={busy} onclick={() => void load(true)}>Load more capsule sets</button>{/if}
  </div>
  <BlankHistory sets={shell.capsuleBlankTarget?.lab===lab&&!shown.some(s=>s.id===shell.capsuleBlankTarget?.set)?[shell.capsuleBlankTarget.record,...shown]:shown} {lab} active={visible} {palette} capsule={shell.capsuleBlankTarget?.lab===lab?shell.capsuleBlankTarget:null} />
</div>
{#if selected || creating}
  <section class="panel stack set-editor" aria-label="Capsule set editor">
    <div class="row"><h3 bind:this={editorHeading} tabindex="-1">{creating ? 'New capsule set' : `${selected?.name} ${selected?.code}`}</h3><button class="btn" type="button" disabled={saving} onclick={close}>Close set</button>{#if selected}<History kind="capsule_set" id={selected.id} />{/if}</div>
    {#if selected && !selected.active}<p class="small muted">Archived. Historical batches and usage are kept. Restore this set to offer it for new batches.</p>{/if}
    <form class="stack" onsubmit={e => { e.preventDefault(); void save(); }}>
      <label>Set name <input required bind:value={name} onblur={() => void suggest()} disabled={!editable || saving} /></label>
      <label>Set code <input required bind:value={code} disabled={!editable || saving} /></label>
      <label>Positions <input type="number" min="1" max="60" step="1" required bind:value={positions} disabled={!editable || saving} /></label>
      {#if creating}<p class="small muted">5 positions per puck for new sets.</p>{/if}
      <CapsuleColorPicker bind:value={color} automatic={selected ? palette.automatic(selected.id) : undefined} disabled={!editable || saving} />
      <label>Set notes <textarea bind:value={notes} disabled={!editable || saving}></textarea></label>
      <button class="btn primary" disabled={!editable || saving || creating && !!onlineOnlyReason()}>{creating ? 'Create capsule set' : 'Save capsule set here'}</button>
    </form>
    {#if selected && editable}<button class="btn" type="button" bind:this={archiveButton} disabled={saving} onclick={() => selected?.active ? archiveConfirm = true : void changeArchive()}>{selected.active ? 'Archive set' : 'Restore set'}</button>{/if}
  </section>
{/if}
{#if archiveConfirm && selected && visible}<Confirm title="Archive capsule set" text={`Archive ${selected.name} ${selected.code}? It will no longer be offered for new batches. Its name, color, historical batch links and usage will be kept. You can restore it from Show archived sets.`} busy={saving} confirm={() => void changeArchive()} cancel={() => void cancelArchive()} />{/if}
{#if confirm && visible}<Confirm title="Add BSU-IGL defaults" text={`Create these missing capsule sets: ${missing.map(d => `${d.name} ${d.code}`).join(', ')}. Existing sets are kept.`} {busy} confirm={() => void seed()} cancel={() => confirm = false} />{/if}
</section>
<style>
  h2,h3,p{margin:0}
  .capsule-sets{flex:1;min-height:0;gap:8px;min-width:0;overflow:hidden;overflow-wrap:anywhere}
  .capsule-content{display:flex;flex-direction:column;flex:1;min-height:0;gap:8px}
  .capsule-content.editing{display:none}
  .usage-area{height:clamp(160px,calc(28.5vh - 18px),230px);flex:none;min-width:0;overflow:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:6px;scrollbar-gutter:stable}
  .usage-area > *{flex:none}
  .set-editor{flex:1;min-height:0;overflow:auto;margin:0}
  .set-editor form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  .set-editor form :global(.color-picker),.set-editor form > label:has(textarea),.set-editor form > p,.set-editor form > button{grid-column:1 / -1}
  .set-editor form > button{justify-self:end}
  .row{flex-wrap:wrap}
  .panel{padding:12px;min-width:0}
  .set-toolbar{justify-content:space-between;align-items:center;gap:10px}
  .set-toolbar h2{margin-bottom:3px}
  .controls{gap:6px;align-items:center}
  .usage-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:8px 10px;margin:0;border:1px solid var(--hairline);border-radius:var(--radius);background:var(--glass)}
  .usage-help{flex-basis:100%;font-size:var(--font-label)}
  .usage-toolbar .error{padding:2px 6px;font-size:var(--font-label)}
  .range{font-size:var(--font-label)}
  .period-label{display:flex;align-items:center;gap:5px;font-size:var(--font-label);color:var(--text-muted)}
  .period-label select{height:var(--control-height);padding:3px 6px;font-size:var(--font-label)}
  .legend{gap:3px;align-items:center}
  .legend span{margin:0 3px}
  .legend-band{display:inline-flex;align-items:center;gap:4px}
  .legend i{width:9px;height:9px;border-radius:2px}
  .set-list{border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--plot-bg);min-width:0}
  .set-row{display:grid;grid-template-columns:155px minmax(0,1fr);align-items:center;gap:4px 12px;padding:8px 12px;min-width:0;border-bottom:1px solid var(--hairline);
    --set-1:light-dark(var(--set-light-1),var(--set-dark-1));--set-2:light-dark(var(--set-light-2),var(--set-dark-2));
    --set-3:light-dark(var(--set-light-3),var(--set-dark-3));--set-4:light-dark(var(--set-light-4),var(--set-dark-4))}
  .set-row:last-child{border-bottom:0}
  .set-heading{display:grid;align-content:center;justify-items:start;gap:5px;min-width:0}
  .usage-summary{font-size:var(--font-label)}
  .set-edit{background:transparent;border-color:transparent;padding:2px 5px;margin-left:32px;font-size:var(--font-label)}
  .set-edit:hover{background:var(--row-hover);border-color:var(--hairline)}
  .empty-sets{padding:12px}
  .set-name{display:flex;min-width:0;align-items:center;gap:9px}
  .set-name h3{font-size:var(--font-label)}
  .set-name p{font-size:var(--font-label);line-height:1.4}
  .set-code{flex:none;display:grid;place-items:center;min-width:28px;min-height:28px;padding:0 4px;color:var(--plot-bg);background:var(--set-4);border-radius:var(--radius-sm);font-size:var(--font-label);font-weight:700}
  .archive-filter{display:flex;align-items:center;gap:6px;font-size:var(--font-label)}
  form label{display:grid;gap:4px}
  form input:not([type=checkbox]),textarea{min-width:0;width:100%}
  @media(max-width:700px){
    .set-editor form{grid-template-columns:minmax(0,1fr)}
    .set-row{grid-template-columns:minmax(0,1fr);gap:5px;padding:8px}
    .set-heading{grid-row:auto;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap}
    .set-edit{margin-left:0}
  }
</style>
