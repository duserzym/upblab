<script lang="ts">
  import Facts from '../ui/Facts.svelte';
  import CommonPbBasis from '../CommonPbBasis.svelte';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { identity } from '../../lib/identity.svelte';
  import { reduction, type ReductionFraction, type Revision, type RevisionKind, type Acquisition, type RunState, type Approval } from '../../lib/tims-reduction-api';
  import { tims, type FractionOut } from '../../lib/tims-api';
  import SampleWeight from './SampleWeight.svelte';
  import { sampleWeightLabel } from '../../lib/tims-sample-weight';
  import type { ListPage } from '../../lib/tims-api';
  import { changedCanonical, revisionDocuments, overviewRevisions, revisionState, personName } from '../../lib/tims-reduction-display';
  import { timsRights } from '../../lib/tims-rights.svelte';
  import { outbox } from '../../lib/outbox.svelte';
  import { formatRunTime } from '../../lib/review-header';
  import ReductionRevision from './ReductionRevision.svelte';
  import StatusChip from '../ui/StatusChip.svelte';
  import ReductionDates from './ReductionDates.svelte';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  let { fraction, lab, onclose }: { fraction: string; lab: string; onclose: () => void } = $props();
  let fractionRecord=$state.raw<FractionOut|null>(null);
  let overview = $state.raw<ReductionFraction | null>(null);
  let runs = $state.raw<Acquisition[]>([]), ratios = $state.raw<Revision[]>([]), dates = $state.raw<Revision[]>([]), approvals = $state.raw<Approval[]>([]);
  let runPage = $state.raw<ListPage<Acquisition> | null>(null), ratioPage = $state.raw<ListPage<Revision> | null>(null), datePage = $state.raw<ListPage<Revision> | null>(null), approvalPage = $state.raw<ListPage<Approval> | null>(null);
  let kind = $state<RevisionKind>('ratio'), chosen = $state(''), other = $state('');
  let selected = $state.raw<Revision | null>(null), compared = $state.raw<Revision | null>(null);
  let parameterText = $state(''), otherParameterText = $state('');
  let error = $state(''), notice = $state(''), loading = $state(false), busy = $state(false), comparing = $state(false);
  let runId = $state(''), runState = $state<RunState>('aborted-or-empty'), linkTarget = $state(''), runNote = $state('');
  let generation = 0, detailGeneration = 0;
  const source = $derived(JSON.stringify([identity.target?.server, identity.account?.id, identity.revision]));
  const revisions = $derived(kind === 'ratio' ? ratios : dates);
  const current = $derived(kind === 'ratio' ? overview?.current_ratio : overview?.current_date);
  const weightEditable = $derived(!!fractionRecord && timsRights.canEdit(fractionRecord.lab_id, `fraction:${fraction}`));
  const editable = $derived(timsRights.canEdit(lab, `reduction:${fraction}`));
  const pending = $derived(outbox.entries.filter(entry => entry.objectKey === `reduction:${fraction}` || runs.some(run => entry.objectKey === `acquisition:${run.id}`)));
  const activeRun = $derived(runs.find(run => run.id === runId));
  const differences = $derived.by(() => {
    if (!selected || !compared) return [];
    const left = new Map(revisionDocuments(selected)), right = new Map(revisionDocuments(compared));
    if (parameterText) left.set('Parameters', parameterText);
    if (otherParameterText) right.set('Parameters', otherParameterText);
    return [...new Set([...left.keys(), ...right.keys()])].flatMap(document => changedCanonical(left.get(document) ?? '{}', right.get(document) ?? '{}').map(change => ({ ...change, document })));
  });
  const context = $derived(JSON.stringify([source, fraction]));
  $effect(() => { void fraction; void source; untrack(() => { detailGeneration++; selected = compared = null; chosen = other = ''; runs = []; ratios = []; dates = []; approvals = []; runPage = ratioPage = datePage = approvalPage = null; overview = null; fractionRecord=null; runId = runNote = linkTarget = notice = ''; busy = comparing = false; void load(); }); });
  onDestroy(() => { generation++; detailGeneration++; });
  onMount(() => outbox.subscribe(entry => {
    if(entry.objectKey===`fraction:${fraction}`){
      const owner=context,gen=generation;
      void tims.fraction(fraction).then(row=>{if(owner===context&&gen===generation)fractionRecord=row;}).catch(e=>{if(owner===context&&gen===generation)error=String(e);});
      return;
    }
    if (entry.objectKey !== `reduction:${fraction}` && !runs.some(run => entry.objectKey === `acquisition:${run.id}`)) return;
    const owner = context;
    void load().then(() => { if (owner === context) notice = error ? 'Saved by UPbDB. Some details could not be refreshed.' : 'Saved by UPbDB.'; });
  }));
  async function load(revalidate = false) {
    const gen = ++generation, owner = context; loading = true; error = '';
    const valid = () => gen === generation && owner === context;
    const results = await Promise.allSettled([
      tims.fraction(fraction).then(row=>{if(valid())fractionRecord=row;}),
      reduction.overview({ fraction_ids: [fraction] }, revalidate).then(page => { if (valid()) overview = page.items[0] ?? null; }),
      reduction.acquisitions(fraction, revalidate).then(page => { if (valid()) { runs = page.items; runPage = page; } }),
      reduction.revisions('ratio', fraction, revalidate).then(page => { if (valid()) { ratios = page.items; ratioPage = page; } }),
      reduction.revisions('date', fraction, revalidate).then(page => { if (valid()) { dates = page.items; datePage = page; } }),
      reduction.approvals(fraction, revalidate).then(page => { if (valid()) { approvals = page.items; approvalPage = page; } }),
    ]);
    if (valid()) { error = results.filter(result => result.status === 'rejected').map(result => String(result.reason)).join('. '); loading = false; }
  }
  async function more(which: 'runs' | 'ratio' | 'date' | 'approvals') {
    const gen = generation, owner = context; busy = true; error = '';
    try {
      const page = which === 'runs' ? runPage : which === 'ratio' ? ratioPage : which === 'date' ? datePage : approvalPage;
      const next = await page?.more(); if (!next || gen !== generation || owner !== context) return;
      if (which === 'runs') { runs = [...runs, ...next.items as Acquisition[]]; runPage = next as ListPage<Acquisition>; }
      else if (which === 'ratio') { ratios = [...ratios, ...next.items as Revision[]]; ratioPage = next as ListPage<Revision>; }
      else if (which === 'date') { dates = [...dates, ...next.items as Revision[]]; datePage = next as ListPage<Revision>; }
      else { approvals = [...approvals, ...next.items as Approval[]]; approvalPage = next as ListPage<Approval>; }
    } catch (e) { if (gen === generation && owner === context) error = String(e); } finally { if (gen === generation && owner === context) busy = false; }
  }
  async function inspect() {
    const gen = ++detailGeneration, owner = context; comparing = true; error = ''; selected = compared = null; parameterText = otherParameterText = '';
    try {
      const payload = await Promise.all([chosen ? reduction.revision(kind, chosen) : null, other ? reduction.revision(kind, other) : null]);
      const parameters = await Promise.all(payload.map(row => row?.parameters_id ? reduction.parameters(row.parameters_id) : null));
      if (gen !== detailGeneration || owner !== context) return;
      [selected, compared] = payload; parameterText = parameters[0]?.canonical_json ?? ''; otherParameterText = parameters[1]?.canonical_json ?? '';
    } catch (e) { if (gen === detailGeneration && owner === context) error = String(e); } finally { if (gen === detailGeneration && owner === context) comparing = false; }
  }
  async function action(task: () => Promise<unknown>) {
    const owner = context; busy = true; error = ''; notice = '';
    try { await task(); }
    catch (e) { if (owner === context) error = String(e); } finally { if (owner === context) busy = false; }
  }
</script>
<section class="panel stack detail" aria-label="Fraction reduction detail" data-testid="reduction-detail">
  <header class="row"><h3>{overview?.name ?? 'Fraction'} reduction history</h3><button class="btn small" onclick={onclose}>Close fraction</button><button class="btn small" disabled={loading} onclick={() => void load(true)}>Refresh</button></header>
  <p class="small muted">Fraction: {fraction}. Revisions are immutable. Make current records your approval of the fixed hash.</p>
  {#if loading}<p role="status">Loading fraction reduction…</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#each pending as entry (entry.id)}<div class="panel stack small"><p><Facts values={{Status: entry.stopped ? 'Needs reconciliation' : 'Saved here, not sent yet', Detail: entry.lastError ?? entry.path}} /></p>{#if entry.stopped}<p>Refresh the server state, discard this saved request, then explicitly review and submit the change again. The old expected value will never be replaced automatically.</p><button class="btn" onclick={() => void action(async () => { await outbox.discard(entry.id); overview = null; await load(true); })}>Discard saved request and refresh</button>{/if}</div>{/each}
  {#if overview}<section class="stack" aria-label="Current and latest revisions"><h4>Ratios ({overview.ratio_revision_count} revisions)</h4>{#each overviewRevisions(overview.current_ratio, overview.latest_ratio) as revision}<ReductionRevision {revision} />{:else}<StatusChip text="None" />{/each}<h4>Dates ({overview.date_revision_count} revisions)</h4>{#each overviewRevisions(overview.current_date, overview.latest_date) as revision}<ReductionRevision {revision} /><ReductionDates date={revision} stale={revision.is_stale} ratios />{:else}<StatusChip text="None" />{/each}</section>{/if}
  <section aria-label="Reduction sample weight">{#if fractionRecord}<SampleWeight fractions={[fractionRecord]} editable={weightEditable} />{:else}<p class="small">Sample weight: {sampleWeightLabel(overview)}</p>{/if}</section>
  <h4>Runs and evidence files</h4>
  {#each runs as run (run.id)}<article class="panel stack small"><p><Facts values={{Element: run.element, Run: run.run_name, State: run.state, Acquired: formatRunTime(run.acquired_at), Instrument: run.instrument}} /></p>{#if run.note}<p>{run.note}</p>{/if}
    {#each run.files as file (file.id)}<div class="file"><strong>{file.original_name}</strong> <Facts values={{Kind: file.kind, Bytes: file.size_bytes, Files: file.kind === 'raw' ? file.file_count : null}} /><code>SHA-256 {file.sha256}</code></div>{:else}<p class="muted">No files attached</p>{/each}
  </article>{:else}<p class="muted">No runs attached.</p>{/each}
  {#if runPage?.nextCursor}<button class="btn" disabled={busy} onclick={() => void more('runs')}>Load more runs</button>{/if}
  {#if editable && runs.length}<details><summary>Change run state or explicit link</summary><form class="stack" onsubmit={event => { event.preventDefault(); if (activeRun) void action(() => reduction.state(activeRun, runState, runNote)); }}>
    <label>Run <select bind:value={runId} onchange={() => { linkTarget = runs.find(run => run.id === runId)?.fraction_id ?? ''; }} required><option value="">Choose run</option>{#each runs as run}<option value={run.id}>Element: {run.element}. Run: {run.run_name}</option>{/each}</select></label>
    <label>State <select bind:value={runState}><option value="usable">Usable</option><option value="aborted-or-empty">Aborted or empty</option><option value="superseded">Superseded</option></select></label>
    <label>Note <textarea bind:value={runNote} required maxlength={20000}></textarea></label><button class="btn" disabled={busy || !activeRun || pending.some(entry => entry.objectKey === `acquisition:${runId}`)}>Save run state</button>
    <label>Explicit fraction UUID (empty to unlink)<input bind:value={linkTarget} pattern="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" /></label>
    <button class="btn" type="button" disabled={busy || !activeRun || !runNote.trim() || pending.some(entry => entry.objectKey === `acquisition:${runId}`)} onclick={() => { if (activeRun && (!linkTarget || /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(linkTarget))) void action(() => reduction.link(activeRun, linkTarget || null, runNote)); }}>Save explicit run link</button>
  </form></details>{/if}
  <h4>Revision history</h4>
  <SegmentedControl label="Revision kind" value={kind} options={[{ value: 'ratio', label: 'Ratios' }, { value: 'date', label: 'Dates' }]} onchange={value => { kind = value as RevisionKind; detailGeneration++; chosen = other = ''; selected = compared = null; }} />
  {#each revisions as row (row.id)}<article class="panel stack small"><p><Facts values={{State: revisionState(row).text, Ratio: row.is_stale ? 'Stale' : null, Created: formatRunTime(row.created_at), Person: personName(row.created_by_name)}} /></p><p><Facts values={{Engine: row.engine_version, App: row.app_version, Parent: row.parent_id ?? 'Root'}} /></p>{#each row.warnings as warning}<p class="warning">{warning}</p>{/each}<code>{row.id}</code></article>{:else}<p class="muted">No {kind} revisions.</p>{/each}
  {#if (kind === 'ratio' ? ratioPage : datePage)?.nextCursor}<button class="btn" disabled={busy} onclick={() => void more(kind)}>Load more {kind} revisions</button>{/if}
  <div class="row selectors"><label>Inspect revision<select aria-label="Inspect revision" bind:value={chosen} onchange={() => void inspect()}><option value="">Choose revision</option>{#each revisions as row}<option value={row.id}>State: {revisionState(row).text}. Created: {formatRunTime(row.created_at)}. Person: {personName(row.created_by_name)}</option>{/each}</select></label><label>Compare with<select aria-label="Compare revision" bind:value={other} onchange={() => void inspect()}><option value="">No comparison</option>{#each revisions as row}<option value={row.id}>State: {revisionState(row).text}. Created: {formatRunTime(row.created_at)}. Person: {personName(row.created_by_name)}</option>{/each}</select></label></div>
  {#if comparing}<p role="status">Loading immutable revision details…</p>{/if}
  {#if selected}<CommonPbBasis stored={selected.settings_canonical_json} /><section class="stack" aria-label="Inspected revision"><p class="small">Hash <code>{selected.revision_hash}</code></p>
    {#if kind === 'date'}<ReductionDates date={selected} ratios />{/if}
    {#if selected.id !== current?.id}<button class="btn primary" disabled={!editable || busy || loading || comparing || pending.some(entry => entry.objectKey === `reduction:${fraction}`) || !overview || kind === 'date' && (selected.is_stale || selected.ratio_revision_id !== overview?.current_ratio?.id)} onclick={() => void action(() => reduction.makeCurrent(lab, fraction, kind, selected!, current?.id ?? null))}>Make current</button>{/if}
    {#if kind === 'date' && (selected.is_stale || selected.ratio_revision_id !== overview?.current_ratio?.id)}<p class="warning">This date uses a noncurrent ratio and cannot be made current. Calculate a new date revision.</p>{/if}
    {#if compared}<CommonPbBasis stored={compared.settings_canonical_json} /><section class="stack" aria-label="Revision comparison"><h4>Changed parameters, ratios and dates</h4><p class="small"><Facts values={{Engine: `${selected.engine_version} → ${compared.engine_version}`, Parent: `${selected.parent_id ?? 'Root'} → ${compared.parent_id ?? 'Root'}`}} /></p>{#each differences as change}<div class="change small"><strong>{change.document} {change.key}</strong><code>{change.before}</code><code>→ {change.after}</code></div>{:else}<p>No changes in the stored documents.</p>{/each}</section>{/if}
    {#each revisionDocuments(selected) as [label, text]}<details><summary>{label} (original canonical JSON)</summary><pre>{text}</pre></details>{/each}
    {#if parameterText}<details><summary>Parameters (original canonical JSON)</summary><pre>{parameterText}</pre></details>{/if}
  </section>{/if}
  <h4>Approval history</h4>{#each approvals as approval (approval.id)}<p class="small"><Facts values={{Kind: approval.kind, Date: formatRunTime(approval.created_at), Reviewer: personName(approval.reviewer_name ?? approval.created_by_name), Revision: `${approval.previous_id ?? 'None'} → ${approval.revision_id}`}} /><code>{approval.revision_hash}</code></p>{:else}<p class="muted">No recorded approvals.</p>{/each}
  {#if approvalPage?.nextCursor}<button class="btn" disabled={busy} onclick={() => void more('approvals')}>Load more approvals</button>{/if}
</section>
<style>.detail{min-width:0;padding:10px;overflow-wrap:anywhere}h3,h4,p{margin:0}.row{flex-wrap:wrap;gap:6px}.panel{padding:6px}.file{padding:3px 0}code{display:block;white-space:normal;overflow-wrap:anywhere;font-size:var(--font-label)}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto;font-size:var(--font-label)}label{display:grid;gap:4px;min-width:0}.selectors>label{flex:1 1 250px}select,input,textarea{min-width:0;width:100%;max-width:100%}.warning{color:var(--warning)}.change{border-bottom:1px solid var(--hairline);padding:3px 0}form{margin-top:6px}</style>
