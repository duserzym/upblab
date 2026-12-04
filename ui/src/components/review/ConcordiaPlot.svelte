<script lang="ts">
  import { usageRead, usageSave } from '../../lib/usage-settings.svelte';
  import Facts from '../ui/Facts.svelte';
  import { referenceBand } from '../../lib/chart-colors';
  import { commonPbMarker, type CommonPbMarker } from '../../lib/common-pb';
  import { frameCommonPb } from './common-pb-framing';
  import { GRAIN_COLOUR, type GrainColourContext } from '../../lib/grain-colour';
  import { focusedMarks } from './plot-focus';
  import { markBounds } from './plot-bounds';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { getContext, type Snippet } from 'svelte';
  import Plot from './Plot.svelte';
  import DecayCaption from './DecayCaption.svelte';
  import { envelopeForX } from '../../lib/concordia-envelope';
  import { viewerRead, viewerSave, viewerScope } from '../../lib/viewer-settings.svelte';
  import { untrack } from 'svelte';
  import type { Mark } from './plot-data';
  import { PLOT_VISIBILITY, plotVisibility, type PlotVisibility } from './plot-visibility';
  import { ratioMarks } from './plot-data';
  import { mainClusterBounds } from './concordia-framing';
  import { clusterBounds, contains, type Bounds } from './plot-viewport';
  import { concordia, EARTH_AGE, visibleConcordiaAges, type ConcordiaMode } from '../../lib/concordia';
  import { layoutConcordiaLabels, prepareConcordiaLabelCurve, type GuideLayout } from '../../lib/concordia-labels';
  import { sampleCurve } from '../../lib/concordia-geometry';
  import type { Point } from '../../lib/concordia';
  import type { ReviewSpot } from '../../lib/review-data';
  let { rows, selected, mode = $bindable(), hidden, onhide, onrestore, onselect, viewer = 'review-la-band', viewport=$bindable(null), ellipses=$bindable(true), styleMarks, clusterOnly, oncluster, compact = false, extra }: {
    extra?: Snippet;
    compact?: boolean;
    viewport?: Bounds|null;
    ellipses?: boolean;
    oncluster?: () => void;
    viewer?: string;
    styleMarks?: (marks: Mark[]) => Mark[];
    clusterOnly?: ReviewSpot[];
    rows: ReviewSpot[];
    selected: string | null;
    mode: ConcordiaMode;
    hidden: Set<string>;
    onhide: (keys: string[]) => void;
    onrestore: () => void;
    onselect: (s: ReviewSpot) => void;
  } = $props();
  const grainColour=getContext<GrainColourContext | undefined>(GRAIN_COLOUR);
  const visibility = getContext<PlotVisibility | undefined>(PLOT_VISIBILITY);
  const savedDiagram=$derived(usageRead(viewer.replace(/-band$/, '')).diagram);
  $effect(()=>{const value=savedDiagram;void bandOwner;untrack(()=>{if(viewer!=='compile-band')mode=value;});});
  let decayBand = $state(false);
  const bandOwner = $derived(viewerScope(viewer));
  const storedBand = $derived(viewerRead(viewer));
  $effect(() => { void bandOwner; const value = storedBand; untrack(() => decayBand = value === 'true'); });
  const background = $derived(decayBand ? (bounds: Bounds) => { const b = envelopeForX(mode, bounds.x); return b ? [{upper:b.upper,lower:b.lower,color:referenceBand}] : []; } : undefined);
  let boxed = $state.raw(new Set<string>());
  let more = $state(false);
  let moreControls = $state<HTMLDivElement>();
  // Keep each diagram's reactive dependencies stable across mode switches.
  // A stale hidden diagram is recomputed only when it is shown again.
  const wetherillMarks = $derived(ratioMarks(rows, 'wetherill'));
  const twMarks = $derived(ratioMarks(rows, 'tw'));
  const rawMarks = $derived(mode === 'tw' ? twMarks : wetherillMarks);
  const allMarks = $derived(styleMarks ? styleMarks(rawMarks) : rawMarks);
  const shown = $derived(plotVisibility({ marks: allMarks, hidden: new Set([...hidden, ...(visibility?.hidden() ?? [])]) }).marks);
  let showCommonPb = $state(true);
  const commonPb = $derived.by(() => {
    const found = new Map<string,CommonPbMarker>();
    for(const mark of shown)if(mark.spot.commonPb){const m=commonPbMarker(mark.spot.commonPb);if(m)found.set(m.key,m);}
    return [...found.values()];
  });
  const pbShown = $derived(mode === 'tw' && showCommonPb ? commonPb : []);
  const points = $derived(shown.map(m => m.point!));
  const clusterKeys = $derived(clusterOnly?.length ? new Set(clusterOnly.map(r=>r.key)) : null);
  const cluster = $derived(compact ? mainClusterBounds(clusterKeys ? shown.filter(m=>clusterKeys.has(m.spot.key)) : shown, mode, decayBand) : clusterBounds(points));
  let clusterFramed = $state(false);
  const outside = $derived(viewport ? points.filter(p => !contains(viewport!, p)).length : 0);
  const boxedKeys = $derived(shown.filter(m => boxed.has(m.spot.key)).map(m => m.spot.key));
  const marks = $derived(ellipses && !boxedKeys.length ? allMarks : allMarks.map(m => ({
    ink:m.ink,opacity:m.opacity,ellipseFillOpacity:m.ellipseFillOpacity,markerFillOpacity:m.markerFillOpacity,filterNote:m.filterNote,layer:m.layer,strokeWidth:m.strokeWidth,dash:m.dash,marker:m.marker,spot: m.spot, point: m.point, ellipse: ellipses ? m.ellipse : undefined,
    get polygon() { return ellipses ? m.polygon : undefined; }, boxed: boxed.has(m.spot.key),
  })));
  // The inverse U/Pb coordinate is unbounded as age approaches zero.
  const [youngX] = concordia(100e6, 'tw');
  const [, oldY] = concordia(EARTH_AGE, 'tw');
  const earthView: Bounds = { x: [0, youngX * 1.08], y: [0, oldY * 1.1] };
  const [oldWetherillX, oldWetherillY] = concordia(EARTH_AGE);
  const fitted = $derived(pbShown.length ? frameCommonPb(markBounds(focusedMarks(shown,grainColour?.fitKeys?.()),[],false,false,earthView,compact),pbShown) : undefined);
  const wetherillView: Bounds = { x: [0, oldWetherillX * 1.08], y: [0, oldWetherillY * 1.08] };

  function guidesForBounds(bounds: Bounds, toScreen: (p: Point) => Point, layout: GuideLayout) {
    const ages = visibleConcordiaAges(bounds.x, bounds.y, mode);
    const references = pbShown.map(m => ({path:m.twoSigma === null ? [] : [[0,m.value-m.twoSigma],[0,m.value+m.twoSigma]] as Point[],point:[0,m.value] as Point,label:m.label}));
    if (!ages) return references;
    const path = sampleCurve(t => concordia(t, mode), ages[0], ages[1], toScreen);
    // Common-Pb captions share the canvas. The sample legend lives outside it.
    const avoid = references.map(ref => {
      const p = toScreen(ref.point), w = layout.measure(ref.label);
      const left = Math.max(layout.area.left + 2, Math.min(p[0] + 4, layout.area.right - w - 2));
      const bottom = Math.max(layout.area.top + layout.height, p[1] - 4);
      return {left, right:left+w, top:bottom-layout.height, bottom};
    });
    const labels = layoutConcordiaLabels({...layout, avoid, ages, mode, toScreen, geometry:prepareConcordiaLabelCurve(path.map(toScreen),layout.area)});
    return [...references, {path}, ...labels.map(({age, label, box}) => ({path:[], point:concordia(age, mode), label, labelBox:box}))];
  }

  function focusTims() {
    const keys = new Set(clusterOnly?.map(r=>r.key));
    const bounds = mainClusterBounds(shown.filter(m=>keys.has(m.spot.key)), mode, decayBand);
    if (!bounds) return;
    viewport = frameCommonPb(bounds,pbShown);
    clusterFramed = true;
    oncluster?.();
  }
  function setMode(next: ConcordiaMode) {
    if (next === mode) return;
    mode = next;
    void usageSave(viewer.replace(/-band$/, ''),{diagram:next});
    viewport = null;
    boxed = new Set();
  }
  function selectBox(bounds: Bounds) {
    boxed = new Set(shown.filter(m => contains(bounds, m.point!)).map(m => m.spot.key));
  }
  function hideBox() {
    onhide(boxedKeys);
    boxed = new Set();
  }
  function escape(event: KeyboardEvent) {
    if (more && moreControls?.getClientRects().length && event.key === 'Escape' && !event.defaultPrevented && !document.querySelector(':popover-open')) { more = false; event.preventDefault(); }
  }
</script>
<svelte:window onkeydown={escape} />
{#snippet extraControls()}
  {@render extra?.()}
    {#if mode === 'tw'}
    <button class="btn plot-control" title="Fit the reference curve from 100 to 4540 Ma" onclick={() => viewport = earthView}>Earth-age view</button>
  {/if}
  <button class="btn plot-control" disabled={!cluster} title={compact?"Fit all non-outlier fractions and their full 2σ ellipses":"Fit the middle of the distribution, leaving extremes outside the view"} onclick={() => {viewport = cluster ? frameCommonPb(cluster,pbShown) : null; clusterFramed = true; if(clusterOnly?.length)oncluster?.();}}>Fit cluster</button>
  <button class="btn plot-control" aria-pressed={ellipses} title="Show or hide the 2σ uncertainty ellipses" onclick={() => ellipses = !ellipses}>2σ ellipses</button>
  <IconButton size="small" icon="hide" label="Hide selected" disabled={!selected || !shown.some(m => m.spot.key === selected)} onclick={() => selected && onhide([selected])} />
  {#if boxedKeys.length}
    <button class="btn plot-control" onclick={hideBox}>Hide boxed ({boxedKeys.length})</button>
    <IconButton size="small" icon="close" label="Clear box" onclick={() => boxed = new Set()} />
  {/if}
  {#if hidden.size}<button class="btn plot-control" onclick={onrestore}>Show hidden ({hidden.size})</button>{/if}
  <span class="faint small" aria-live="polite"><Facts values={{Plotted: `${shown.length}/${allMarks.length}`, 'Outside view': outside || null}} /></span>

  {#if compact && clusterOnly}<button class="btn plot-control" disabled={!clusterOnly.length} onclick={focusTims}>TIMS cluster</button>{/if}
{/snippet}
{#snippet compactToolbar()}
  <SegmentedControl label="Concordia diagram" size="small" options={[{value:'wetherill',label:'W',ariaLabel:'Wetherill',title:'Wetherill'},{value:'tw',label:'T-W',ariaLabel:'Tera-Wasserburg',title:'Tera-Wasserburg'}]} value={mode} onchange={value => setMode(value as ConcordiaMode)} />
  <DecayCaption active={decayBand} />
  <label class="band-option" title="Concordia uncertainty (decay constants)"><input type="checkbox" aria-label="Concordia uncertainty (decay constants)" checked={decayBand} onchange={e => { decayBand=e.currentTarget.checked; void viewerSave(viewer,String(decayBand)); }} />Band</label>
{/snippet}
{#snippet controls(secondaryNavigation: Snippet)}
<div class="row controls">
  <DecayCaption active={decayBand} /><span>Diagram</span><SegmentedControl label="Concordia diagram" size="small" wrap options={[{value:'wetherill',label:'Wetherill'},{value:'tw',label:'Tera-W.',ariaLabel:'Tera-Wasserburg'}]} value={mode} onchange={value => setMode(value as ConcordiaMode)} />
  {#if clusterOnly}<button class="btn plot-control" disabled={!clusterOnly.length} onclick={focusTims}>TIMS cluster</button>{/if}
  <button class="btn plot-control more" aria-label="More plot controls" aria-expanded={more} aria-controls="plot-more-controls" onclick={() => more = !more}>More…</button>
  <div id="plot-more-controls" bind:this={moreControls} class="secondary" class:expanded={more}>
  {@render extraControls()}
  <div class="secondary-navigation">{@render secondaryNavigation()}</div>
  </div>
</div>
{/snippet}
{#if !compact}<label class="band-option"><input type="checkbox" checked={decayBand} onchange={e => { decayBand = e.currentTarget.checked; void viewerSave(viewer, String(decayBand)); }} />Concordia uncertainty (decay constants)</label>{/if}
{#if mode === 'tw' && commonPb.length}<div class="common-pb-legend" aria-label="Common Pb plot legend">
  <button class="btn plot-control" aria-pressed={showCommonPb} onclick={()=>{showCommonPb=!showCommonPb;viewport=null;}}>Common Pb markers</button>
  {#each commonPb as m}<span class="small" data-testid="common-pb-marker">{m.label}: 207Pb/206Pb {m.value} ± {m.twoSigma ?? 'not recorded'} (2σ), at 238U/206Pb = 0</span>{/each}
</div>{/if}
<Plot fitBounds={fitted} {compact} toolbar={compactToolbar} overflow={extraControls} legend={!compact} {controls} backgroundForBounds={background} bandTitle={decayBand ? 'Decay-constant uncertainty band. See the decay constants info in the toolbar.' : ''} {marks} {hidden} {guidesForBounds} emptyBounds={mode === 'tw' ? earthView : wetherillView} {selected} {onselect} bind:viewport onbox={selectBox} ontoggle={spot => onhide([spot.key])}
  xLabel={mode === 'tw' ? '238U/206Pb' : '207Pb/235U'} yLabel={mode === 'tw' ? '207Pb/206Pb' : '206Pb/238U'} />
<style>
  .common-pb-legend{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap;max-height:74px;overflow:auto;flex:none;font-size:var(--font-label);overflow-wrap:anywhere;min-width:0}.common-pb-legend span{min-width:0;max-width:100%;}
  .band-option{font-size:var(--font-label);display:flex;align-items:center;gap:4px;flex:none;min-height:22px;}
  .plot-control { border-radius: var(--radius-sm); font-size:var(--font-label); padding: 3px 7px; transition: none; }
  .plot-control:active:not(:disabled) { transform: none; background-image: linear-gradient(var(--press), var(--press)); }
  .plot-control[aria-pressed=true] { color: var(--accent); background: var(--accent-soft); border-color: var(--accent); }
  .controls {gap:5px;align-items:center;flex:none;min-width:0;}
  .secondary {display:contents;}
  .more,.secondary-navigation {display:none;}
  @container (max-width:760px) {
    .more {display:inline-flex;}
    .secondary {display:none;}
    .secondary.expanded {display:flex;flex-wrap:wrap;align-items:center;gap:5px;flex:1 0 100%;padding:6px;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--accent-soft);}
    .secondary-navigation {display:contents;}
  }
</style>
