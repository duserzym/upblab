<script lang="ts">
  import { traceNavigation, traceOwner } from '../lib/grain-trace-navigation.svelte';
  import { tick } from 'svelte';
  import SampleSearch from '../components/review/SampleSearch.svelte';
  import SampleOverview from '../components/review/SampleOverview.svelte';
  import { discoveryOwner, type SampleParent, type ParentSample, type SampleSearchHit } from '../lib/sample-discovery-api';
  import { sampleChipKeys, addSampleKeys } from '../lib/sample-overview';
  import type { SampleDestination } from '../lib/sample-search';
  import ColourControl from '../components/review/ColourControl.svelte';
  import { GRAIN_COLOUR, readColour } from '../lib/grain-colour';
  import Facts from '../components/ui/Facts.svelte';
  import Icon from '../components/ui/Icon.svelte';
  import TimsReview from '../components/review/TimsReview.svelte';
  import { viewerRead } from '../lib/viewer-settings.svelte';
  import SegmentedControl from '../components/ui/SegmentedControl.svelte';
  import { oversight, READ_ONLY_REASON } from '../lib/oversight.svelte';
  import GrainAtlasLocalNotice from '../components/GrainAtlasLocalNotice.svelte';
  import { untrack, setContext, type Snippet } from 'svelte';
  import ScopePicker from '../components/review/ScopePicker.svelte';
  import PanelsMenu from '../components/workspace/PanelsMenu.svelte';
  import ReviewDock from '../components/workspace/ReviewDock.svelte';
  import { observePlotMinimum } from '../components/review/plot-size';
  import type { Bounds } from '../components/review/plot-viewport';
  import type { Mineral, Panel } from '../lib/geochem-board';
  import type { ConcordiaMode } from '../lib/concordia';
  import { grainKey } from '../lib/review-layers';
  import ReviewLayers from '../components/review/ReviewLayers.svelte';
  import { review } from '../lib/review.svelte';
  import { reviewRefresh } from '../lib/review-refresh.svelte';
  import { overview } from '../lib/overview.svelte';
  import { dateLabel, groupSpots, filterTimsSpots, isPlucked, spotGroupKey, type ReviewSpot } from '../lib/review-data';
  import { identity } from '../lib/identity.svelte';
  import { selection } from '../lib/selection.svelte';
  import { equalLayout, minimum, presetLayout, presets, readLayout } from '../lib/review-layout';
  import { settings } from '../lib/settings.svelte';
  import { PLOT_VISIBILITY, type PlotVisibility } from '../components/review/plot-visibility';
  import { color } from '../components/review/plot-data';
  import { reviewInsetGroups } from '../lib/review-inset-groups';
  import { groupUnregistered, rangeSelection } from '../lib/review-selection';
  import { allShown, filterRows, groupState, noneShown, rangeToggle, recallShown, reconcile, rememberShown, setGroup, soloSample, toggleSample } from '../lib/sample-filter';
  import { sendCommand } from '../lib/incoming';
  import { editInAtlas, openInStudio } from '../lib/apps.svelte';
  import { studioTarget } from '../lib/review-header';
  import { shell } from '../lib/shell.svelte';
  import type { ReviewSpotsCommand } from '@lab/bridge';
  import ConcordiaPlot from '../components/review/ConcordiaPlot.svelte';
  import GeochemistryPlot from '../components/review/GeochemistryPlot.svelte';
  import DepthPlot from '../components/review/DepthPlot.svelte';
  import RegionSummary from '../components/review/RegionSummary.svelte';
  import { atlasSync } from '../lib/atlas-sync.svelte';
  import { imageMount, regionLabel } from '../lib/region-summary';
  import SpotDetails from '../components/review/SpotDetails.svelte';
  import { plural } from '../lib/plural';
  setContext(GRAIN_COLOUR, {mode:()=>readColour(viewerRead('plot-colour'))});
  let { active, split = false, images }: {
    active: boolean; split?: boolean; images: Snippet<[boolean, string]>;
  } = $props();
  let method = $state('la');
  let traceError = $state('');
  $effect(() => {
    const owner = traceOwner(), request = traceNavigation.request;
    if (!request) return;
    if (request.owner !== owner) { untrack(() => { traceNavigation.clear(); traceError=''; }); return; }
    untrack(() => {
      method = request.location.method === 'tims' ? 'tims' : 'la';
      traceError = '';
      void (async () => {
        await shell.show('review');
        const location = request.location;
        if (location.method === 'tims') return;
        const current = () => traceNavigation.request?.sequence === request.sequence && traceOwner() === owner;
        const spot = location.spot;
        if (spot && !review.rows.some(row => row.key === spot.key)) {
          if (spot.sessionId) await review.open({kind:'session',id:spot.sessionId, ...(spot.runId ? {run:spot.runId} : {})});
          else if (spot.mountId) await review.open({kind:'mount',id:spot.mountId});
        } else if (!spot && location.method === 'image' && location.source.mount_id) {
          await review.open({kind:'mount',id:location.source.mount_id});
        }
        if (!current()) return;
        if (spot) review.select(spot, false);
        if (location.method === 'image') {
          if (!shell.atlas) throw new Error('The grain image viewer is not installed.');
          // The normal module route opens the published project even on an older viewer.
          const query = new URLSearchParams({project:location.project});
          if (location.source.mount_id) query.set('mount', location.source.mount_id);
          if (location.source.atlas_spot_id) query.set('spot', location.source.atlas_spot_id);
          shell.load('images', `?${query}`);
          await settings.update({reviewSplit:true});
          await tick();
          if (!current()) return;
          // Browser commands queue until frame load; false can mean queued.
          const focused = location.source.atlas_grain_id
            ? await sendCommand('images',{type:'focus-grain',project:location.project,grain:location.source.atlas_grain_id, ...(location.source.atlas_spot_id ? {spot:location.source.atlas_spot_id} : {}),flash:true,via:'review',server:shell.serverUrl})
            : location.source.atlas_spot_id ? await sendCommand('images',{type:'focus-spot',project:location.project,spot:location.source.atlas_spot_id,flash:true,via:'review',server:shell.serverUrl}) : false;
          void focused;
        }
        if (current()) traceNavigation.acknowledge(request.sequence);
      })().catch(error => { if (traceNavigation.request?.sequence === request.sequence && traceOwner() === owner) traceError = String(error); });
    });
  });
  $effect(()=>{if(active && (shell.timsReviewRun||shell.timsReviewSamples))method='tims';});
  let sampleOverview = $state<SampleParent | null>(null);
  let sampleOpenGeneration = 0;
  $effect(() => { void discoveryOwner(); untrack(() => { sampleOverview = null; sampleOpenGeneration++; }); });
  $effect(() => { if (!active) sampleOverview = null; });
  function overviewParent(): SampleParent | null {
    const scope = review.scope;
    if (!scope) return null;
    return { kind: scope.kind, id: scope.id, name: scope.kind === 'session'
      ? review.sessions.find(s => s.id === scope.id)?.session_key ?? review.rows.find(row => row.sessionId === scope.id)?.sessionKey ?? scope.id
      : review.mounts.find(m => m.id === scope.id)?.label ?? scope.id };
  }
  async function selectSample(sample: Pick<ParentSample, 'id' | 'name'> & { reference_material_names?: string[] }, additive = false) {
    const keys = sampleChipKeys(sample, scopeRows);
    filter = '';
    if (!keys.length) {
      // Registry-only mount samples have no plotted rows, but remain an explicit filter.
      setShown(addSampleKeys(samplesShown, [`false:${sample.name}`], additive));
      review.selectedKey = null; review.groupView = true; return;
    }
    if (!additive) solo(keys[0]);
    setShown(addSampleKeys(samplesShown, keys, additive));
    if (additive) {
      const row = scopeRows.find(row => keys.includes(spotGroupKey(row)));
      if (row) review.select(row, true);
    }
    review.groupView = true;
  }
  async function openSample(hit: SampleSearchHit, destination: SampleDestination) {
    const owner = discoveryOwner(), gen = ++sampleOpenGeneration;
    method = 'la';
    await tick();
    await review.open(destination);
    await tick(); // Let scope/filter reconciliation finish before applying chip selection.
    if (owner !== discoveryOwner() || gen !== sampleOpenGeneration) return;
    if (review.state !== 'ready') throw new Error(review.error || 'Could not open this sample.');
    if (review.scope?.kind !== destination.kind || review.scope.id !== destination.id) return;
    await selectSample(hit);
    if (destination.kind === 'mount') {
      if (!settings.reviewSplit) await settings.update({reviewSplit:true});
      await tick(); dock?.showPane('images');
    }
  }
  async function overviewSelect(sample: ParentSample, additive: boolean) {
    const parent = sampleOverview, owner = discoveryOwner();
    if (!parent) return;
    if (review.scope?.kind !== parent.kind || review.scope.id !== parent.id) {
      await review.open({kind:parent.kind,id:parent.id}); await tick();
    }
    if (owner !== discoveryOwner()) return;
    if (review.state !== 'ready') throw new Error(review.error || 'Could not open samples.');
    await selectSample(sample, additive);
  }
  function knownStandard(hit: SampleSearchHit) { return scopeRows.some(row => row.values.sample_id === hit.id && row.isReference); }
  let dockWidth = $state(1280);
  const dockLayout = $derived(readLayout(viewerRead(split ? 'review-la-split' : 'review-la-solo') ?? (Object.keys(settings.viewerWorkspaces).some(k=>k.includes('review-la-')) ? '' : split ? settings.reviewDockSplit : settings.reviewDockSolo), split, settings.reviewDataWidth, dockWidth));
  const selectedSpot = $derived(review.selected);
  // Edit opens the selected spot when it is on a published atlas; otherwise the whole mount.
  const imageTarget = $derived.by(() => {
    if (selectedSpot?.atlasProjectId) return { project: selectedSpot.atlasProjectId, mount: selectedSpot.mountId, spot: selectedSpot.atlasSpotId };
    const mount = selectedSpot?.mountId ?? (review.scope?.kind === 'mount' ? review.scope.id : shown.find(row => row.mountId)?.mountId ?? null);
    const project = review.rows.find(row => row.mountId === mount && row.atlasProjectId)?.atlasProjectId;
    const atlas = overview.mounts.find(row => row.mount.id === mount)?.atlas;
    return { project: project ?? (atlas && atlas !== 'error' ? atlas.projectId : null), mount };
  });
  const imageHeading = $derived(imageMount(atlasSync.status, imageTarget, review.rows, [
    ...review.mounts.map(mount => ({ ...mount, project: mount.atlas?.project_id })),
    ...overview.mounts.map(row => ({ ...row.mount, project: row.atlas && row.atlas !== 'error' ? row.atlas.projectId : null })),
  ]));
  function summariseMount() {
    if (!imageHeading.mount) return;
    void review.showRegion({ type: 'lab.viewer.region', kind: 'mount', project: imageHeading.project ?? '',
      mount: imageHeading.mount, mountLabel: imageHeading.label, area: null, areaLabel: null, sample: null, spots: [] }, 'header');
  }
  const editTitle = $derived(!imageTarget.project ? 'No published atlas for this spot or mount (E)'
    : imageTarget.spot ? 'Edit this spot in grainatlas (E)' : 'Edit the whole mount in grainatlas (E)');
  // Edit in UPbRPy Studio: the selected spot's analysis, else the run shown.
  const studio = $derived.by(() => studioTarget(review.scope, selectedSpot, shown, review.runs));
  let layoutsOpen = $state(false);
  let layoutChoices = $state<HTMLDivElement>();
  function layoutEscape(event: KeyboardEvent) {
    if (active && method === 'la' && shell.view === 'review' && !event.defaultPrevented
      && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
      && !(event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="dialog"],[role="menu"]'))
      && !document.querySelector(':popover-open')) {
      const spot = review.selected, key = event.key.toLowerCase();
      if (key === 'e' && imageTarget.project) {
        event.preventDefault(); void editInAtlas(imageTarget, 'review');
      } else if (key === 's' && studio.target) {
        event.preventDefault(); void openInStudio(studio.target, 'review');
      }
    }
    if (layoutsOpen && layoutChoices?.getClientRects().length && event.key === 'Escape' && !event.defaultPrevented && !document.querySelector(':popover-open')) { layoutsOpen = false; event.preventDefault(); }
  }
  let dock = $state<ReturnType<typeof ReviewDock>>();
  async function togglePanel(id: string) {
    const pane = id as import('../lib/review-layout').Pane;
    if (pane === 'images' && !split) {
      await settings.update({reviewSplit:true});
      await tick();
      dock?.showPane(pane);
    } else dock?.togglePane(pane);
  }
  // Release canvases while hidden, retaining each plot's axis and diagram choices.
  setContext('upbstudio.review-visible', () => active && method === 'la' && review.state === 'ready');
  let filter = $state(''), plot = $state('Concordia');
  let samplesShown = $state<string[]>([]);
  let sampleAnchor = $state<string | null>(null), grainAnchor = $state<string | null>(null);
  let groupUnknown = $state(true);
  let layerSampleOrder = $state<string[]>([]);
  let concordiaMode = $state<ConcordiaMode>('wetherill');
  let concordiaViewport=$state<Bounds|null>(null),concordiaEllipses=$state(true);
  let depthChosen=$state<string[]|null>(null),depthAxis=$state('signal_relative_time'),depthSearch=$state('');
  let depthViewport=$state<Bounds|null>(null);
  let geochemView=$state({mineral:'Zircon' as Mineral,materialSeen:null as string|null,panels:[] as Panel[],maximized:null as string|null,viewports:{} as Record<string,Bounds|null>});
  let expandedLayers=$state<Record<string,boolean>>({});
  let dockMaximised=$state<import('../lib/review-layout').Pane|null>(null);
  let hiddenSpots = $state.raw(new Set<string>());
  let atlasFocus = $state<ReviewSpot | null>(null);
  const scopeRows = $derived(groupUnknown ? groupUnregistered(review.rows) : review.rows);
  const scopeGroups = $derived(groupSpots(scopeRows));
  const samples = $derived(scopeGroups.map(group => ({
    key: group.key, name: group.name, reference: group.reference, count: group.grains.reduce((n, g) => n + g.spots.length, 0),
  })));
  const sampleOrder = $derived(samples.map(sample => sample.key));
  const plotHidden = $derived(new Set([...hiddenSpots, ...sampleOrder.filter(key => !samplesShown.includes(key))]));
  setContext<PlotVisibility>(PLOT_VISIBILITY, {
    hidden: () => plotHidden,
    samples: () => samples.map(({ key, name }) => ({ key, name })),
    toggle: showSample,
    keydown: sampleKeydown,
  });
  const scopeValue = $derived(review.scope ? `${review.scope.kind}:${review.scope.id}` : '');
  const filterScope = $derived(`${scopeValue}|${groupUnknown ? 'grouped' : 'ungrouped'}`);
  const material = $derived(review.sessions.find(s=>s.id===(review.scope?.kind==='session'?review.scope.id:review.rows.find(r=>r.sessionId)?.sessionId))?.material);
  $effect(() => {
    void scopeValue;
    untrack(() => { clearSelection(); filter = ''; expandedLayers = {}; });
  });
  $effect(() => {
    if (review.state !== 'ready') return;
    const key = filterScope, ordered = sampleOrder, entries = samples;
    untrack(() => {
      samplesShown = reconcile(recallShown(key), ordered, entries);
      rememberShown(key, samplesShown);
      clearSelection();
    });
  });
  $effect(() => {
    void runContext;
    hiddenSpots = new Set();
    concordiaViewport = null;
    concordiaEllipses = true;
  });
  function hideSpots(keys: string[]) {
    setVisibility(keys, false);
  }
  function setVisibility(keys: string[], show: boolean) {
    const next = new Set(hiddenSpots);
    for (const key of keys) {
      if (show) next.delete(key);
      else next.add(key);
    }
    hiddenSpots = next;
    if (review.hoveredKey && next.has(review.hoveredKey)) review.hoveredKey = null;
  }
  function setShown(next: string[]) {
    samplesShown = next;
    rememberShown(filterScope, next);
  }
  function clearSelection() {
    sampleAnchor = grainAnchor = null;
    review.hoveredKey = null;
  }
  function showAll() { review.groupView = true; setShown(allShown(sampleOrder)); clearSelection(); }
  function showNone() { review.groupView = true; setShown(noneShown()); clearSelection(); }
  function showGroup(reference: boolean) {
    review.groupView = true;
    setShown(setGroup(samplesShown, samples, reference, groupState(samplesShown, samples, reference) !== 'all'));
    clearSelection();
  }
  function solo(key: string) {
    setShown(soloSample(key));
    sampleAnchor = key;
    grainAnchor = null;
    review.hoveredKey = null;
    const rows = scopeRows.filter(row => spotGroupKey(row) === key);
    const mapped = split ? rows.find(row => row.atlasSpotId) : null;
    const next = mapped ?? rows[0];
    if (next) review.select(next, false);
    review.groupView = true;
    if (mapped) atlasFocus = mapped;
  }
  function showSample(key: string, event: MouseEvent) {
    review.groupView = true;
    if (event.altKey) { solo(key); return; }
    setShown(event.shiftKey ? rangeToggle(samplesShown, sampleOrder, sampleAnchor, key) : toggleSample(samplesShown, sampleOrder, key));
    if (!event.shiftKey) sampleAnchor = key;
    grainAnchor = null;
    review.hoveredKey = null;
  }
  function sampleKeydown(key: string, event: KeyboardEvent) {
    if (event.altKey && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      solo(key);
    }
  }
  function layerGroup(key: string | undefined, event?: MouseEvent) {
    if (key && event?.altKey) solo(key);
    else review.groupView = true;
  }
  function showGrain(key: string, rows: ReviewSpot[], event: MouseEvent, order: string[]) {
    // A grain pick stays at spot level, including modifier/range picks.
    review.groupView = false;
    const byKey = new Map(groups.flatMap(sample => sample.grains.map(grain => [grainKey(sample.key, grain.key), grain.spots] as const)));
    const visibleGrains = order.filter(id => byKey.get(id)?.some(spot => !hiddenSpots.has(spot.key)));
    const selected = rangeSelection(visibleGrains, order, key, grainAnchor, event) ?? order;
    const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const nextHidden = new Set(hiddenSpots);
    for (const [id, spots] of byKey) {
      if (!selected.includes(id)) for (const spot of spots) nextHidden.add(spot.key);
      else if (!visibleGrains.includes(id) || plain) for (const spot of spots) nextHidden.delete(spot.key);
    }
    hiddenSpots = nextHidden;
    if (!event.shiftKey) grainAnchor = key;
    review.hoveredKey = null;
    if (plain) {
      const next = rows[0];
      if (next) {
        review.select(next, false);
        if (split) atlasFocus = rows.find(row => row.atlasSpotId) ?? null;
        else void review.focusGrain(rows);
      }
    }
  }
  $effect(()=>{void plot;void active;untrack(()=>review.hoveredKey=null);});
  let seenEvent: unknown = null;
  let loadedContext = '';
  const sampleRows = $derived(filterRows(scopeRows, samplesShown));
  const pluckedCount = $derived(sampleRows.filter(row => isPlucked(row, review.fractionIndex)).length);
  const groups = $derived(groupSpots(filterTimsSpots(sampleRows, review.fractionIndex, filter, settings.reviewPlucked)));
  const plotRows = $derived(groupSpots(filterTimsSpots(scopeRows, review.fractionIndex, filter, settings.reviewPlucked)).flatMap(sample => sample.grains.flatMap(grain => grain.spots)));
  const plotted = $derived(groups.flatMap(sample => sample.grains.flatMap(grain => grain.spots)));
  const shown = $derived(plotted.filter(row => !hiddenSpots.has(row.key)));
  const shownKeys = $derived(new Set(shown.map(row => row.key)));
  const visibility = $derived.by(() => {
    const projects = new Map<string, Set<string>>();
    for (const row of review.rows)
      if (row.atlasProjectId && !projects.has(row.atlasProjectId)) projects.set(row.atlasProjectId, new Set());
    for (const row of shown)
      if (row.atlasProjectId && row.atlasSpotId) projects.get(row.atlasProjectId)?.add(row.atlasSpotId);
    return Object.fromEntries([...projects].sort(([a], [b]) => a.localeCompare(b)).map(([id, spots]) => [id, [...spots].sort()]));
  });
  const visibleColors = $derived.by(() => {
    const projects = new Map<string, Map<string, string>>();
    for (const row of shown) {
      if (!row.atlasProjectId || !row.atlasSpotId) continue;
      let spots = projects.get(row.atlasProjectId);
      if (!spots) projects.set(row.atlasProjectId, spots = new Map());
      spots.set(row.atlasSpotId, color(row.sampleName));
    }
    return Object.fromEntries([...projects].sort(([a], [b]) => a.localeCompare(b)).map(([id, spots]) => [id, Object.fromEntries([...spots].sort(([a], [b]) => a.localeCompare(b)))]));
  });
  const insetGroups = $derived(reviewInsetGroups(shown, review.groupView, layerSampleOrder, color));
  let lastVisibility = '';
  let displayedGroups = false;
  let displayedContext = '';
  let displayedViewerPage = 0;
  $effect(() => {
    const inReview = active && split && review.state === 'ready';
    const projects = inReview ? visibility : {};
    const colors = inReview ? visibleColors : {};
    const groups = inReview ? insetGroups : undefined;
    const groupView = inReview && review.groupView;
    const focus = atlasFocus;
    const context = runContext;
    const viewerPage = shell.atlasViewerPage;
    const signature = JSON.stringify({ projects, colors, groups });
    untrack(() => {
      const opening = inReview && (displayedContext !== context || displayedViewerPage !== viewerPage);
      displayedContext = inReview ? context : '';
      displayedViewerPage = viewerPage;
      if (!opening && !focus && (signature === lastVisibility || (!lastVisibility && !inReview))) return;
      // Keep a single pick in this command too: desktop command delivery coalesces
      // pending commands, so removing groups must not swallow the spot focus.
      const singlePick = inReview && displayedGroups && !groupView;
      displayedGroups = groupView;
      // Opening the images shows the spot the user picked, else the first shown spot.
      const picked = !review.groupView && review.selected?.atlasSpotId && shownKeys.has(review.selected.key) ? review.selected : null;
      const target = inReview ? (focus ?? (singlePick ? review.selected : opening ? (picked ?? shown.find(row => row.atlasProjectId && row.atlasSpotId)) : null)) : null;
      atlasFocus = null;
      lastVisibility = signature;
      const message: ReviewSpotsCommand = { type: 'review-spots', projects, colors, ...(groups === undefined ? {} : { groups }) };
      if (target?.atlasProjectId && target.atlasSpotId) {
        message.focus = { project: target.atlasProjectId, spot: target.atlasSpotId, server: shell.serverUrl, via: 'review', flash: false };
      }
      void sendCommand('images', message).catch(err => console.warn('Could not sync image overlays', err));
    });
  });
  const runContext = $derived(JSON.stringify(review.scope));
  let plotRoot = $state<HTMLDivElement>();
  let plotMinHeight = $state(minimum.plots.y);
  $effect(() => {
    void runContext; // A new run replaces the keyed chart element.
    const root = plotRoot;
    if (!active || method !== 'la' || plot !== 'Concordia') {
      plotMinHeight = minimum.plots.y;
      return;
    }
    const chart = root?.querySelector('.chart.compact');
    const tile = root?.closest('[data-review-panel="plots"]');
    if (tile && chart) return observePlotMinimum(tile, chart, 300, height => plotMinHeight = height);
  });
  $effect(() => {
    if (!active || !settings.loaded || identity.checking)
      return;
    const context = `${identity.target?.server}:${identity.revision}:${identity.signedIn}`;
    untrack(() => {
      if (context !== loadedContext || review.state === 'idle') {
        loadedContext = context;
        void review.load();
      }
    });
  });
  $effect(() => {
    const event = selection.fromImages;
    if (!active || !event || review.state !== 'ready' || event === seenEvent)
      return;
    seenEvent = event;
    untrack(() => {
      const spot = scopeRows.find(row => row.atlasSpotId === event.spot && (!row.atlasProjectId || row.atlasProjectId === event.project));
      if (spot && event.via !== 'shell') {
        if (!plotted.some(row => row.key === spot.key)) filter = '';
        const key = spotGroupKey(spot);
        if (!samplesShown.includes(key)) setShown(toggleSample(samplesShown, sampleOrder, key));
      }
      void review.fromImages(event);
    });
  });
  function selectSpot(spot: ReviewSpot) {
    if (!plotted.some(row => row.key === spot.key)) filter = '';
    review.select(spot);
  }
</script>
<svelte:window onkeydown={layoutEscape} onfocus={() => { if (active && review.state === 'ready') void review.loadFractions(); }} />
{#snippet layoutButtons()}
  <button class="btn" onclick={()=>{dock?.applyPreset('Balanced');layoutsOpen=false;}}>Reset layout</button>
  <SegmentedControl label="Layout" size="small" wrap
    options={presets.filter(name => split || name !== 'Image focus').map(name => ({value:name,label:name,title:name === 'Balanced' ? 'Reset layout to the default panel positions and sizes' : name}))}
    value={presets.find(name => equalLayout(dockLayout, presetLayout(name, split, dockWidth))) ?? ''}
    onchange={name => { dock?.applyPreset(name as typeof presets[number]); layoutsOpen = false; }} />
{/snippet}
<section id="review-data-pane" class="view review" class:hidden={!active} aria-label="Review results" data-testid="review-view">
  {#if traceNavigation.canBack || traceError}<div class="trace-back row wrap" aria-label="Grain trace navigation">
    {#if traceNavigation.canBack}<button class="btn" onclick={() => traceNavigation.back()}>Back to grain trace</button>{/if}
    {#if traceError}<p class="small muted" role="status">{traceError}</p>{/if}
  </div>{/if}
  {#snippet methods()}<SegmentedControl label="Review method" size="small" options={[{value:'la',label:'LA-ICP-MS'},{value:'tims',label:'TIMS'}]} bind:value={method} />{/snippet}
  {#snippet sampleSearch()}<SampleSearch {active} onopen={openSample} isStandard={knownStandard} />{/snippet}
  {#if method === 'tims'}<TimsReview active={active && method === 'tims'} {methods} {sampleSearch} />{/if}
  {#if method === 'la'}
  <div class="la-review">
  <div class="toolbar glass">
    <ScopePicker {active} {methods}>
      {#snippet actions()}
        {@render sampleSearch()}
        <button class="btn refresh-database" aria-label={reviewRefresh.state === 'loading' ? 'Refreshing…' : 'Refresh database'} title="Refresh database" disabled={review.state !== 'ready' || !review.scope || reviewRefresh.state === 'loading'}
          aria-busy={reviewRefresh.state === 'loading'} aria-describedby="review-refresh-status" onclick={() => void reviewRefresh.refresh()}><span aria-hidden="true">↻</span></button>
        <PanelsMenu items={dock?.panelChoices() ?? []} onchange={id => void togglePanel(id)} />
        <div class="layout-presets">{@render layoutButtons()}</div>
        <button class="chip layout-toggle" aria-expanded={layoutsOpen} aria-controls="review-layout-presets" onclick={() => layoutsOpen = !layoutsOpen}>Layout</button>
        <label class="split-toggle"><input type="checkbox" checked={settings.reviewSplit} onchange={e=>void settings.update({reviewSplit:e.currentTarget.checked})} /> SEM images</label>
      {/snippet}
    </ScopePicker>
    <p id="review-refresh-status" class="small refresh-feedback" class:error={reviewRefresh.state === 'error'} role="status" aria-live="polite" aria-atomic="true">{reviewRefresh.message}{#if reviewRefresh.state === 'error'} Select Refresh database to retry.{/if}</p>
    {#if layoutsOpen}
      <div id="review-layout-presets" class="layout-drawer" role="group" aria-label="Layout presets" bind:this={layoutChoices}>{@render layoutButtons()}</div>
    {/if}
    {#if review.state==='ready'}
      <div class="selection-bar" aria-label="Shown samples and standards">
        <div class="selection-actions">
          <button class="chip" aria-pressed={sampleOrder.every(key=>samplesShown.includes(key))} onclick={showAll}>All</button>
          <button class="chip" aria-pressed={samplesShown.length===0} onclick={showNone}>None</button>
        </div>
        {#each [false, true] as reference}
          {@const entries = samples.filter(sample => sample.reference === reference)}
          {@const state = groupState(samplesShown, samples, reference)}
          {#if entries.length}
            <div class="sample-bar" aria-label={reference ? 'Standards' : 'Samples'}>
              <button class="chip section-label" aria-label={reference ? 'All standards' : 'All samples'}
                aria-pressed={state==='some'?'mixed':state==='all'} onclick={()=>showGroup(reference)}>{reference ? 'Standards' : 'Samples'}</button>
              {#each entries as sample (sample.key)}
                <div class="sample-toggle">
                <button class="chip sample-chip" aria-label={`${reference ? 'Standard' : 'Sample'} ${sample.name}`}
                  aria-pressed={samplesShown.includes(sample.key)}
                  title={`${sample.name} (${plural(sample.count, 'spot')}); Click to toggle; Shift-click to toggle a range; Alt/Option-click or Alt+Enter/Space to show only this sample`}
                  onclick={e=>showSample(sample.key,e)} onkeydown={e=>sampleKeydown(sample.key,e)}>
                  {#if readColour(viewerRead('plot-colour'))!=='grain'}<i style:background={color(sample.name)}></i>{/if}<span>{sample.name}</span><small>{sample.count}</small>
                </button>
                <button class="chip sample-only" aria-label={`Show only ${sample.name}`} tabindex="-1" onclick={()=>solo(sample.key)}>only</button>
                </div>
              {/each}
            </div>
          {/if}
        {/each}
        <button class="chip" data-testid="sample-overview-button" title="Every sample in this session" onclick={() => sampleOverview = overviewParent()}>Overview</button>
      </div>
    {/if}
  </div>
  {#if review.state==='signed-out'}
    <div class="panel stack"><p class="muted">{review.error||'Sign in to read stored results from UPbDB.'}</p><button class="btn" onclick={()=>identity.dialog=true}>Sign in</button></div>
  {:else if review.state==='idle'}<p class="panel muted">No UPbDB server configured. Set a server in Settings to read results.</p>
  {:else if review.state==='loading'}<p class="panel muted" role="status">Loading results from UPbDB…</p>
  {:else if review.state==='error'}<div class="panel stack"><p class="error">Could not read results: {review.error}</p><button class="btn" onclick={()=>void review.load()}>Retry</button></div>
  {:else}
    {#if review.error}<p class="error small notice" role="status">{review.error}</p>{/if}
  {/if}
  <GrainAtlasLocalNotice {active} view="review" />
  <div class="sample-workspace">
  {#if sampleOverview}<SampleOverview parent={sampleOverview} onclose={() => sampleOverview = null} onselect={overviewSelect} />{/if}
  <ReviewDock bind:width={dockWidth} bind:maximised={dockMaximised} active={active && method === 'la'} {split} ready={review.state==='ready'} {images} {plotMinHeight} bind:this={dock}>
    {#snippet imagesTitle()}
      <span class="image-heading" title={imageHeading.full}><span class="image-label">SEM images</span>{#if imageHeading.label}{' '}<span class="mount-prefix">Mount:</span>{' '}<button class="mount-title" aria-label={`Summarise mount ${imageHeading.label}`} onclick={summariseMount}>{imageHeading.label}</button>{#if imageHeading.samples}<span class="image-samples">Samples: {imageHeading.samples}</span>{/if}{/if}</span>
    {/snippet}
    {#snippet headerActions(pane)}
      {#if pane === 'images'}
        <button class="btn mount-samples" data-testid="sample-overview-button" aria-label="Samples" title="Samples in this mount" disabled={!imageHeading.mount} onclick={() => { if (imageHeading.mount) sampleOverview = {kind:'mount',id:imageHeading.mount,name:imageHeading.label ?? imageHeading.mount}; }}><Icon kind="rows" /><span>Samples</span></button>
        <button class="btn atlas-edit edit-action" aria-label="Edit in grainatlas" disabled={!!oversight.viewAs || !imageTarget.project} title={oversight.viewAs ? READ_ONLY_REASON : editTitle}
          onclick={() => void editInAtlas(imageTarget, 'review')}><span aria-hidden="true">✎</span> <span class="edit-long">Edit in grainatlas</span><span class="edit-short">Edit</span></button>
      {:else if pane === 'plots'}
        <button class="btn primary atlas-edit edit-action" aria-label="Edit in UPbRPy Studio" disabled={!!oversight.viewAs || !studio.target} title={oversight.viewAs ? READ_ONLY_REASON : studio.reason}
          onclick={() => studio.target && void openInStudio(studio.target, 'review')}><span aria-hidden="true">✎</span> <span class="edit-long">Edit in UPbRPy Studio</span><span class="edit-short">Studio</span></button>
      {/if}
    {/snippet}
    {#snippet detailsRail(expand)}
      <div class="details-summary">
        {#if review.region}
          <button class="summary-name region-rail" title="Region summary: expand Spot metadata to see sessions and counts" onclick={expand}><Facts values={{Mount: review.mounts.find(mount => mount.id === review.region?.mount)?.label ?? review.region.mountLabel, Region: review.region.kind === 'mount' ? 'whole mount' : regionLabel(review.region)}} /></button>
        {:else if selectedSpot}
          <span class="summary-name" title={selectedSpot.label}>{selectedSpot.label}</span>
          <span class="summary-date" title="Preferred date">{dateLabel(selectedSpot)}{selectedSpot.date ? ' Ma' : ''}</span>
          <button class="btn edit-action" aria-label="Edit in grainatlas" disabled={!!oversight.viewAs || !imageTarget.project} title={oversight.viewAs ? READ_ONLY_REASON : editTitle}
            onclick={() => void editInAtlas(imageTarget, 'review')}><span class="edit-long">Edit in grainatlas</span><span class="edit-short">✎ Edit</span></button>
          <button class="btn edit-action" aria-label="Edit in UPbRPy Studio" disabled={!!oversight.viewAs || !selectedSpot.runId && !selectedSpot.sessionId}
            title={oversight.viewAs ? READ_ONLY_REASON : selectedSpot.runId || selectedSpot.sessionId ? 'Edit this spot\'s data reduction in UPbRPy Studio (S)' : 'Not measured yet'}
            onclick={() => void openInStudio({ session: selectedSpot!.sessionId, run: selectedSpot!.runId, acquisition: selectedSpot!.acquisitionId }, 'review')}><span class="edit-long">Edit in UPbRPy Studio</span><span class="edit-short"><span aria-hidden="true">✎</span> Studio</span></button>
        {:else}<span class="summary-name">Select a spot</span>{/if}
        <button class="btn" aria-label="Expand Spot metadata" title="Expand Spot metadata" onclick={expand}>⛶</button>
      </div>
    {/snippet}
    {#snippet spots()}
      <aside class="tree stack" aria-label="Samples and grains">
        <div class="row spot-filters"><input type="search" aria-label="Filter spots" placeholder="Filter spots…" bind:value={filter} />
          <button class="chip" aria-pressed={settings.reviewPlucked} onclick={() => void settings.update({ reviewPlucked: !settings.reviewPlucked })}>Plucked {pluckedCount}</button></div>
        {#if review.fractionNotice}<p class="small muted" role="status">{review.fractionNotice}</p>{/if}
        {#if review.fractionError}<p class="error small" data-testid="review-fractions-error">Could not read TIMS fractions: {review.fractionError}</p>{/if}
        <label class="group-option"><input type="checkbox" bind:checked={groupUnknown} onchange={() => review.groupView = true} /> Group unregistered by spot name</label>
        {#key scopeValue}
          <ReviewLayers bind:expanded={expandedLayers} scope={scopeValue} {groups} allGroups={scopeGroups} hidden={hiddenSpots} searching={!!filter.trim()} {active}
            onorder={keys => layerSampleOrder = keys} ongroup={layerGroup} onvisibility={setVisibility} ongrain={showGrain} onall={showAll} onclear={clearSelection} />
        {/key}
        {#if !plotted.length}<p class="small faint">{samplesShown.length===0?'No samples shown':'No spots match this view.'}</p>{/if}
      </aside>
    {/snippet}
    {#snippet plots()}
      <div class="plots stack" class:concordia={plot==='Concordia'} bind:this={plotRoot}>
        <SegmentedControl label="Review plots" size="small" wrap options={['Concordia','Geochemistry','Depth profile'].map(value => ({value,label:value}))} bind:value={plot} />
        {#if plot==='Concordia'}<ColourControl rows={plotted} legendOnly />{:else}<ColourControl rows={plotted} />{/if}
        {#if plot==='Concordia'}{#if samplesShown.length===0}<p class="muted small">No samples shown</p>{/if}{#key runContext}<ConcordiaPlot bind:mode={concordiaMode} bind:viewport={concordiaViewport} bind:ellipses={concordiaEllipses} rows={plotRows} selected={review.selectedKey} onselect={selectSpot}
          hidden={hiddenSpots} onhide={hideSpots} onrestore={() => hiddenSpots = new Set()}>{#snippet colour()}<ColourControl rows={plotted} selectOnly />{/snippet}</ConcordiaPlot>{/key}
        {:else if plot==='Geochemistry'}<GeochemistryPlot bind:mineral={geochemView.mineral} bind:materialSeen={geochemView.materialSeen} bind:panels={geochemView.panels} bind:maximized={geochemView.maximized} bind:viewports={geochemView.viewports} {material} catalogueRows={scopeRows} rows={plotRows} shownCount={shown.length} selected={review.selectedKey} onselect={selectSpot} />
        {:else if samplesShown.length===0}<p class="muted small">No samples shown</p>
        {:else if review.selected && shownKeys.has(review.selected.key)}<DepthPlot bind:viewport={depthViewport} bind:chosen={depthChosen} bind:x={depthAxis} bind:search={depthSearch} />
        {:else}<p class="muted small">Select a visible spot to view its depth profile.</p>{/if}
      </div>
    {/snippet}
    {#snippet details()}
      <aside class="details stack" aria-label="Spot details" data-testid="review-details">{#if review.region}<RegionSummary />{:else}<SpotDetails />{/if}</aside>
    {/snippet}
  </ReviewDock>
  </div>
  </div>
  {/if}
</section>
<style>
  .trace-back {flex:none;gap:8px;padding:5px 12px;min-width:0;border-bottom:1px solid var(--hairline);}.trace-back p {margin:0;overflow-wrap:anywhere;}

  /* Keep the workspace's paint containment below header search results. */
  .sample-workspace {position:relative;z-index:0;display:flex;flex:1;min-height:0;min-width:0;overflow:hidden;}
  .la-review{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0;overflow:hidden}
  .review {overflow:hidden;}
  .image-heading {display:flex;align-items:center;gap:3px;overflow:hidden;white-space:nowrap;min-width:0;font-size:var(--font-label);}
  .image-heading > span {flex:none;}
  .image-heading .image-samples {flex:0 1 auto;min-width:0;max-width:40%;overflow:hidden;text-overflow:ellipsis;}
  .mount-title {display:block;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;}
  @container (max-width:600px) { .image-heading .image-samples {display:none;} }
  @container (max-width:480px) { .image-heading:has(.mount-title) > span {display:none;} }
  .mount-title:hover {text-decoration:underline;}
  .mount-title:focus-visible {outline:2px solid var(--focus);outline-offset:1px;}
  .atlas-edit {font-size:var(--font-label);padding:2px 8px;gap:4px;white-space:nowrap;border-radius:var(--radius-sm);}
  .mount-samples {flex:none;font-size:var(--font-label);padding:2px 6px;gap:4px;border-radius:var(--radius-sm);}
  @container (max-width:480px) {
    .mount-samples {width:28px;padding:0;justify-content:center;}
    .mount-samples span {display:none;}
  }
  .edit-short {display:none;}
  .details-summary {display:flex;align-items:center;gap:5px;min-width:0;height:100%;padding:0 4px;background:var(--accent-soft);font-size:var(--font-label);white-space:nowrap;}
  .summary-name {flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;}
  .region-rail {border:0;background:transparent;color:inherit;font:inherit;padding:0;text-align:left;cursor:pointer;}
  .region-rail:hover {text-decoration:underline;}
  .region-rail:focus-visible {outline:2px solid var(--focus);outline-offset:1px;}
  .summary-date,.details-summary .btn {flex:none;}
  .details-summary .btn {min-height:var(--control-compact);height:var(--control-compact);font-size:var(--font-label);padding:1px 4px;border-radius:var(--radius-sm);}
  @container (max-width:360px) {
    .details-summary .edit-long {display:none;}
    .details-summary .edit-short {display:inline;}
    .atlas-edit .edit-long {display:none;}
    .atlas-edit .edit-short {display:inline;}
  }
  .refresh-database {font-size:var(--font-title);width:var(--control-height);padding:0;justify-content:center;white-space:nowrap;}
  .refresh-feedback {margin:0;overflow-wrap:anywhere;}
  .refresh-feedback:empty {position:absolute;}
  .layout-presets {display:none;align-items:center;gap:4px;flex-wrap:wrap;}
  .layout-toggle {display:inline-flex;} .layout-drawer {display:flex;gap:6px;align-items:center;}
  .layout-presets .chip {font-size:var(--font-label);padding:3px 7px;}
  .toolbar {position:relative;z-index:1;display:flex;flex-direction:column;gap:8px;padding:8px 12px 7px;border-radius:0;flex:none;min-width:0;border:0;border-bottom:1px solid var(--hairline);box-shadow:none;}
  label {display:flex;align-items:center;gap:4px;font-size:var(--font-label);min-width:0;}
  .selection-bar {display:flex;align-items:flex-start;gap:5px 12px;flex-wrap:wrap;max-height:86px;overflow:auto;min-width:0;padding:4px;}
  .sample-bar,.selection-actions {display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0;}
  .selection-bar .chip {padding:2px 7px;font-size:var(--font-label);border-radius:var(--radius-sm);}
  .sample-toggle {position:relative;min-width:0;max-width:100%;}
  .selection-bar .sample-chip {max-width:240px;width:100%;padding-right:42px;}.sample-chip span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.sample-chip i {width:9px;height:9px;border-radius:50%;flex:none;}.sample-chip small {color:var(--text-muted);}
  .selection-bar .sample-only {position:absolute;right:3px;top:50%;transform:translateY(-50%);padding:0 4px;font-size:var(--font-label);opacity:0;pointer-events:none;}
  .spot-filters {flex-wrap:wrap;gap:4px;} .spot-filters input {min-width:0;flex:1 1 100px;width:100%;font-size:var(--font-label);}
  .spot-filters .chip {border-radius:var(--radius-sm);}
  .sample-toggle:hover .sample-only,.sample-toggle:focus-within .sample-only {opacity:1;pointer-events:auto;}
  .sample-chip:focus-visible,.sample-only:focus-visible,.section-label:focus-visible {outline:2px solid var(--focus);outline-offset:2px;}
  .section-label {font-size:var(--font-label);text-transform:none;letter-spacing:normal;color:var(--text-muted);}
  .section-label[aria-pressed='mixed'] {background:var(--accent-soft);border-style:dashed;}
  .tree,.plots,.details {flex:1;padding:8px;min-height:0;min-width:0;gap:8px;}
  .tree {overflow-y:auto;overflow-x:hidden;}
  /* A wrapped server error must not consume the tree's entire pointer area.
     Keep the full message scrollable along with the filters at short heights. */
  .tree :global(.layer-tree) {flex-shrink:0;min-height:calc(3 * var(--control-compact));}
  .tree .error {overflow-wrap:anywhere;}
  .group-option {font-size:var(--font-label);align-items:flex-start;}
  .plots {overflow:auto;background:var(--glass);padding:4px;gap:4px;}.details {overflow-y:auto;overflow-x:hidden;overflow-wrap:anywhere;}
  .plots.concordia :global(.chart.compact) {min-height:0;flex:1 1 0%;}
  .notice {margin:0;padding:4px 12px;}
  :global(.review .wrap) {flex-wrap:wrap;}
  :global(.review .plots label) {display:inline-flex;align-items:center;gap:4px;font-size:var(--font-label);min-width:0;max-width:100%;}
  :global(.review .plots select) {max-width:175px;min-width:0;}
  :global(.review .plots p) {margin:0;}
  @media (max-width:1100px) {
    .layout-presets {display:none;}
    .layout-toggle {display:inline-flex;}
    .layout-drawer {display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:6px;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--accent-soft);}
  }
</style>
