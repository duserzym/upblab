<script lang="ts">
  import Facts from '../ui/Facts.svelte';
  import { displayDate } from '../../lib/display-date';
  import Reduction from './Reduction.svelte';
  import StatusChip from '../ui/StatusChip.svelte';
  import OperatorName from './OperatorName.svelte';
  import { untrack, onMount, onDestroy } from 'svelte';
  import { identity } from '../../lib/identity.svelte';
  import { timsRights } from '../../lib/tims-rights.svelte';
  import { tims, read, statusWords, parameterSummary, type BatchDetail, type RecipeOut, type FractionOut, type SourceOut, type StepOut, type SpikeAddition, type CapsuleReadiness } from '../../lib/tims-api';
  import { outbox, onlineOnlyReason, type OutboxEntry } from '../../lib/outbox.svelte';
  import { overlayBatch, batchAffected } from '../../lib/tims-overlay';
  import { batchGeometry, OnlineAction, ReplyScope, mountElements } from '../../lib/tims-requests';
  import { type MountGeometry } from '../../lib/tims-geometry';
  import { reorder, effectiveParameters, type MethodCode, withDefaults } from '../../lib/tims-model';
  import { oversight, READ_ONLY_REASON } from '../../lib/oversight.svelte';
  import { spikingSessionId, spikingSessionLink } from '../../lib/tims-spiking';
  import { capsulePreparations, readCapsulePreparation, type CapsulePreparation } from '../../lib/tims-capsule-intake';
  import { apps, editInAtlas } from '../../lib/apps.svelte';
  import { grainImages } from '../../lib/tims-grain-image-cache';
  import { revisionChanged, type MountRevision } from '../../lib/tims-refine';
  import { sourceGeometry, sourceNames } from '../../lib/tims-geometry';
  import FractionEditor from './FractionEditor.svelte';
  import AtlasPicker from './AtlasPicker.svelte';
  import SampleCapsule from './SampleCapsule.svelte';
  import PuckSet from './PuckSet.svelte';
  import GroupEditor from './GroupEditor.svelte';
  import { emptySelection, selectCapsule, selectAll, selectPuck, type Selection, type UndoEdit, type BulkInput, type BulkResult } from '../../lib/tims-group';
  import StepEditor from './StepEditor.svelte';
  import ParameterFields from './ParameterFields.svelte';
  import History from './History.svelte';
  import { batchReadiness, nextIncomplete, timsError } from '../../lib/tims-readiness';
  import { loadGuidedStep, saveGuidedStep, type GuidedStep } from '../../lib/tims-guidance';
  import { WriteError } from '../../lib/oversight.svelte';
  import { stableScroll } from '../../lib/tims-scroll';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import Stepper from '../ui/Stepper.svelte';
  import MetaChip from '../ui/MetaChip.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import Icon from '../ui/Icon.svelte';
  import { formatCalendarDate } from '../../lib/calendar-date';
  import { batchHeaderSteps, recipeHeaderMeta } from '../../lib/tims-header';
  let { id, initialStep = null, methods, recipes, labName, onback, onlab }: { id: string; initialStep?: string | null; methods: MethodCode[]; recipes: RecipeOut[]; labName: string; onback: () => void; onlab: (lab: string) => void } = $props();
  let base = $state.raw<BatchDetail | null>(null), geometry = $state.raw<Record<string, MountGeometry>>({}), error = $state(''), geometryError = $state(''), busy = $state(false);
  let delivered = $state.raw<OutboxEntry[]>([]);
  const views = [
    { value: 'Capsules', label: 'Capsules' },
    { value: 'Batch steps', label: 'Steps', ariaLabel: 'Batch steps', title: 'Batch steps' },
    { value: 'Step × capsule matrix', label: 'Matrix', ariaLabel: 'Step × capsule matrix', title: 'Step × capsule matrix' },
    { value: 'Reduction', label: 'Reduction' },
  ];
  let guided = $state<GuidedStep>(0), completionBusy = $state(false);
  let refused = $state.raw<CapsuleReadiness[]>([]);
  const viewer = () => ({ server: identity.target?.server ?? '', account: identity.account?.id ?? identity.account?.username ?? '' });
  let view = $state('Capsules');
  let selection = $state.raw<Selection>(emptySelection()), undo = $state.raw<UndoEdit | null>(null);
  let selectedStep = $state(''), batchStep = $state(''), selected = $state<number | null>(null);
  let picking = $state(false), pickerOpened = $state(false), imported = $state(''), editing = $state(false), started = $state(''), operator = $state(''), operatorAccount = $state(false), notes = $state('');
  let replacing = $state.raw<SourceOut>();
  let groupRefresh = $state(0);
  let refreshRevision = $state(0), refineNote = $state('');
  const pendingRefines = new Map<string, { revision: MountRevision; until: number }>();
  let checkingRefines = false;
  let manualPreparation = $state<CapsulePreparation | null>(null);
  let add = $state(false), method = $state(''), parameters = $state.raw<Record<string, unknown>>({});
  let generation = 0, geometryGeneration = 0;
  const creation = new OnlineAction<unknown>();
  const extraSpikeStep = new OnlineAction<StepOut>();
  const replies = new ReplyScope(() => id);
  let formGeneration = 0;
  let destroyed = false;
  onDestroy(() => { destroyed = true; replies.invalidate(); });
  const batch = $derived(base ? overlayBatch(base, [...delivered, ...outbox.entries]).batch : null);
  const capsuleOrder = $derived(Array.from({ length: batch?.capsule_set.positions ?? 0 }, (_, i) => i + 1));
  const selectedFractions = $derived(batch?.fractions.filter(f => selection.positions.includes(f.capsule_number!)).sort((a,b) => a.capsule_number! - b.capsule_number!) ?? []);
  const editable = $derived(!!batch && !batch.completed_at && timsRights.canEdit(batch.lab_id, `batch:${batch.id}`));
  const readiness = $derived(batch ? batchReadiness(batch) : null);
  const headerSteps = $derived(batch && readiness ? batchHeaderSteps(batch, readiness, guided) : []);
  const recipeMeta = $derived(batch ? recipeHeaderMeta(batch, recipes) : { text: 'No recipe' });
  const capsuleReady = $derived(readiness?.capsules.find(c => c.capsule_number === selected));
  const fraction = $derived(selected === null ? undefined : batch?.fractions.find(f => f.id === batch?.capsule_map[String(selected)]));
  const preparation = $derived(fraction ? readCapsulePreparation(fraction.notes).preparation : null);
  const defaultMineral = $derived(recipes.find(recipe => recipe.id === batch?.recipe_id)?.mineral ?? 'zircon');
  const label = $derived(selected === null || !batch ? '' : batch.capsule_set.capsule_labels[selected - 1] ?? batch.capsule_set.code + selected);
  const weightEditable = $derived(!!batch && timsRights.canEdit(batch.lab_id, `batch:${batch.id}`));
  const fractionWeightEditable = $derived(weightEditable && !!fraction && timsRights.canEdit(fraction.lab_id, `fraction:${fraction.id}`));
  const fractionEditable = $derived(editable && (!fraction || timsRights.canEdit(fraction.lab_id, `fraction:${fraction.id}`)));
  const visibleSteps = $derived(batch?.steps.filter(s => spikingSessionId(s) === s.id || !batch?.steps.some(root => root.id === spikingSessionId(s))) ?? []);
  const currentStep = $derived(visibleSteps.find(s => s.id === batchStep) ?? visibleSteps[0]);
  const currentStepIndex = $derived(batch?.steps.findIndex(s => s.id === currentStep?.id) ?? -1);
  const currentCapsuleStep = $derived(batch?.steps.find(s => s.id === selectedStep));
  const selectedMethod = $derived(methods.find(m => m.code === method));
  const source = () => `${identity.target?.server}:${identity.revision}`;
  $effect(() => { void id; void identity.revision; void identity.target?.server; untrack(() => { guided = loadGuidedStep(viewer(), id); refused = []; generation++; geometryGeneration++; base = null; selection = emptySelection(); undo = null; delivered = []; geometry = {}; selected = null; picking = false; pickerOpened = false; manualPreparation = null; replacing = undefined; pendingRefines.clear(); refineNote = ''; imported = ''; editing = false; add = false; void load(true); }); });
  onMount(() => {
    const unsubscribe = outbox.subscribe(entry => {
      if (!base || !batchAffected(base, entry.objectKey)) return;
      if (entry.path.endsWith('/spike') || base.steps.some(s => s.method_code === 'SP-TIMS-SPIKE' && entry.path.endsWith(`/steps/${s.id}`))) {
        // Keep the current reading visible until the server's batch reply includes it.
        delivered = [...delivered, entry];
      }
      void load();
    });
    const check = () => void checkRefines();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 20_000);
    return () => { clearInterval(timer); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); generation++; geometryGeneration++; unsubscribe(); };
  });
  async function load(outlines = false, revalidateGeometry = false) {
    if (destroyed) return;
    const gen = ++generation, owner = source(), current = replies.capture(); busy = true; error = '';
    try {
      const result = await tims.batch(id); if (gen !== generation || !current()) return; base = result; groupRefresh++; delivered = []; if (result.readiness) refused = []; onlab(result.lab_id);
      if (outlines) {
        loadGeometry(result, revalidateGeometry);
        const requestedStep = result.steps.find(step => step.id === initialStep);
        if (requestedStep) {
          guided = 3; batchStep = spikingSessionId(requestedStep); selectedStep = requestedStep.id; view = 'Batch steps';
        }
      }
    } catch (e) { if (gen === generation && owner === source() && current()) error = String(e); } finally { if (gen === generation && current()) busy = false; }
  }
  function loadGeometry(result: BatchDetail, revalidate = false) {
    const gen = ++geometryGeneration, current = replies.capture();
    geometryError = '';
    void batchGeometry(result, (mount, value) => {
      if (gen === geometryGeneration && current()) geometry = { ...geometry, [mount]: value };
    }, error => {
      if (gen === geometryGeneration && current()) geometryError = String(error);
    }, revalidate);
  }

  function choose(position: number, step = '') {
    selection = { positions: [position], anchor: position };
    selected = position;
    selectedStep = step || (guided === 2 ? batch?.steps.find(s => s.method_code === 'SP-TIMS-SPIKE')?.id ?? '' : guided === 3 ? batch?.steps.find(s => s.method_code !== 'SP-TIMS-SPIKE')?.id ?? '' : '');
    imported = '';
    manualPreparation = null;
    replacing = undefined;
    const next = batch?.fractions.find(f => f.id === batch?.capsule_map[String(position)]);
    picking = !selectedStep && editable && (!next || !readCapsulePreparation(next.notes).preparation);
    if (picking) pickerOpened = true;
    view = 'Capsules';
  }

  function selectGroup(next: Selection) {
    const position = next.positions.at(-1) ?? null;
    if (next.positions.length === 1 && position !== null) choose(position);
    else { selected = position; picking = false; replacing = undefined; }
    selection = next;
  }
  function gesture(position: number, kind: 'one' | 'toggle' | 'range') {
    if (kind === 'one' && selection.positions.length === 1 && selected === position) return;
    if (kind === 'one') { choose(position, currentCapsuleStep?.method_code === 'SP-TIMS-SPIKE' ? spikingSessionId(currentCapsuleStep) : ''); return; }
    selectGroup(selectCapsule(selection, position, capsuleOrder, kind));
  }
  function beginGroup() {
    const gen = ++generation, current = replies.capture();
    busy = false;
    return () => gen === generation && current();
  }
  function groupResult(input: BulkInput, result: BulkResult) {
    if (result.batch.id !== id) return;
    generation++; base = result.batch; delivered = []; busy = false; undo = { input, result };
  }

  function guide(index: GuidedStep) {
    guided = index; saveGuidedStep(viewer(), id, index);
    if (index === 1 || index === 2 || index === 3) choose(selected ?? 1, '');
    if (index === 3) view = 'Batch steps';
    if (index === 4) { picking = false; view = 'Capsules'; }
  }
  function incomplete() {
    if (!readiness) return;
    const next = nextIncomplete(readiness, selected, guided === 1 ? 'grain' : guided === 2 ? 'spike' : 'complete', batch?.capsule_set.positions ?? 0);
    if (next !== null) choose(next);
  }
  function acceptSpike(row: SpikeAddition) {
    if (!base || !base.fractions.some(f => f.id === row.fraction_id)) return;
    base = { ...base, readiness: undefined, spikes: [...base.spikes.filter(s => s.id !== row.id && !(s.fraction_id === row.fraction_id && s.step_id === row.step_id)), row] };
    refused = [];
    // One revalidation after an explicit save; no per-capsule reads.
    void load();
  }
  async function complete(reopen = false) {
    if (!batch || completionBusy) return;
    const current = replies.capture(); completionBusy = true; error = ''; refused = [];
    try { await (reopen ? tims.reopenBatch(id) : tims.completeBatch(id)).send(); if (current()) await load(); }
    catch (e) {
      if (current()) {
        error = e instanceof WriteError && e.status === 404 ? 'This server does not support batch completion yet.' : timsError(e);
        if (e instanceof WriteError && e.code === 'batch_incomplete') {
          const body = e.body as { capsules?: CapsuleReadiness[]; readiness?: { capsules: CapsuleReadiness[] }; missing?: CapsuleReadiness[] };
          refused = body.readiness?.capsules ?? body.capsules ?? body.missing ?? [];
        }
      }
    } finally { if (current()) completionBusy = false; }
  }

  function acceptFraction(value: FractionOut) {
    if (destroyed || !base || value.batch_id !== base.id || value.capsule_number === null) return;
    generation++;
    busy = false;
    const position = value.capsule_number;
    base = {
      ...base, readiness: undefined,
      fractions: [...base.fractions.filter(f => f.id !== value.id), value],
      capsule_map: { ...base.capsule_map, [position]: value.id },
    };
    if (value.sources.some(source => !source.retired_at && source.mount_id)) loadGeometry(base);
    if (selected === position) {
      const kind = readCapsulePreparation(value.notes).preparation;
      const capsule = value.capsule_label ?? label;
      imported = kind === 'lab-blank' ? `${capsule} is ready for blank chemistry.` : `Loaded ${value.name} into ${capsule}.`;
      if (kind === 'lab-blank' && currentCapsuleStep?.method_code !== 'SP-TIMS-SPIKE') {
        selectedStep = base.steps.find(step => step.method_code === 'SP-TIMS-SPIKE' && spikingSessionId(step) === step.id)?.id ?? '';
      }
      picking = false;
      manualPreparation = null;
    }
  }

  function acceptSource(id: string, source: SourceOut) {
    if (destroyed || !base) return;
    const target = base.fractions.find(f => f.id === id);
    if (!target) return;
    generation++;
    busy = false;
    const updated = { ...target, sources: [...target.sources.filter(s => s.id !== source.id), source] };
    base = { ...base, readiness: undefined, fractions: base.fractions.map(f => f.id === id ? updated : f) };
    loadGeometry(base);
    if (target.capsule_number === selected) {
      imported = 'Grain source linked.';
      picking = false;
    }
  }

  function openPicker() {
    if (guided === 4) { guided = 1; saveGuidedStep(viewer(), id, 1); }
    picking = true; pickerOpened = true; view = 'Capsules';
  }

  function startReplacement(source: SourceOut) {
    const names = sourceNames(source, source.mount_id ? geometry[source.mount_id] : undefined);
    replacing = { ...source, grain_label: String(names.grain), spot_label: names.spot };
    openPicker();
  }

  async function acceptReplacement(value: FractionOut) {
    if (destroyed || !base || value.batch_id !== base.id) return;
    const position = selected;
    acceptFraction(value);
    if (selected === value.capsule_number) { replacing = undefined; imported = 'Grain replaced.'; }
    await load(true);
    if (selected === position && selected === value.capsule_number) picking = true;
  }

  async function refine(source: SourceOut) {
    if (!source.mount_id) return;
    const current = replies.capture();
    const mountId = source.mount_id;
    try {
      const metadata = await read<MountRevision & { atlas?: { project_id: string } | null }>(`/v1/mounts/${encodeURIComponent(mountId)}`);
      if (!current()) return;
      const mount = geometry[mountId], elements = sourceGeometry(source, mount);
      const spot = source.atlas_spot_id ?? elements.spot?.atlas_spot_id ?? elements.spot?.id;
      const grain = source.atlas_grain_id ?? elements.grain?.atlas_grain_id ?? elements.grain?.id;
      const project = metadata.atlas?.project_id ?? mount?.current_project_uuid;
      if (!project || !spot && !grain) throw new Error('No GrainAtlas project or grain is available for this source.');
      pendingRefines.set(mountId, { revision: metadata, until: Date.now() + 10 * 60_000 });
      refineNote = '';
      await editInAtlas({ project, mount: mountId, ...(spot ? { spot } : { grain }) }, 'tims');
      if (current() && (apps.atlas?.state === 'failed' || apps.atlas?.state === 'missing')) {
        pendingRefines.delete(mountId); error = apps.atlas.message;
      }
    } catch (e) { if (current()) error = String(e); }
  }
  async function checkRefines() {
    for (const [id, pending] of pendingRefines) if (Date.now() >= pending.until) pendingRefines.delete(id);
    if (checkingRefines || document.visibilityState !== 'visible' || !pendingRefines.size) return;
    const current = replies.capture(); checkingRefines = true;
    let changed = false;
    try {
      await Promise.all([...pendingRefines].map(async ([mount, pending]) => {
        try {
          const latest = await read<MountRevision>(`/v1/mounts/${encodeURIComponent(mount)}`);
          if (!current() || pendingRefines.get(mount) !== pending || Date.now() >= pending.until) return;
          if (revisionChanged(pending.revision, latest)) {
            grainImages.invalidateMount(mount);
            const snapshot = await mountElements(mount, true);
            if (!current() || pendingRefines.get(mount) !== pending) return;
            geometry = { ...geometry, [mount]: snapshot };
            pending.revision = latest;
            refreshRevision++;
            changed = true;
            refineNote = 'Updated from GrainAtlas';
          }
        } catch (e) { if (current()) error = String(e); }
      }));
      if (changed && current()) await load();
    } finally { checkingRefines = false; }
  }

  async function run(action: () => Promise<unknown>, success?: () => void) {
    const current = replies.capture(() => [formGeneration, editing, add, started, operator, operatorAccount, notes, method, parameters]);
    error = ''; try { await action(); if (current()) success?.(); } catch (e) { if (current()) error = String(e); }
  }
  async function createStep() {
    if (!selectedMethod) return;
    await run(() => creation.send(`/v1/tims/batches/${encodeURIComponent(id)}/steps`, 'POST', { method_code: method, parameters }, `batch:${id}`), () => {
      add = false;
      void load().then(() => { batchStep = batch?.steps.at(-1)?.id ?? ''; });
    });
  }

  async function ensureSpikeStep() {
    const current = replies.capture();
    await run(async () => {
      const row = await extraSpikeStep.send(`/v1/tims/batches/${encodeURIComponent(id)}/steps`, 'POST', { method_code: 'SP-TIMS-SPIKE', parameters: {} }, `batch:${id}`);
      if (current() && base) { base = { ...base, steps: [...base.steps, row] }; selectedStep = row.id; }
    });
  }

  async function createSpikeStep(session: StepOut) {
    const current = replies.capture();
    const created = await extraSpikeStep.send(`/v1/tims/batches/${encodeURIComponent(id)}/steps`, 'POST', {
      method_code: session.method_code, parameters: session.parameters, performed_on: session.performed_on, notes: spikingSessionLink(session.id),
    }, `batch:${id}`);
    if (current() && base) {
      base = { ...base, steps: [...base.steps.filter(s => s.id !== created.id), created] };
      if (busy) void load();
    }
    return created;
  }

  function moveStep(index: number, direction: number) {
    if (!batch) return;
    const destination = batch.steps.indexOf(visibleSteps[visibleSteps.indexOf(batch.steps[index]) + direction]);
    if (destination < 0) return;
    void run(() => tims.orderSteps(id, reorder(batch!.steps, index, destination - index).map(s => s.id)));
  }
</script>

<section class="stack batch" aria-label="Chemistry batch">
  <p class="batch-status small" class:error={!!error} role="status">{error || (batch?.completed_at ? `Completed: ${displayDate(batch.completed_at)}. Analyst: ${batch.completed_by_name ?? 'Not supplied'}.` : '')}</p>
  {#if !batch}
    <button type="button" class="breadcrumb" aria-label="Back to batches" onclick={onback}><Icon kind="chevron-left" />Batches</button>
    <p>{busy ? 'Loading batch…' : 'Batch unavailable.'}</p>
  {:else}
    <header class="panel stack" use:stableScroll>
      <div class="row heading" data-design-header="batch">
        <button type="button" class="breadcrumb" aria-label="Back to batches" onclick={onback}><Icon kind="chevron-left" />Batches</button>
        <div class="batch-facts">
          <h2 title={`${batch.capsule_set.name} (${batch.capsule_set.code})`}>{batch.capsule_set.name} ({batch.capsule_set.code})</h2>
          <time class="small muted" datetime={batch.started_on} title={batch.started_on}>{formatCalendarDate(batch.started_on)}</time>
          <div class="metadata"><span class="operator-meta"><OperatorName {batch} chip /></span>
            <span class="recipe-meta"><MetaChip text={recipeMeta.text} icon="flask" info={recipeMeta.info} infoLabel="About the recipe name" /></span>
            {#if labName}<span class="lab-meta"><MetaChip text={labName} icon="building" /></span>{/if}
          </div>
        </div>
        <div class="row batch-actions">
          <SegmentedControl options={views} bind:value={view} label="Batch views" size="small" />
          <IconButton icon="refresh" label="Refresh batch" onclick={() => void load(true, true)} disabled={busy} />
          <IconButton icon="edit" label={editing ? 'Cancel edit' : 'Edit batch'} disabled={!editable} onclick={() => {
            if (!batch) return;
            formGeneration++;
            started = batch.started_on;
            operator = batch.operator_name;
            operatorAccount = batch.operator_id === identity.account?.id;
            notes = batch.notes;
            editing = !editing;
          }} />
          <History kind="batch" {id} iconOnly />
        </div>
      </div>

      {#if batch.notes && !editing}<p class="small">{batch.notes}</p>{/if}
      {#if outbox.entries.some(e => batch && batchAffected(batch, e.objectKey))}<p class="small" role="status">Saved here, not sent yet</p>{/if}
      {#if !editable}
      {@const editReason = oversight.viewAs ? READ_ONLY_REASON : timsRights.recordReason(`batch:${id}`) || (batch.completed_at && timsRights.canEdit(batch.lab_id) ? 'Reopen this completed batch for chemistry or other edits. Sample weight remains editable with lab permission.' : '')}
      {#if editReason}<p class="small muted">{editReason}</p>{/if}
      {/if}
      {#if editing}
        <form class="stack" onsubmit={e => {
          e.preventDefault();
          void run(() => tims.patchBatch(id, { started_on: started, operator_id: operatorAccount ? identity.account!.id : null, operator_name: operatorAccount ? identity.account?.display_name || identity.account?.username || '' : operator, notes }), () => editing = false);
        }}>
          <label>Started date <input type="date" required bind:value={started} disabled={!editable} /></label>
          <label class="check"><input type="checkbox" bind:checked={operatorAccount} disabled={!editable} /> Use my account as operator</label>
          <label>Operator name <input bind:value={operator} disabled={!editable || operatorAccount} /></label>
          <label>Batch notes <textarea rows="3" bind:value={notes} disabled={!editable}></textarea></label>
          <button class="btn primary" disabled={!editable}>Save batch here</button>
        </form>
      {/if}
    </header>

    {#if view !== 'Reduction'}
    <Stepper steps={headerSteps} label="Batch setup steps" onselect={index => guide(index as GuidedStep)}>
      {#snippet trailing()}
        <div class="guide-actions">
          <button type="button" disabled={guided === 0} onclick={() => guide((guided - 1) as GuidedStep)}>Back</button>
          <button type="button" class="next-incomplete" onclick={incomplete}>Next incomplete</button>
        </div>
      {/snippet}
    </Stepper>
    {/if}

    {#if view === 'Reduction'}
      <Reduction batch={id} lab={batch.lab_id} fractions={batch.fractions} />
    {:else}
    <div class="bench">
        <section class="panel stack board" aria-label="Capsule grid" use:stableScroll>
          <div class="row heading">
            <h3>Capsule pucks</h3>
            <span class="small muted selection-count" aria-live="polite">{selection.positions.length} capsules selected</span>
          </div>
          <div class="selection-actions" role="group" aria-label="Capsule selection">
            <IconButton size="small" icon="lanes" label="Select puck" disabled={selected === null} onclick={() => selectGroup(selectPuck(selected!, batch!.capsule_set.positions_per_puck, capsuleOrder.filter(n => !!batch!.capsule_map[String(n)])))} />
            <IconButton size="small" icon="check" label="Select all" onclick={() => selectGroup(selectAll(capsuleOrder.filter(n => !!batch!.capsule_map[String(n)])))} />
            <IconButton size="small" icon="close" label="Clear selection" disabled={!selection.positions.length} onclick={() => selectGroup(emptySelection())} />
            <span class="small muted" title="Cmd/Ctrl-click toggles; Shift-click selects a range; Space toggles; Shift+arrows extend; Esc clears">Multi-select</span>
          </div>
          <PuckSet compact {batch} {geometry} {geometryError} {selected} selection={selection.positions} ongesture={gesture} onselect={choose} />
          <div class="row legend small muted"><span><i></i> Assigned</span><span><i class="empty"></i> Empty</span>{#if batch.capsule_set.positions_per_puck === 5}<span>Clockwise from front left</span>{/if}</div>
          <p class="board-status small muted" class:error={!!geometryError} class:quiet={!geometryError && selected !== null}
            title={geometryError ? `Grain outlines unavailable: ${geometryError}` : 'Select a capsule to prepare it or view its chemistry.'}>
            {geometryError ? `Grain outlines unavailable: ${geometryError}` : 'Select a capsule to prepare it or view its chemistry.'}
          </p>
        </section>

          <section class="panel stack inspector" aria-label="Capsule details">
            {#if selection.positions.length > 1}
              {#key `${selection.positions.join(',')}:${groupRefresh}`}
                <GroupEditor {batch} fractions={selectedFractions} {editable} weightEditable={weightEditable && selectedFractions.every(f => timsRights.canEdit(f.lab_id, `fraction:${f.id}`))} {undo} onbegin={beginGroup} onresult={groupResult}
                  onundo={result => { if (result.batch.id !== id) return; generation++; base = result.batch; delivered = []; undo = null; busy = false; }}
                  onweight={row => { if (base?.fractions.some(f => f.id === row.fraction_id)) { generation++; busy = false; base = { ...base, readiness: undefined, spikes: [...base.spikes.filter(s => s.id !== row.id && !(s.fraction_id === row.fraction_id && s.step_id === row.step_id)), row] }; } }} />
              {/key}
            {:else if selected !== null}
            <div class="row heading inspector-head">
              <div class="stack title"><h3 title={fraction?.name}>{label}{#if fraction}{' '}<span>Fraction: {fraction.name}</span>{/if}</h3>
                <span class="row capsule-progress"><StatusChip text={`grain ${capsuleReady?.grain ? '✓' : 'pending'}`} tone={capsuleReady?.grain ? 'success' : 'neutral'} /> <StatusChip text={`spike ${capsuleReady?.spike ? '✓' : 'pending'}`} tone={capsuleReady?.spike ? 'success' : 'neutral'} /></span>
                {#if fraction}
                  <p class="muted small capsule-sample" title={fraction.sample.name} data-testid="capsule-sample">{fraction.sample.name}</p>
                  <p class="muted small capsule-state"><Facts values={{Preparation: preparation ? capsulePreparations[preparation] : null, Status: statusWords(fraction.status)}} /></p>
                {:else}<p class="muted small">Empty capsule</p>{/if}
              </div>
              <div class="row">
                <IconButton icon="chevron-left" label="Previous capsule" disabled={selected <= 1} onclick={() => choose(selected! - 1, selectedStep)} />
                <IconButton icon="chevron-right" label="Next capsule" disabled={selected >= batch.capsule_set.positions} onclick={() => choose(selected! + 1, selectedStep)} />
                <IconButton icon="close" label="Close capsule" onclick={() => { selected = null; selection = emptySelection(); picking = false; replacing = undefined; }} />
              </div>
            </div>

            <p class="inspector-status small" role="status">{refineNote || imported}</p>
            {#if !fraction && editable}
              <SegmentedControl label="Prepare empty capsule" size="small" wrap
                options={[{value:'atlas',label:'GrainAtlas'},{value:'tims-only',label:'TIMS only'},{value:'lab-blank',label:'Lab blank'}]}
                value={manualPreparation ?? (picking ? 'atlas' : '')} onchange={value => { if (value === 'atlas') { manualPreparation = null; openPicker(); } else { picking = false; manualPreparation = value as 'tims-only' | 'lab-blank'; } }} />
            {/if}
            {#if !fraction && manualPreparation && editable}
              {#key `${selected}:${manualPreparation}`}
                <SampleCapsule preparation={manualPreparation} batch={id} lab={batch.lab_id} position={selected} {label} {defaultMineral} {editable} oncreated={acceptFraction} />
              {/key}
            {:else if fraction}
                {#if guided === 2 && !batch.steps.some(s => s.method_code === 'SP-TIMS-SPIKE')}<button type="button" class="btn primary" disabled={!editable || !!onlineOnlyReason()} onclick={() => void ensureSpikeStep()}>Add required spiking step</button>{/if}
                <FractionEditor {batch} {fraction} editable={fractionEditable} weightEditable={fractionWeightEditable} {geometry} {geometryError}
                  activeStep={selectedStep} onstep={step => { selectedStep = step; if (step) picking = false; }}
                  onbatchstep={step => { batchStep = step; view = 'Batch steps'; }} {createSpikeStep}
                  onreplace={startReplacement} onrefine={refine} onspike={acceptSpike}
                  onpick={() => { replacing = undefined; openPicker(); imported = ''; }} />
            {:else if !picking}
              <p class="muted">{editable ? 'Choose how to prepare this capsule.' : 'This capsule is available.'}</p>
            {/if}
            {:else}<p class="muted">Select a capsule to see its details.</p>{/if}
          </section>
          <section class="panel picker-panel" aria-label="Batch workspace" use:stableScroll>
            {#if view === 'Batch steps'}
              <section class="panel stack steps" aria-label="Step timeline">
                <div class="row heading"><h3>Batch steps</h3><button type="button" class="btn small" disabled={!editable || !!onlineOnlyReason()} title={onlineOnlyReason()} onclick={() => { formGeneration++; add = !add; }}>{add ? 'Cancel add' : 'Add step'}</button></div>
                {#if add}
                  <form class="panel stack" onsubmit={e => { e.preventDefault(); void createStep(); }}>
                    <label>Step method <select required bind:value={method} onchange={() => parameters = withDefaults(selectedMethod?.parameters ?? [])}><option value="">Choose method</option>{#each methods as m}<option value={m.code}>{m.name}</option>{/each}</select></label>
                    {#if selectedMethod}{#key method}<ParameterFields definitions={selectedMethod.parameters} values={parameters} onchange={v => parameters = v} lab={batch.lab_id} />{/key}{/if}
                    <button class="btn primary" disabled={!editable || !!onlineOnlyReason()}>Create step</button>
                  </form>
                {/if}
                {#if currentStep}
                  <div class="step-columns">
                    <div class="step-list" role="group" aria-label="Choose a batch step">
                      {#each visibleSteps as step (step.id)}
                        <button class="btn" type="button" aria-pressed={currentStep.id === step.id} onclick={() => batchStep = step.id}>
                          <span class="muted small">{visibleSteps.indexOf(step) + 1}</span><span>{step.method_name}</span>
                        </button>
                      {/each}
                    </div>
                    {#key currentStep.id}
                      <StepEditor step={currentStep} knownVersions={batch.spike_versions} batch={id} lab={batch.lab_id} {editable} index={visibleSteps.indexOf(currentStep)}
                        sessionStepIds={new Set(batch.steps.filter(s => spikingSessionId(s) === currentStep?.id).map(s => s.id))} spikes={batch.spikes}
                        total={visibleSteps.length} move={(_, direction) => moveStep(currentStepIndex, direction)} refresh={() => load()} />
                    {/key}
                  </div>
                {:else}<p class="muted">No steps recorded.</p>{/if}
              </section>
            {:else if view === 'Step × capsule matrix'}
              <section class="panel stack matrix" aria-label="Capsule record matrix">
                <h3>Step × capsule matrix</h3>
                {#each batch.steps as step (step.id)}
                  <section class="stack"><h4>{step.method_name}{spikingSessionId(step) !== step.id ? ' (additional entry)' : ''}</h4><div class="row">
                    {#each batch.fractions.filter(f => f.capsule_number !== null) as f (f.id)}
                      {@const record = batch.fraction_step_records.find(r => r.step_id === step.id && r.fraction_id === f.id)}
                      {@const spike = batch.spikes.find(r => r.step_id === step.id && r.fraction_id === f.id)}
                      {@const kind = readCapsulePreparation(f.notes).preparation}
                      <button type="button" class="btn small matrix-cell" onclick={() => choose(f.capsule_number!, step.id)}>
                        <span><Facts values={{Capsule: f.capsule_label, [spike ? 'Spike weight' : 'Outcome']: spike ? `${spike.spike_weight_g} g` : record?.skipped ? 'skipped' : record?.outcome ? statusWords(record.outcome) : 'not recorded'}} /></span>
                        {#if kind}<span class="small muted">{capsulePreparations[kind]}</span>{/if}
                        {#if Object.keys(record?.parameters ?? {}).length}<span class="small muted">Overridden</span>{/if}
                        <span class="small">{#each effectiveParameters(step.parameters, record) as p}<span>{parameterSummary(step.parameter_definitions.find(d => (d.config_key ?? d.name) === p.key) ?? { name: p.key }, p.value, batch.spike_versions)}{p.overridden ? ' (overridden)' : ''}</span> {/each}</span>
                      </button>
                    {/each}
                  </div></section>
                {:else}<p class="muted">No steps recorded.</p>{/each}
              </section>
            {/if}
            <section class="grain-selection" aria-label="Grain selection" class:inactive={view !== 'Capsules'}>
              {#if guided === 4}
                <section class="stack review-summary" aria-label="Batch completion review">
                  <h3>Review & complete</h3>
                  <p class="small">Completion needs a spike for every remaining capsule; lost capsules and those dissolved during CA are exempt. Grains and chemistry are shown for checking.</p>
                  {#each (refused.length ? refused : readiness?.capsules ?? []) as row}
                    <button class="btn small review-capsule" type="button" onclick={() => { guide(row.missing.length ? 2 : !row.grain ? 1 : 3); choose(row.capsule_number); }}>{batch.capsule_set.capsule_labels[row.capsule_number - 1]}: {row.missing.length ? row.missing.join(', ') + ' pending' : 'Complete'}</button>
                  {/each}
                  {#if batch.completed_at}<button class="btn" disabled={completionBusy || !timsRights.canEdit(batch.lab_id, `batch:${id}`)} onclick={() => void complete(true)}>Reopen batch</button>
                  {:else}<button class="btn primary" disabled={!editable || completionBusy || !!onlineOnlyReason() || !!readiness?.capsules.some(c => c.missing.length) || refused.some(c => c.missing.length)} title={readiness?.capsules.some(c => c.missing.length) ? 'Finish the missing capsule items first.' : ''} onclick={() => void complete()}>Complete batch</button>{/if}
                </section>
              {:else}
                <div class="picker-content" class:inactive={!picking || selected === null}>
                  {#if selected !== null && pickerOpened}
                    <AtlasPicker batch={id} lab={batch.lab_id} position={selected} {label} {fraction} {replacing} {refreshRevision} editable={fractionEditable}
                      {defaultMineral} oncreated={acceptFraction} onlinked={acceptSource} onreplaced={acceptReplacement}
                      close={() => { picking = false; replacing = undefined; }} />
                  {/if}
                </div>
                {#if !picking || selected === null}<div class="stack picker-placeholder"><h3>GrainAtlas picker</h3><p class="small muted">{guided === 2 ? 'Spike is required for every capsule. Record the weighing in Capsule details.' : guided === 3 ? 'Record batch defaults in Batch steps, then each capsule’s outcome in Capsule details.' : 'Select a capsule and open GrainAtlas to choose a grain.'}</p></div>{/if}
              {/if}
            </section>
          </section>
    </div>
    {/if}
  {/if}
</section>

<svelte:window onkeydown={e => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) selectGroup(emptySelection()); }} />

<style>
  .batch, section, header { min-width: 0; }
  h2,h3,h4,p { margin: 0; }
  h2 { font-size:var(--font-title); }
  h3 { font-size:var(--font-body); }
  .panel { padding: var(--space-3); }
  .row { flex-wrap: wrap; }
  .heading { justify-content: space-between; }
  .title { gap: 3px; }
  .step-list .btn[aria-pressed=true] { border-color: var(--accent); background: var(--accent-soft); }
  .inactive { display: none !important; }
  .batch { flex: 1; min-height: 0; gap: 6px; }
  .batch > .panel, .bench > .panel { margin: 0; }
  .batch > header { flex-shrink: 0; }
  .bench { display: grid; grid-template-columns: clamp(300px, calc(100% - (100% - 196px) * .48 - 16px - 345px), 400px) calc((100% - 196px) * .48) minmax(345px, 1fr); grid-template-columns: round(down, clamp(300px, calc(100% - (100% - 196px) * .48 - 16px - 345px), 400px), 1px) calc((100% - 196px) * .48) minmax(345px, 1fr); grid-template-rows: minmax(0, 1fr); gap: 8px; align-items: stretch; min-height: 0; flex: 1; overflow: hidden; }
  /* Above the laptop breakpoint, scale all three tracks from their rounded
     1512 px window shares (400 / 540 / 366), without capping the puck board. */
  @media (min-width: 1513px) {
    .bench { grid-template-columns: minmax(0, 400fr) minmax(0, 540fr) minmax(0, 366fr); }
  }
  .board { background: var(--glass); overflow: auto; }
  .board, .inspector, .picker-panel { padding: 8px; min-height: 0; min-width: 0; gap: 8px; }
  /* Inset edges keep every measured puck and inspector content box unchanged. */
  .bench > .panel { box-shadow:none; border-radius:0; }
  .bench > .panel + .panel { border-left:1px solid var(--hairline); }
  .batch :global(.btn) { border-radius: var(--radius-sm); }
  .bench > .board { gap: 4px; }
  .board > .heading { height: var(--control-compact); flex: none; flex-wrap: nowrap; }
  .board > .heading h3 { font-size:var(--font-label); white-space: nowrap; }
  .board > .heading > span { font-size:var(--font-label); white-space: nowrap; }
  .selection-actions { height:var(--control-height);flex:none;display:flex;align-items:center;gap:4px;overflow:hidden; }
  .selection-actions > span { font-size:var(--font-label);white-space:nowrap; }
  .selection-count { display:block;width:140px;flex:none;min-width:0;overflow:hidden;text-overflow:ellipsis; }
  .board-status { flex: none; height: 14px; line-height: 14px; font-size:var(--font-label); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .board-status.quiet { visibility: hidden; }
  .legend { flex: none; height: 18px; line-height: 18px; flex-wrap: nowrap; gap: 6px; font-size:var(--font-label); }
  .legend span { white-space: nowrap; display: flex; gap: var(--space-1); align-items: center; }
  .legend i { width: 10px; height: 10px; border: 1px solid var(--accent); background: var(--accent-soft); border-radius: 50%; }
  .legend .empty { border-color: var(--hairline); background: var(--glass-edge); }
  .inspector { overflow: hidden; }
  .inspector-head { flex-shrink: 0; padding-bottom: var(--space-2); border-bottom: 1px solid var(--hairline); }
  .picker-panel { overflow: hidden; }
  .inspector :global(.fraction-editor) { flex: 1; min-height: 0; }
  .steps, .matrix { height: 100%; overflow: auto; min-height: 0; padding: 0; scrollbar-gutter: stable; }
  .step-columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); align-items: start; }
  .step-list { display: grid; flex: none; gap: 4px; max-height: 62vh; overflow: auto; }
  .step-list .btn { display: flex; width: 100%; gap: var(--space-2); text-align: left; white-space: normal; }
  .matrix-cell { display: grid; gap: 2px; width: 100%; padding: 6px 8px; border-radius: var(--radius-sm); text-align: left; white-space: normal; font-size:var(--font-label); line-height: 1.3; }
  label { display: grid; gap: 4px; }
  .check { display: flex; }
  textarea, select, input:not([type=checkbox]) { width: 100%; min-width: 0; }
  /* Integer row heights keep the bench and puck sizing stable in WebKit. */
  .batch > header { flex: none; padding: 6px 8px; gap: 4px; overflow-anchor: none; background: var(--glass); border-radius: var(--radius-sm); }
  .breadcrumb { display: inline-flex; align-items: center; align-self: flex-start; height: var(--control-height); padding: 0; border: 0; background: transparent; color: var(--accent); font-size:var(--font-label); line-height: 16px; cursor: pointer; }
  .breadcrumb:hover { text-decoration: underline; }
  .breadcrumb:active { background-image: linear-gradient(var(--press), var(--press)); }
  .breadcrumb :global(svg) { width: 14px; height: 14px; }
  .batch > header > .heading { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px; align-items: center; height: var(--control-height); }
  .batch-facts { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .batch-facts h2 { flex: 0 1 auto; font-size:var(--font-body); line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .batch-facts time { flex: none; font-size:var(--font-label); white-space: nowrap; }
  .metadata { display: flex; overflow:visible; align-items: center; gap: 4px; flex: 1; min-width: 0; }
  .batch-status { flex: none; max-height: 60px; overflow: auto; }
  .batch-status:empty { display: none; }
  .batch > header > .heading > .row { flex-wrap: nowrap; gap: 4px; }
  .batch-actions { position: relative; }
  .batch-actions :global(section[aria-label=History]) { position: absolute; top: calc(100% + 4px); right: 0; width: 320px; z-index: 5; margin: 0; background: var(--bg); border: 1px solid var(--hairline); border-radius: var(--radius-sm); }
  .guide-actions { display: flex; align-items: center; gap: 4px; }
  .guide-actions button { height: var(--control-height); padding: 2px 6px; border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: var(--glass-strong); font-size:var(--font-label); white-space: nowrap; cursor: pointer; transition: background var(--motion); }
  .guide-actions button:hover:not(:disabled) { border-color: var(--accent); }
  .guide-actions button:active:not(:disabled) { background-image: linear-gradient(var(--press), var(--press)); }
  .guide-actions button:disabled { opacity: .5; cursor: default; }
  /* Emphasise the current save; Next incomplete leads when no form is active.
     Background capsule forms stay available but quiet beside a workspace task. */
  .batch:not(:has(.inspector .btn.primary, .steps .btn.primary, .grain-selection:not(.inactive) .review-summary .btn.primary, .grain-selection:not(.inactive) .picker-content:not(.inactive) .btn.primary, header form)) .next-incomplete { background: var(--accent); color: var(--accent-contrast); border-color: var(--accent); }
  .batch:has(header form) .bench :global(.btn.primary),
  .bench:has(.steps :global(.btn.primary), .grain-selection:not(.inactive) .review-summary .btn.primary, .grain-selection:not(.inactive) .picker-content:not(.inactive) :global(.btn.primary)) .inspector :global(.btn.primary),
  .steps:has(> form) :global(article .btn.primary) { background: var(--glass-strong); color: var(--text); border-color: var(--hairline); }
  .inspector-head { height: 128px; min-height: 128px; overflow: hidden; flex-direction: column; flex-wrap: nowrap; align-items: stretch; justify-content: start; gap: 4px; }
  .inspector-head .title { flex: 1; min-height: 0; overflow-y: auto; padding-block: 2px; scroll-padding-block: 2px; align-content: start; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; width: 100%; min-width: 0; }
  .inspector-head h3 { line-height: 20px; }
  .inspector-head p { grid-column: 1 / -1; line-height: 17px; }
  .inspector-head h3 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .inspector-head p { min-width: 0; overflow-wrap: anywhere; white-space: normal; user-select: text; }
  .inspector-head > .row { flex: none; flex-wrap: nowrap; gap: 4px; }
  .capsule-progress { display: flex; flex-wrap: nowrap; gap: 4px; white-space: nowrap; }
  .inspector { gap: 4px; }
  .inspector-status { height: 20px; min-height: 20px; overflow: auto; }
  .grain-selection { height: 100%; min-height: 0; }
  .picker-content { height: 100%; min-height: 0; }
  .picker-placeholder, .review-summary { height: 100%; overflow: auto; scrollbar-gutter: stable; padding: 2px; }
  .review-capsule { min-height: 34px; flex: none; white-space: normal; }
  .recipe-meta { display:flex; min-width:0; flex:1; }
  .recipe-meta :global(.meta) { flex:1; }
  @media (max-width: 1400px) { .batch-facts time,.operator-meta,.lab-meta { display:none; } }
  @media (max-width: 1100px) {
    .batch > header > .heading { grid-template-columns: auto minmax(0,1fr) auto; height: var(--control-height); }
    .batch-facts { height: var(--control-height); }
    .batch-actions { justify-content: flex-end; }
  }
  @media (max-width: 1279px) {
    .bench { grid-template-columns: 160px calc((100% - 176px) * .5) calc((100% - 176px) * .5); }
    .board > .heading { height: 48px; overflow: hidden; flex-wrap: wrap; }
    .board .legend { display: none; }
  }
</style>
