<script lang="ts">
  import { measurePlotTooltip, placePlotTooltip, type TooltipSize } from './plot-tooltip';
  import { GRAIN_COLOUR, grainMarks, type GrainColourContext } from '../../lib/grain-colour';
  import { canvasColor, storedNeutralInk } from '../../lib/chart-colors';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { containedPopover } from '../../lib/contained-popover';
  import { editInAtlas, openInStudio } from '../../lib/apps.svelte';
  import uPlot from 'uplot';
  import { untrack, getContext, tick, type Snippet } from 'svelte';
  import { review } from '../../lib/review.svelte';
  import 'uplot/dist/uPlot.min.css';
  import { settings } from '../../lib/settings.svelte';
  import { dateLabel, type ReviewSpot } from '../../lib/review-data';
  import { labelDensity, type GuideLayout, type LabelBox } from '../../lib/concordia-labels';
  import { traceEllipse, mapEllipse, ellipseExtents, type Ellipse } from '../../lib/concordia-geometry';
  import { frameQueue } from '../../lib/animation-frame';
  import { hitGrid, type HitPoint } from './plot-hit';
  import { currentTargets, reconcileTargets, type PointTarget } from './plot-targets';
  import { markBounds, padBoundsForPixels } from './plot-bounds';
  import type { Point } from '../../lib/concordia';
  import { color, isotopeLabel, type Mark, type Guide, type Band } from './plot-data';
  import { PLOT_VISIBILITY, plotVisibility, type PlotVisibility, type DrawnCounts, type DrawnSummary } from './plot-visibility';
  import { focusedMarks, offscaleGroups } from './plot-focus';
  import { niceTicks, tickText } from './plot-ticks';
  import { calendarTicks } from './plot-calendar';
  import { observePlotSize, readPlotSize } from './plot-size';
  import { aspectBounds, panBounds, zoomBounds, type Bounds, type DragTool, type ZoomAxis } from './plot-viewport';
  let { lockAspect = false, aspectKey = '', followGrain = true, marks, guidesForBounds, backgroundForBounds, bandTitle = '', emptyBounds, fitBounds, bands = [], hidden = new Set<string>(), selected, onselect, xLabel, yLabel, logX = false, logY = false, xTicks = [], xValueFormat, xCalendar = false, fitPadding = 0, yAxisInset = 0, plotLabel = 'Concordia', pointActions = true, hoverSummary = false, legend = true, sharedHover = true, keyboardPoints = sharedHover, viewport = $bindable(null), onbox, ontoggle, controls, compact = false, readableAxes = false, toolbar, toolbarMinWidth = 230, overflow }: {
    lockAspect?: boolean;
    aspectKey?: string;
    followGrain?: boolean;
    controls?: Snippet<[Snippet]>;
    compact?: boolean;
    readableAxes?: boolean;
    toolbar?: Snippet<[number]>;
    toolbarMinWidth?: number;
    overflow?: Snippet<[number]>;
    marks: Mark[];
    guidesForBounds?: (bounds: Bounds, toScreen: (p: Point) => Point, layout: GuideLayout) => Guide[];
    backgroundForBounds?: (bounds: Bounds) => Band[];
    bandTitle?: string;
    emptyBounds?: Bounds;
    fitBounds?: Bounds;
    bands?: Band[];
    hidden?: ReadonlySet<string>;
    selected: string | null;
    onselect: (spot: ReviewSpot) => void;
    xLabel: string;
    yLabel: string;
    logX?: boolean;
    logY?: boolean;
    xTicks?: string[];
    xValueFormat?: (value: number) => string;
    /** Calendar dates stored as UTC epoch days, with measured tick spacing. */
    xCalendar?: boolean;
    /** Extra room for marker rings and uncertainty caps in the fitted view. */
    fitPadding?: number;
    yAxisInset?: number;
    plotLabel?: string;
    pointActions?: boolean;
    hoverSummary?: boolean;
    legend?: boolean;
    sharedHover?: boolean;
    keyboardPoints?: boolean;
    viewport?: Bounds | null;
    onbox?: (bounds: Bounds) => void;
    ontoggle?: (spot: ReviewSpot) => void;
  } = $props();
  const visibility = getContext<PlotVisibility | undefined>(PLOT_VISIBILITY);
  const grainColour = getContext<GrainColourContext | undefined>(GRAIN_COLOUR);
  const colouredMarks = $derived(followGrain && grainColour?.mode() === 'grain' ? grainMarks(marks, grainColour.styles?.()) : marks);
  const hiddenKeys = $derived(new Set([...hidden, ...(visibility?.hidden() ?? [])]));
  const data = $derived(plotVisibility({ marks: colouredMarks, bands, samples: visibility?.samples(), hidden: hiddenKeys }));
  const filterNotes = $derived(new Map(data.marks.flatMap(m=>m.filterNote?[[m.spot.key,m.filterNote] as const]:[])));
  const renderedStyles = $derived(new Map(data.marks.map(m=>[m.spot.key,JSON.stringify({ink:m.ink??color(m.spot.sampleName),marker:m.marker,dash:m.dash,strokeWidth:m.strokeWidth})])));
  const visibleKeys = $derived(new Set(data.marks.map(m => m.spot.key)));
  const navigationId = $props.id();
  let navigationAnchor = $state<HTMLButtonElement>();
  let menu = $state<HTMLDivElement>();
  let menuAnchor = $state<HTMLElement>();
  let menuSpot = $state<ReviewSpot | null>(null);
  async function openMenu(spot: ReviewSpot, anchor: HTMLElement) {
    if (!pointActions) return;
    onselect(spot);
    menuSpot = spot; menuAnchor = anchor;
    await tick();
    // Selecting scrolls the Spots list to the spot; containedPopover closes
    // on any scroll, so open once that scroll has happened.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (!menu || menuSpot !== spot) return;
    if (!menu.matches(':popover-open')) menu.showPopover();
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    // A manual popover: WebKit fires contextmenu on mouse-down, and an auto
    // popover would be light-dismissed by the mouse-up that follows.
    document.removeEventListener('pointerdown', outside, true);
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  }
  function outside(event: PointerEvent) {
    if (menu?.contains(event.target as Node)) return;
    closeMenu();
  }
  function closeMenu() {
    document.removeEventListener('pointerdown', outside, true);
    if (menu?.matches(':popover-open')) menu.hidePopover();
  }
  $effect(() => () => document.removeEventListener('pointerdown', outside, true));
  function menuKey(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(); menuAnchor?.focus(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const buttons = [...(menu?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && ['e', 's'].includes(event.key.toLowerCase())) {
      event.preventDefault(); event.stopPropagation(); act(event.key.toLowerCase() === 'e' ? 'atlas' : 'studio');
    }
  }
  function act(action: 'atlas' | 'studio' | 'images' | 'hide') {
    const spot = menuSpot;
    closeMenu();
    if (!spot) return;
    const atlas = { project: spot.atlasProjectId, mount: spot.mountId, spot: spot.atlasSpotId };
    if (action === 'atlas' && spot.atlasProjectId) void editInAtlas(atlas, 'review');
    if (action === 'studio' && (spot.sessionId || spot.runId)) void openInStudio({ session: spot.sessionId, run: spot.runId, acquisition: spot.acquisitionId }, 'review');
    if (action === 'hide') ontoggle?.(spot);
  }
  const visible = getContext<() => boolean>('upbstudio.review-visible') ?? (() => true);
  let host = $state<HTMLDivElement>();
  let width = $state(400), height = $state(300);
  let instance = $state.raw<uPlot>();
  let tool = $state<DragTool>('pan');
  let zoomAxis = $state<ZoomAxis>('both');
  let box = $state<{ start: Point; end: Point } | null>(null);
  const tools: { id: DragTool; label: string; title: string }[] = [
    { id: 'pan', label: 'Pan', title: 'Drag to move the view' },
    { id: 'zoom', label: 'Box zoom', title: 'Drag a rectangle to zoom to its bounds' },
    { id: 'select', label: 'Box select', title: 'Drag a rectangle to select the spots whose centers are inside' },
  ];
  let targets = $state.raw<PointTarget[]>([]);
  let chart = $state<HTMLDivElement>();
  let overlay = $state<HTMLCanvasElement>();
  let gesturing = $state(false);
  let paintHover = () => {};
  $effect(() => { void review.hoveredKey; void hovered; paintHover(); });
  let bandHovered = $state(false);
  let hovered = $state<ReviewSpot | null>(null);
  let tooltip = $state({ x: 0, y: 0 });
  let ageLabelBoxes: LabelBox[] = [];
  let tooltipSize:TooltipSize={width:0,height:0};
  let hoveredPoint={x:0,y:0};
  function placeTooltip(){
    const next=placePlotTooltip(hoveredPoint.x,hoveredPoint.y,width,height,tooltipSize,ageLabelBoxes);
    if(tooltip.x!==next.x||tooltip.y!==next.y)tooltip=next;
  }
  function mountedTooltip(node:HTMLElement){return measurePlotTooltip(node,size=>{tooltipSize=size;placeTooltip();});}
  $effect(() => { void selected; hovered = null; });
  function pointHover(target: {spot: ReviewSpot; x: number; y: number}) {
    setHover(target.spot, target.x, target.y);
  }
  function clearPointHover() {
    bandHovered = false;
    if (hovered) hovered = null;
    if (sharedHover && review.hoveredKey !== null) review.hoveredKey = null;
  }
  function setHover(spot: ReviewSpot | null, x: number, y: number) {
    if (hovered?.key !== spot?.key) hovered = spot;
    if (sharedHover && review.hoveredKey !== (spot?.key ?? null)) review.hoveredKey = spot?.key ?? null;
    hoveredPoint={x,y};
    if(spot)placeTooltip();
  }
  // Cached canvas targets may outlive the marks when a workspace is hidden.
  const pointTargets = $derived(currentTargets(targets, visibleKeys, visible()));
  let targetByKey = new Map<string, PointTarget>();
  const targetKeys = $derived(new Set(pointTargets.map(t => t.spot.key)));
  const targetElements = new Map<string, HTMLButtonElement>();
  let previousTargetSelection: string | null = null, previousTargetHover: string | null = null;
  let previousTargetList: typeof pointTargets | undefined;
  function placeTarget(target: PointTarget) {
    const node = targetElements.get(target.spot.key);
    // Keep the full 12 px target inside its live chart during a resize too.
    if (node) { node.style.left = `clamp(6px, ${target.x}px, calc(100% - 6px))`; node.style.top = `clamp(6px, ${target.y}px, calc(100% - 6px))`; }
  }
  function targetFlags(node: HTMLButtonElement, key: string) {
    targetElements.set(key, node);
    const target = targetByKey.get(key);
    if (target) placeTarget(target);
    untrack(() => {
      node.dataset.selected = String(selected === key);
      node.dataset.hovered = String(sharedHover && review.hoveredKey === key);
      node.tabIndex = (targetKeys.has(selected ?? '') ? selected === key : pointTargets[0]?.spot.key === key) ? 0 : -1;
    });
    return { destroy() { if (targetElements.get(key) === node) targetElements.delete(key); } };
  }
  $effect(() => {
    const key = selected, hover = sharedHover ? review.hoveredKey : null;
    const points = pointTargets;
    untrack(() => {
      if (previousTargetSelection !== key || previousTargetList !== points) {
        const old = previousTargetSelection ? targetElements.get(previousTargetSelection) : undefined;
        if (old) { old.dataset.selected = 'false'; old.tabIndex = -1; }
        const first = pointTargets[0] ? targetElements.get(pointTargets[0].spot.key) : undefined;
        if (first) first.tabIndex = -1;
        const current = key ? targetElements.get(key) : undefined;
        if (current) { current.dataset.selected = 'true'; current.tabIndex = 0; }
        else if (first) first.tabIndex = 0;
      }
      if (previousTargetHover !== hover || previousTargetList !== points) {
        if (previousTargetHover) { const node = targetElements.get(previousTargetHover); if (node) node.dataset.hovered = 'false'; }
        if (hover) { const node = targetElements.get(hover); if (node) node.dataset.hovered = 'true'; }
      }
      previousTargetSelection = key; previousTargetHover = hover; previousTargetList = points;
    });
  });
  $effect(() => {
    if (hovered && !visibleKeys.has(hovered.key)) clearPointHover();
    if (menuSpot && !visibleKeys.has(menuSpot.key)) { closeMenu(); menuSpot = null; }
  });
  $effect(() => {
    if (!visible() || !host)
      return;
    // Includes the mounted size, before the observer's asynchronous delivery.
    return observePlotSize(host, (w, h) => { width = w; height = h; });
  });
  const valid = (p: Point | null | undefined): p is Point => !!p && p.every(Number.isFinite) && (!logX || p[0] > 0) && (!logY || p[1] > 0);
  const fullBounds = $derived.by(() => {
    const fitted = fitBounds ?? markBounds(focusedMarks(data.marks,grainColour?.fitKeys?.()), data.bands, logX, logY, emptyBounds, compact);
    return fitPadding ? padBoundsForPixels(fitted, width - 80 - (yAxisInset ? 24 : 18) - yAxisInset - 14, height - 60, fitPadding) : fitted;
  });
  const requestedBounds = $derived(viewport ?? fullBounds);
  let aspect = $state<number | null>(null);
  let aspectInsets = $state({x:112,y:60});
  $effect(() => {
    void aspectKey;
    const locked = lockAspect;
    untrack(() => {
      if (!locked) {aspect = null; return;}
      const dpr = instance ? instance.ctx.canvas.width / instance.width : 1;
      const w = instance ? instance.bbox.width / dpr : Math.max(1, width - 112);
      const h = instance ? instance.bbox.height / dpr : Math.max(1, height - 60);
      // The reactive host size can be newer than the last uPlot render.
      // Insets must come from the same render as its drawing rectangle.
      aspectInsets = {x:(instance?.width ?? width) - w, y:(instance?.height ?? height) - h};
      aspect = (requestedBounds.x[1] - requestedBounds.x[0]) / (requestedBounds.y[1] - requestedBounds.y[0]) * h / w;
    });
  });
  const bounds = $derived(lockAspect && aspect ? aspectBounds(requestedBounds, Math.max(1,width - aspectInsets.x), Math.max(1,height - aspectInsets.y), aspect) : requestedBounds);
  let cancelNavigation = () => {};
  function resetDefault() {
    // Reset is a barrier: an older queued pan/up/wheel must not restore its
    // captured viewport after the fitted view has been selected.
    cancelNavigation();
    viewport = null; box = null; clearPointHover();
  }
  function fitAll() {
    resetDefault();
    if(grainColour?.fitKeys?.()){
      const all=markBounds(data.marks,data.bands,logX,logY,emptyBounds,compact);
      viewport=fitBounds?{x:[Math.min(all.x[0],fitBounds.x[0]),Math.max(all.x[1],fitBounds.x[1])],y:[Math.min(all.y[0],fitBounds.y[0]),Math.max(all.y[1],fitBounds.y[1])]}:all;
    }
  }
  const offscale=$derived(grainColour?.fitKeys?.()?offscaleGroups(data.marks,bounds):[]);
  // A Compile view change uses the same navigation barrier as Fit all.
  $effect(() => { if (grainColour?.fitKey) { grainColour.fitKey(); untrack(resetDefault); } });
  function zoom(factor: number, anchor: Point = [0.5, 0.5]) {
    viewport = zoomBounds(bounds, factor, anchor, zoomAxis);
  }

  $effect(() => {
    if (!visible() || !host)
      return;
    void settings.effectiveTheme;
    const css = getComputedStyle(document.documentElement);
    const labelPixels = parseFloat(css.getPropertyValue('--font-label')) || 13;
    const axis = css.getPropertyValue('--plot-axis').trim(), grid = css.getPropertyValue('--plot-grid').trim();
    const contrastInk=(ink:string)=>ink===storedNeutralInk?axis:canvasColor(css,ink);
    const pixel = (u: uPlot, p: Point): Point => [u.valToPos(p[0], 'x', true), u.valToPos(p[1], 'y', true)];
    const path = (u: uPlot, points: (Point | null)[], close = false) => {
      const ctx = u.ctx;
      ctx.beginPath();
      let pen = false;
      for (const p of points) {
        if (!valid(p)) {
          pen = false;
          continue;
        }
        const [x, y] = pixel(u, p);
        if (pen)
          ctx.lineTo(x, y);
        else
          ctx.moveTo(x, y);
        pen = true;
      }
      if (close)
        ctx.closePath();
    };
    const polygonPath = (target: Path2D, u: uPlot, points: Point[]) => {
      let pen = false;
      for (const p of points) {
        if (!valid(p)) { pen = false; continue; }
        const [x, y] = pixel(u, p);
        if (pen) target.lineTo(x, y); else target.moveTo(x, y);
        pen = true;
      }
      target.closePath();
    };
    let guideCache: { bounds: Bounds; width: number; height: number; source: typeof guidesForBounds; marks: Mark[]; left: number; top: number; guides: Guide[] } | undefined;
    let baseDrawn: DrawnSummary = Object.create(null);
    let hoveredMarks = new Map<string, Mark>();
    let cachedHit: (x: number, y: number, ellipses?: boolean) => ReviewSpot | null = () => null;
    type ProjectedMark = { mark: Mark; key: string; ink: string; series: string; centre?: Point; exact?: Ellipse; polygon?: Point[] };
    let projectionCache: { marks: Mark[]; bounds: Bounds; left: number; top: number; width: number; height: number; dpr: number; projected: ProjectedMark[] } | undefined;
    const drawHighlight = (u: uPlot, ctx: CanvasRenderingContext2D, mark: Mark) => {
      const dpr = u.ctx.canvas.width / u.width;
      ctx.globalAlpha = 1; ctx.strokeStyle = contrastInk(mark.ink ?? color(mark.spot.sampleName)); ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 2.5 * dpr;
      let rings = 0;
      if (mark.path) {
        const p = new Path2D(); let pen = false;
        for (const point of mark.path) {
          if (!valid(point)) { pen = false; continue; }
          const [x, y] = pixel(u, point);
          if (pen) p.lineTo(x, y); else p.moveTo(x, y);
          pen = true;
        }
        ctx.stroke(p);
        for (const point of mark.path) if (valid(point)) {
          const [x, y] = pixel(u, point); ctx.beginPath(); ctx.arc(x, y, 4 * dpr, 0, 2 * Math.PI); ctx.stroke(); rings++;
        }
      }
      if (mark.ellipse && !logX && !logY) { const p = new Path2D(); traceEllipse(p, mapEllipse(mark.ellipse, p => pixel(u, p))); ctx.stroke(p); }
      else if (mark.polygon) { const p = new Path2D(); polygonPath(p, u, mark.polygon); ctx.stroke(p); }
      if (valid(mark.point)) {
        const [x, y] = pixel(u, mark.point);
        ctx.beginPath(); ctx.arc(x, y, 3 * dpr, 0, 2 * Math.PI); ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 7 * dpr, 0, 2 * Math.PI); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 10 * dpr, 0, 2 * Math.PI); ctx.strokeStyle = axis; ctx.lineWidth = 2 * dpr; ctx.stroke(); rings += 2;
      }
      return rings;
    };
    const overlayHover = (u: uPlot) => {
      if (!overlay) return;
      const canvas = u.ctx.canvas;
      if (overlay.style.width !== `${u.width}px`) overlay.style.width = `${u.width}px`;
      if (overlay.style.height !== `${u.height}px`) overlay.style.height = `${u.height}px`;
      if (overlay.width !== canvas.width) overlay.width = canvas.width;
      if (overlay.height !== canvas.height) overlay.height = canvas.height;
      const ctx = overlay.getContext('2d')!;
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      const key = sharedHover ? review.hoveredKey : null;
      const mark = key ? hoveredMarks.get(key) : undefined;
      const drawn = { ...baseDrawn };
      if (mark) {
        ctx.save(); ctx.beginPath(); ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height); ctx.clip();
        const rings = drawHighlight(u, ctx, mark);
        ctx.restore();
        if (mark.spot.key !== selected && !mark.boxed) {
          const series = mark.seriesKey ?? mark.spot.sampleName;
          if (drawn[series]) drawn[series] = { ...drawn[series], rings: drawn[series].rings + rings };
        }
      }
      if (chart) chart.dataset.drawn = JSON.stringify(drawn);
    };
    const draw = (u: uPlot) => {
      const ctx = u.ctx, dpr = u.ctx.canvas.width / u.width;
      const drawn: DrawnSummary = Object.create(null);
      const count = (series: string, kind: keyof DrawnCounts, n = 1) => {
        const counts = drawn[series] ??= { points: 0, ellipses: 0, paths: 0, bands: 0, rings: 0, labels: 0 };
        counts[kind] += n;
      };
      ctx.save();
      ctx.beginPath();
      ctx.rect(u.bbox.left, u.bbox.top, u.bbox.width, u.bbox.height);
      ctx.clip();
      for (const b of [...(backgroundForBounds?.(bounds) ?? []), ...data.bands]) {
        // Keep null gaps: never bridge a missing stored sweep value.
        let upper: Point[] = [], lower: Point[] = [];
        let painted = false;
        const flush = () => { if (upper.length) {
          path(u, [...upper, ...lower.reverse()], true);
          painted = true;
          ctx.fillStyle = canvasColor(css, b.color);
          ctx.globalAlpha = 0.15;
          ctx.fill();
        } upper = []; lower = []; };
        b.upper.forEach((p, i) => { const q = b.lower[i]; if (valid(p) && valid(q)) {
          upper.push(p);
          lower.push(q);
        }
        else
          flush(); });
        flush();
        if (painted) count(b.seriesKey ?? '__unowned__', 'bands');
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = axis;
      ctx.lineWidth = dpr;
      const labels: { x: number; y: number; width: number }[] = [];
      if (!guideCache || guideCache.bounds !== bounds || guideCache.width !== u.bbox.width || guideCache.height !== u.bbox.height || guideCache.source !== guidesForBounds || guideCache.marks !== data.marks || guideCache.left !== u.bbox.left || guideCache.top !== u.bbox.top) {
        const toScreen = (p: Point): Point => { const q = pixel(u, p); return [q[0] / dpr, q[1] / dpr]; };
        const area = {left:u.bbox.left/dpr, top:u.bbox.top/dpr, right:(u.bbox.left+u.bbox.width)/dpr, bottom:(u.bbox.top+u.bbox.height)/dpr};
        // Built only when geometry changes; hover and selection reuse the layout.
        const occupied = () => data.marks.flatMap(m => {
          if (m.ellipse && !logX && !logY) {
            const [lo, hi] = ellipseExtents(mapEllipse(m.ellipse, toScreen));
            return [{left:lo[0], top:lo[1], right:hi[0], bottom:hi[1]}];
          }
          if (!valid(m.point)) return [];
          const p = toScreen(m.point), r = (m.markerSize ?? 6)/2;
          return [{left:p[0]-r, top:p[1]-r, right:p[0]+r, bottom:p[1]+r}];
        });
        let density: ReturnType<typeof labelDensity> | undefined;
        ctx.font = `${labelPixels * dpr}px system-ui`;
        guideCache = { bounds, width:u.bbox.width, height:u.bbox.height, left:u.bbox.left, top:u.bbox.top, source:guidesForBounds, marks:data.marks,
          guides:guidesForBounds?.(bounds, toScreen, {area, height:labelPixels*1.25, measure:text=>ctx.measureText(text).width/dpr, density:box=>(density ??= labelDensity(area,occupied()))(box)}) ?? [],
        };
      }
      const guides = plotVisibility({ marks: [], guides: guideCache.guides, hidden: hiddenKeys }).guides;
      ageLabelBoxes=guides.flatMap(g=>g.labelBox?[g.labelBox]:[]);
      if(hovered)placeTooltip();
      for (const guide of guides) {
        path(u,guide.path);ctx.stroke();
        if(guide.path.some(valid))count(guide.seriesKey??'__reference__','paths');
      }
      const pens = new Map<string, { stroke: Path2D; fill: Path2D; ellipseFill: Path2D; ellipseAlpha: number; markerAlpha: number; color: string; alpha: number; width: number; dash: number[] }>();
      // Selection changes only pens/dimming, so reuse pixel geometry and the hit grid.
      if (!projectionCache || projectionCache.marks !== data.marks || projectionCache.bounds !== bounds ||
          projectionCache.left !== u.bbox.left || projectionCache.top !== u.bbox.top || projectionCache.width !== u.bbox.width || projectionCache.height !== u.bbox.height || projectionCache.dpr !== dpr) {
        const hits: HitPoint<ReviewSpot>[] = [];
        hoveredMarks = new Map();
        const projected: ProjectedMark[] = [...data.marks].sort((a,b)=>(a.layer??0)-(b.layer??0)).map(mark => {
          const exact = mark.ellipse && !logX && !logY ? mapEllipse(mark.ellipse, p => pixel(u, p)) : undefined;
          const polygon = exact ? undefined : mark.polygon;
          hoveredMarks.set(mark.spot.key, mark);
          const centre = valid(mark.point) ? pixel(u, mark.point) : undefined;
          const positions = mark.point ? [mark.point] : mark.path ?? [];
          const hitEllipse = exact ? { centre: [(exact.centre[0] - u.bbox.left) / dpr, (exact.centre[1] - u.bbox.top) / dpr] as Point,
            a: [exact.a[0] / dpr, exact.a[1] / dpr] as Point, b: [exact.b[0] / dpr, exact.b[1] / dpr] as Point } : undefined;
          const hitPolygon = polygon?.filter(valid).map(p => { const q = pixel(u, p); return [(q[0] - u.bbox.left) / dpr, (q[1] - u.bbox.top) / dpr] as Point; });
          for (const p of positions) if (valid(p)) {
            const q = centre ?? pixel(u, p);
            hits.push({ point: [(q[0] - u.bbox.left) / dpr, (q[1] - u.bbox.top) / dpr], value: mark.spot, ellipse: hitEllipse, polygon: hitPolygon });
          }
          return { mark, exact, polygon, centre, key: mark.spot.key, ink: contrastInk(mark.ink ?? color(mark.spot.sampleName)), series: mark.seriesKey ?? mark.spot.sampleName };
        });
        cachedHit = hitGrid(hits, u.bbox.width / dpr, u.bbox.height / dpr);
        projectionCache = { marks: data.marks, bounds, ...u.bbox, dpr, projected };
      }
      const projected = projectionCache.projected, selectedKey = selected;
      const emphasis = projected.some(p => p.key === selectedKey || p.mark.boxed);
      // Two passes preserve selected/boxed priority; geometry is sorted by layer once per projection.
      for (const activePass of [false, true]) {
        pens.clear();
        for (const { mark, exact, polygon, key, ink, series, centre } of projected) {
          const active = key === selectedKey || !!mark.boxed;
          if (active !== activePass) continue;
          const alpha = (emphasis && !active ? 0.45 : 1) * (mark.opacity ?? 1), lineWidth = (active ? 2.5 : mark.strokeWidth ?? 1.2) * dpr;
          const penKey = `${ink}/${alpha}/${lineWidth}/${mark.ellipseFillOpacity??0}/${mark.layer??0}/${mark.markerFillOpacity??1}/${mark.dash?.join(",")??""}`;
          let pen = pens.get(penKey);
          if (!pen) { pen = { stroke: new Path2D(), fill: new Path2D(), ellipseFill: new Path2D(), ellipseAlpha: mark.ellipseFillOpacity??0, markerAlpha: mark.markerFillOpacity??1, color: ink, alpha, width: lineWidth, dash:mark.dash ?? [] }; pens.set(penKey, pen); }
          // Paths and bands keep their existing rendering and null-gap behaviour.
          ctx.globalAlpha = alpha; ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = lineWidth; ctx.setLineDash(mark.dash ?? []);
          if (mark.path) {
            if (mark.path.some(valid)) count(series, 'paths');
            path(u, mark.path); ctx.stroke();
            if (mark.errorCaps) {
              ctx.beginPath();
              for (const p of [mark.path[0], mark.path.at(-1)]) if (valid(p)) {
                const [x,y]=pixel(u,p);ctx.moveTo(x-5*dpr,y);ctx.lineTo(x+5*dpr,y);
              }
              ctx.stroke();
            }
            if (active) for (const p of mark.path) if (valid(p)) {
              const [x, y] = pixel(u, p); ctx.beginPath(); ctx.arc(x, y, 4 * dpr, 0, 2 * Math.PI); ctx.stroke(); count(series, 'rings');
            }
          }
          if (exact) { traceEllipse(pen.stroke, exact); if(pen.ellipseAlpha)traceEllipse(pen.ellipseFill,exact); count(series, 'ellipses'); }
          else if (polygon) { polygonPath(pen.stroke, u, polygon); if(pen.ellipseAlpha)polygonPath(pen.ellipseFill,u,polygon); if (polygon.some(valid)) count(series, 'ellipses'); }
          if (centre) {
            count(series, 'points');
            const [x, y] = centre;
            const r=(mark.markerSize??6)/2*dpr;
            if(mark.marker==='square') pen.fill.rect(x-r,y-r,2*r,2*r);
            else if(mark.marker==='triangle') {pen.fill.moveTo(x,y-r*1.3);pen.fill.lineTo(x+r,y+r);pen.fill.lineTo(x-r,y+r);pen.fill.closePath();}
            else if(mark.marker==='diamond') {pen.fill.moveTo(x,y-r*1.4);pen.fill.lineTo(x+r,y);pen.fill.lineTo(x,y+r*1.4);pen.fill.lineTo(x-r,y);pen.fill.closePath();}
            else if(mark.marker==='cross') {
              // Revision dashes belong to the path; the source marker stays solid.
              ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(x-r,y); ctx.lineTo(x+r,y); ctx.moveTo(x,y-r); ctx.lineTo(x,y+r); ctx.stroke();
            }
            else {pen.fill.moveTo(x+r,y);pen.fill.arc(x,y,r,0,2*Math.PI);}
          }
        }
        for (const pen of pens.values()) {
          ctx.globalAlpha = pen.alpha; ctx.strokeStyle = pen.color; ctx.fillStyle = pen.color; ctx.lineWidth = pen.width;
          if(pen.ellipseAlpha){ctx.globalAlpha=pen.alpha*pen.ellipseAlpha;ctx.fill(pen.ellipseFill);ctx.globalAlpha=pen.alpha;}
          ctx.setLineDash(pen.dash.map(v=>v*dpr)); ctx.stroke(pen.stroke); ctx.setLineDash([]); ctx.globalAlpha=pen.alpha*pen.markerAlpha; ctx.fill(pen.fill); ctx.globalAlpha=pen.alpha;
          if(pen.markerAlpha!==1){ctx.setLineDash(pen.dash.map(v=>v*dpr));ctx.stroke(pen.fill);ctx.setLineDash([]);}
        }
        if (activePass) for (const { mark, key, ink, series, centre } of projected) if ((key === selectedKey || mark.boxed) && centre) {
          const [x, y] = centre;
          ctx.globalAlpha = 1; ctx.strokeStyle = ink; ctx.lineWidth = 2.5 * dpr;
          ctx.beginPath(); ctx.arc(x, y, 7 * dpr, 0, 2 * Math.PI); ctx.stroke();
          ctx.beginPath(); ctx.arc(x, y, 10 * dpr, 0, 2 * Math.PI); ctx.strokeStyle = axis; ctx.lineWidth = 2 * dpr; ctx.stroke();
          count(series, 'rings', 2);
        }
      }
      ctx.globalAlpha=1;ctx.setLineDash([]);
      for (const guide of guides) {
        const series = guide.seriesKey ?? '__reference__';
        if (guide.point && valid(guide.point)) {
          const [x, y] = pixel(u, guide.point);
          ctx.font = `${labelPixels * dpr}px system-ui`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          const label = guide.label ?? '';
          const labelWidth = ctx.measureText(label).width;
          const labelX = guide.labelBox ? (guide.labelBox.left + 2) * dpr : Math.max(u.bbox.left + 2 * dpr, Math.min(x + 4 * dpr, u.bbox.left + u.bbox.width - labelWidth - 2 * dpr));
          const labelY = guide.labelBox ? (guide.labelBox.top + 2 + labelPixels) * dpr : Math.max(u.bbox.top + 10 * dpr, y - 4 * dpr);
          const accepted = !!guide.labelBox || x >= u.bbox.left && x < u.bbox.left + u.bbox.width && y >= u.bbox.top && y < u.bbox.top + u.bbox.height &&
              labels.every(p => labelX > p.x + p.width + 4 * dpr || labelX + labelWidth + 4 * dpr < p.x || Math.abs(labelY - p.y) > 14 * dpr);
          // As in Studio, a labelled age shows its marker only when its label fits.
          if (accepted || !label) {
            count(series, 'points');
            ctx.beginPath();
            ctx.arc(x, y, 2 * dpr, 0, 2 * Math.PI);
            ctx.fillStyle = axis;
            ctx.fill();
          }
          if (accepted) {
            ctx.save();ctx.globalAlpha=1;ctx.setLineDash([]);
            ctx.strokeStyle=canvasColor(css,'var(--plot-bg)');ctx.lineWidth=3*dpr;ctx.lineJoin='round';
            ctx.strokeText(label,labelX,labelY);ctx.fillStyle=axis;ctx.fillText(label,labelX,labelY);ctx.restore();
            if (label) count(series, 'labels');
            labels.push({ x: labelX, y: labelY, width: labelWidth });
          }
        }
      }
      ctx.restore();
      // Serialize once per draw, with one record per series (never per spot).
      baseDrawn = drawn;
      if (xCalendar && chart) {
        const labels = labelledDates;
        chart.dataset.xTicks = JSON.stringify(labels.map(t => ({text:t.label, left:u.valToPos(t.value,'x')-t.width/2, right:u.valToPos(t.value,'x')+t.width/2})));
      }
      overlayHover(u);
    };
    // Keyboard and pointer targets over each point, placed after uPlot has laid
    // out (its first layout runs in a microtask), relative to the chart box.
    const placeTargets = (u: uPlot) => {
      if (!gesturing) updateTargets(u);
    };
    const updateTargets = (u: uPlot) => {
      if (!chart) return;
      const dpr = u.ctx.canvas.width / u.width, left = u.bbox.left / dpr, top = u.bbox.top / dpr;
      const keyed = new Set<string>();
      const next = (keyboardPoints ? data.marks : []).flatMap(m => {
        if (keyed.has(m.spot.key)) return [];
        keyed.add(m.spot.key);
        const p = m.point ?? m.path?.find(valid);
        if (!valid(p)) return [];
        const x = left + u.valToPos(p[0], 'x'), y = top + u.valToPos(p[1], 'y');
        return x >= left && x <= left + u.bbox.width / dpr && y >= top && y <= top + u.bbox.height / dpr
          ? [{ spot: m.spot, x, y }] : [];
      });
      untrack(() => {
        const updated = reconcileTargets(targets, next, placeTarget);
        targetByKey = new Map(updated.map(target => [target.spot.key, target]));
        if (updated !== targets) targets = updated;
      });
    };
    // Log axes: label and grid only whole decades (uPlot's default draws every minor line).
    const decades = (_u: uPlot, splits: number[]) => splits.map(v => v != null && v > 0 && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9 ? v : null);
    const plotHost = host;
    const axisFont = `${getComputedStyle(host).getPropertyValue(readableAxes ? '--font-body' : '--font-label').trim() || '13px'} system-ui`;
    let labelledDates: ReturnType<typeof calendarTicks> = [];
    let calendarCache: {lo:number;hi:number;pixels:number;ticks:typeof labelledDates} | undefined;
    const calendarAxis = (u:uPlot, lo:number, hi:number) => {
      // Axis layout runs before uPlot resizes its canvas, on mount and resize.
      // Its coordinate transform already has the current CSS plot width.
      const pixels = Math.abs(u.valToPos(hi, 'x') - u.valToPos(lo, 'x'));
      if (calendarCache?.lo === lo && calendarCache.hi === hi && calendarCache.pixels === pixels) return calendarCache.ticks;
      const ticks = calendarTicks(lo, hi, pixels, text => {
        u.ctx.save(); u.ctx.font = axisFont; const measured = u.ctx.measureText(text).width; u.ctx.restore(); return measured;
      });
      calendarCache = {lo,hi,pixels,ticks}; return ticks;
    };
    const size = readPlotSize(plotHost);
    const opts: uPlot.Options = { ...size, padding: compact ? [10, 14, 0, yAxisInset] : undefined, series: [{}, { show: false }], scales: { x: { time: false, distr: logX ? 3 : 1, range: () => bounds.x }, y: { distr: logY ? 3 : 1, range: () => bounds.y } },
      axes: [{ label: isotopeLabel(untrack(() => xLabel)), ...(readableAxes ? {labelFont: `bold ${getComputedStyle(host).getPropertyValue('--font-heading').trim()} system-ui`} : {}), labelSize: readableAxes ? 24 : compact ? 18 : 20, size: readableAxes ? 36 : compact ? 32 : 42, stroke: axis, border: {show:true, stroke:axis, width:1}, grid: { show:true, stroke: grid }, ticks: { stroke: grid }, font: axisFont, ...(!logX ? {splits: (u,_axis,lo,hi) => niceTicks(lo,hi,u.bbox.width/devicePixelRatio), values: (_u, vals) => vals.map(v=>xValueFormat ? xValueFormat(v) : tickText(v, vals.length>1?vals[1]-vals[0]:1))} : {}), ...(xCalendar ? {splits:(u:uPlot,_axis:number,lo:number,hi:number)=>calendarAxis(u,lo,hi).map(t=>t.value), values:(u:uPlot,vals:number[])=>{labelledDates=calendarAxis(u,u.scales.x.min!,u.scales.x.max!).filter(t=>vals.includes(t.value));const labels=new Map(labelledDates.map(t=>[t.value,t.label]));return vals.map(v=>labels.get(v)??'');}} : {}), ...(logX && !xTicks.length ? { filter: decades, grid: { stroke: grid, filter: decades }, ticks: { stroke: grid, filter: decades } } : {}), ...(xTicks.length ? { splits: () => xTicks.map((_, i) => i), values: (_u: uPlot, vals: number[]) => vals.map(v => xTicks[v] ?? '') } : {}) },
        { label: isotopeLabel(untrack(() => yLabel)), ...(readableAxes ? {labelFont:`bold ${getComputedStyle(host).getPropertyValue('--font-heading').trim()} system-ui`} : yAxisInset ? {labelFont:`bold ${axisFont}`} : {}), labelSize: readableAxes || yAxisInset ? 24 : 18, size: readableAxes ? 94 : 80, stroke: axis, border: {show:true, stroke:axis, width:1}, grid: { show:true, stroke: grid }, ticks: { stroke: grid }, font: axisFont, ...(!logY ? {splits: (u,_axis,lo,hi) => niceTicks(lo,hi,u.bbox.height/devicePixelRatio)} : {}), ...(logY ? { filter: decades, grid: { stroke: grid, filter: decades }, ticks: { stroke: grid, filter: decades } } : {}), values: (_u, vals) => vals.map(v => v == null || !Number.isFinite(v) ? '' : logY ? Number(v.toPrecision(4)).toString() : tickText(v, vals.length>1 ? vals[1]-vals[0] : 1)) }],
      legend: { show: false }, cursor: { show: false }, select: { show: false, left: 0, top: 0, width: 0, height: 0 }, hooks: { draw: [u => untrack(() => draw(u))], ready: [u => untrack(() => placeTargets(u))] },
    };
    const plot = untrack(() => new uPlot(opts, [[], []], plotHost));
    instance = plot;
    const surface = onbox ? chart! : plot.over;
    // Rectangles are read once on entry/gesture start, never in a frame callback.
    let rect: DOMRect | undefined;
    const measure = () => { rect = plot.over.getBoundingClientRect(); };
    const invalidateRect = () => { if (!drag && !gesturing) rect = undefined; };
    const dimensions = () => { const dpr = plot.ctx.canvas.width / plot.width; return { left: plot.bbox.left / dpr, top: plot.bbox.top / dpr, width: plot.bbox.width / dpr, height: plot.bbox.height / dpr }; };
    const local = (e: MouseEvent): Point => [e.clientX - (rect?.left ?? 0), e.clientY - (rect?.top ?? 0)];
    function hit(event: MouseEvent, includeEllipses = true): ReviewSpot | null {
      if (!rect) measure();
      return cachedHit(...local(event), includeEllipses);
    }
    let drag: { id: number; start: Point; bounds: Bounds; tool: DragTool; moved: boolean } | null = null;
    let settleTimer: ReturnType<typeof setTimeout>;
    const settle = () => {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        if (drag) return;
        updateTargets(plot);
        gesturing = false;
        rect = undefined;
      }, 120);
    };
    const beginGesture = () => {
      clearTimeout(settleTimer);
      gesturing = true; clearPointHover();
    };
    function clip([x, y]: Point): Point {
      const { width, height } = dimensions();
      return [Math.max(0, Math.min(width, x)), Math.max(0, Math.min(height, y))];
    }
    let latest: PointerEvent | undefined, ending: PointerEvent | undefined;
    let wheelFactor = 1, wheelAnchor: Point = [0.5, 0.5];
    const input = frameQueue(() => {
      const e = latest; latest = undefined;
      if (e && drag?.id === e.pointerId) {
        const [x, y] = local(e), { width, height, left, top } = dimensions();
        const dx = x - drag.start[0], dy = y - drag.start[1];
        if (drag.moved || Math.hypot(dx, dy) >= 4) {
          drag.moved = true;
          if (drag.tool === 'pan') viewport = panBounds(drag.bounds, dx / width, dy / height);
          else {
            const end = clip([x, y]);
            box = { start: [drag.start[0] + left, drag.start[1] + top], end: [end[0] + left, end[1] + top] };
          }
        }
      } else if (e && !gesturing) {
        const [x, y] = local(e), { left, top } = dimensions();
        const picked = cachedHit(x, y);
        setHover(picked, x + left, y + top);
        const vx = plot.posToVal(x, 'x'), vy = plot.posToVal(y, 'y');
        bandHovered = !picked && !!bandTitle && (backgroundForBounds?.(bounds) ?? []).some(b => b.upper.some((p, i) => {
          const q = b.lower[i];
          return p && q && Math.abs(plot.valToPos(p[0], 'x') - x) < 3 && vy >= q[1] && vy <= p[1] && Number.isFinite(vx);
        }));
      }
      if (ending) finishDrag(ending);
      if (wheelFactor !== 1) {
        viewport = zoomBounds(bounds, wheelFactor, wheelAnchor, zoomAxis);
        wheelFactor = 1;
        settle();
      }
    });
    const reset = (e: MouseEvent) => { if(onbox){e.preventDefault();fitAll();} };
    const touches = new Map<number,Point>();
    let pinch: {distance:number;bounds:Bounds;anchor:Point} | null = null;
    const down = (e: PointerEvent) => {
      if(onbox&&e.pointerType==='touch'){
        touches.set(e.pointerId,[e.clientX,e.clientY]);
        if(touches.size===2){measure();const [a,b]=[...touches.values()];pinch={distance:Math.hypot(a[0]-b[0],a[1]-b[1]),bounds,anchor:[((a[0]+b[0])/2-rect!.left)/rect!.width,1-((a[1]+b[1])/2-rect!.top)/rect!.height]};drag=null;beginGesture();(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);return;}
      }
      if (!onbox || e.button !== 0 || drag) return;
      if (e.target !== plot.over && !(e.target instanceof HTMLElement && e.target.classList.contains('point-target'))) return;
      input.cancel(); latest = undefined; wheelFactor = 1; measure();
      drag = { id: e.pointerId, start: clip(local(e)), bounds, tool: tool === 'pan' && e.shiftKey ? 'zoom' : tool, moved: false };
      plot.over.setPointerCapture(e.pointerId);
      clearPointHover();
    };
    const click = (e: MouseEvent) => {
      if (onbox) return;
      const spot = hit(e);
      if (spot) onselect(spot);
    };
    const contextmenu = (e: MouseEvent) => {
      if (!sharedHover) return;
      const key = (e.target as HTMLElement | null)?.dataset.pointKey;
      const spot = (key ? hoveredMarks.get(key)?.spot : undefined) ?? hit(e, false);
      if (!spot) return;
      const anchor = targetElements.get(spot.key);
      if (!anchor) return;
      e.preventDefault();
      openMenu(spot, anchor);
    };
    const move = (e: PointerEvent) => {
      if(touches.has(e.pointerId)){touches.set(e.pointerId,[e.clientX,e.clientY]);if(pinch&&touches.size===2){const [a,b]=[...touches.values()],distance=Math.hypot(a[0]-b[0],a[1]-b[1]);if(distance>0)viewport=zoomBounds(pinch.bounds,pinch.distance/distance,pinch.anchor);e.preventDefault();return;}}
      if (ending) return;
      if (!rect) measure();
      if (drag?.id === e.pointerId) {
        const p = local(e);
        if (Math.hypot(p[0] - drag.start[0], p[1] - drag.start[1]) >= 4) beginGesture();
      } else if (onbox && e.target instanceof HTMLElement && e.target.classList.contains('point-target')) return;
      latest = e;
      input.schedule();
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);if(pinch){pinch=null;drag=null;settle();return;}
      if (drag?.id !== e.pointerId) return;
      latest = ending = e;
      input.schedule();
    };
    function finishDrag(e: PointerEvent) {
      ending = undefined;
      if (!drag) return;
      const { start, moved, tool: action } = drag;
      drag = null; box = null;
      if (!moved) {
        const spot = hit(e);
        if (spot) onselect(spot);
      } else if (action !== 'pan') {
        const end = clip(local(e));
        if (Math.abs(end[0] - start[0]) >= 4 && Math.abs(end[1] - start[1]) >= 4) {
          const area: Bounds = {
            x: [plot.posToVal(Math.min(start[0], end[0]), 'x'), plot.posToVal(Math.max(start[0], end[0]), 'x')],
            y: [plot.posToVal(Math.max(start[1], end[1]), 'y'), plot.posToVal(Math.min(start[1], end[1]), 'y')],
          };
          if (action === 'zoom') viewport = area;
          else onbox?.(area);
        }
      }
      if (gesturing) settle();
    }
    const leave = () => { if (!drag) { latest = undefined; if (wheelFactor === 1) input.cancel(); clearPointHover(); rect = undefined; } };
    const cancel = () => { input.cancel(); latest = undefined; wheelFactor = 1; ending = undefined; drag = null; box = null; touches.clear();pinch=null; clearPointHover(); if (gesturing) settle(); };
    cancelNavigation = () => {
      cancel();
      clearTimeout(settleTimer);
      gesturing = false;
    };
    const lostCapture = () => { if (!ending) cancel(); };
    const wheel = (e: WheelEvent) => {
      if (!onbox || !e.deltaY) return;
      if (!gesturing || !rect) measure();
      const r = rect!;
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1);
      beginGesture();
      wheelFactor *= 2 ** Math.max(-1, Math.min(1, delta / 280));
      wheelAnchor = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
      input.schedule(); settle();
    };
    paintHover = () => { if (visible()) untrack(() => overlayHover(plot)); };
    window.addEventListener('scroll', invalidateRect, true);
    surface.addEventListener('pointerenter', measure);
    window.addEventListener('blur', cancel);
    document.addEventListener('mouseleave', clearPointHover);
    plot.over.addEventListener('click', click);
    surface.addEventListener('dblclick', reset);
    surface.addEventListener('contextmenu', contextmenu);
    surface.addEventListener('pointerdown', down);
    surface.addEventListener('pointermove', move);
    surface.addEventListener('pointerup', up);
    surface.addEventListener('lostpointercapture', lostCapture);
    surface.addEventListener('pointerleave', leave);
    surface.addEventListener('wheel', wheel, { passive: false });
    refreshTargets = () => { if (!gesturing) rect = undefined; placeTargets(plot); };
    return () => {
      input.cancel(); clearTimeout(settleTimer); gesturing = false; paintHover = () => {}; cancelNavigation = () => {};
      window.removeEventListener('scroll', invalidateRect, true);
      surface.removeEventListener('pointerenter', measure);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('mouseleave', clearPointHover);
      plot.over.removeEventListener('click', click);
      surface.removeEventListener('pointerdown', down);
      surface.removeEventListener('dblclick', reset);
      surface.removeEventListener('contextmenu', contextmenu);
      surface.removeEventListener('pointermove', move);
      surface.removeEventListener('pointerup', up);
      surface.removeEventListener('lostpointercapture', lostCapture);
      surface.removeEventListener('pointerleave', leave);
      surface.removeEventListener('wheel', wheel);
      instance = undefined;
      // Axis/theme reconfiguration retains the keyboard/context-menu nodes.
      if (!untrack(visible)) targets = [];
      hovered = null;
      plot.destroy();
    };
  });

  // Data, selection, and viewport edits update the existing canvas.
  let refreshTargets = () => {};
  let lastTargets: { data?: typeof data; bounds?: Bounds; w?: number; h?: number } = {};
  $effect(() => {
    const plot = instance, { x, y } = bounds, w = width, h = height;
    void data;
    void guidesForBounds;
    void backgroundForBounds;
    void bandTitle;
    void fitBounds;
    void selected;
    const labelX = isotopeLabel(xLabel), labelY = isotopeLabel(yLabel);
    if (!plot || !host) return;
    untrack(() => {
      const current = readPlotSize(host!);
      if (current.width !== w || current.height !== h) {
        // Layout can change between observer delivery and this effect. Publish
        // the live size and recompute aspect bounds before committing to uPlot.
        width = current.width; height = current.height;
        return;
      }
      plot.batch(() => {
        plot.axes[0].label = labelX; plot.axes[1].label = labelY;
        if (plot.width !== w || plot.height !== h) plot.setSize({ width: w, height: h });
        if (plot.scales.x.min !== x[0] || plot.scales.x.max !== x[1]) plot.setScale('x', { min: x[0], max: x[1] });
        if (plot.scales.y.min !== y[0] || plot.scales.y.max !== y[1]) plot.setScale('y', { min: y[0], max: y[1] });
      });
      plot.redraw();
      if (chart) {chart.dataset.displayBounds = JSON.stringify(bounds); chart.dataset.lockAspect = String(lockAspect); chart.dataset.plotPixels = JSON.stringify({width:plot.bbox.width/(plot.ctx.canvas.width/plot.width),height:plot.bbox.height/(plot.ctx.canvas.width/plot.width)});}
      if (chart) chart.dataset.decayBand = String(!!backgroundForBounds?.(bounds).length);
      if (lastTargets.data !== data || lastTargets.bounds !== bounds || lastTargets.w !== w || lastTargets.h !== h) {
        refreshTargets();
        lastTargets = { data, bounds, w, h };
      }
    });
  });
</script>
{#snippet secondaryNavigation()}
  <label class="zoom-axis">Zoom
    <select aria-label={`${plotLabel} zoom axes`} title="Axes affected by the zoom buttons and scroll wheel" bind:value={zoomAxis}>
      <option value="both">Both axes</option><option value="x">X only</option><option value="y">Y only</option>
    </select>
  </label>
{/snippet}
{#snippet quickNavigation()}
      <IconButton size="small" icon="zoom-in" label="Zoom in" onclick={() => zoom(0.67)} />
      <IconButton size="small" icon="zoom-out" label="Zoom out" onclick={() => zoom(1.5)} />
      <IconButton size="small" icon="fit" label="Fit all" onclick={fitAll} />
      <IconButton size="small" icon="box-zoom" label="Box zoom" aria-pressed={tool === 'zoom'} onclick={() => tool = tool === 'zoom' ? 'pan' : 'zoom'} />
{/snippet}
{#if compact}
  <div class="plot-toolbar">
    {#if width >= toolbarMinWidth}<div class="primary-plot-toolbar">{@render toolbar?.(width)}</div>{/if}
    <div class="compact-navigation" role="group" aria-label={`${plotLabel} navigation`}>
      {#if width >= (toolbar ? 300 : 180)}<div class="quick-navigation">{@render quickNavigation()}</div>{/if}
      <IconButton size="small" icon="more" label="More plot controls" popovertarget={navigationId} bind:element={navigationAnchor} />
    </div>
  </div>
  <div id={navigationId} popover="auto" class="panel stack plot-overflow" use:containedPopover={{anchor:()=>navigationAnchor,w:270,h:310}}>
    {#if width < toolbarMinWidth}<div class="overflow-toolbar">{@render toolbar?.(width)}</div>{/if}
    {#if width < (toolbar ? 300 : 180)}<div class="overflow-navigation">{@render quickNavigation()}</div>{/if}
    <SegmentedControl label="Plot tool" size="small" wrap options={tools.map(t => ({value:t.id,label:t.label,title:t.title}))} value={tool} onchange={value => tool = value as DragTool} />
    {@render secondaryNavigation()}
    {@render overflow?.(width)}
  </div>
{:else}
  {@render controls?.(secondaryNavigation)}
{/if}
<div class="chart" class:compact data-tool={tool} class:navigable={!!onbox} class:panning={tool === 'pan'} bind:this={chart} data-testid="review-plot" data-viewport={JSON.stringify(bounds)} data-drawn={'{}'} data-point-count={pointTargets.length} data-hovered-key={sharedHover ? review.hoveredKey ?? '' : ''}>
  <div class="point-targets" style:visibility={gesturing ? 'hidden' : 'visible'}>
  {#each pointTargets as t (t.spot.key)}
    <button class="point-target" aria-haspopup={pointActions ? 'menu' : undefined} aria-label={`Select ${t.spot.label}`} use:targetFlags={t.spot.key} data-grain-id={t.spot.grainId??''} data-grain-style={followGrain&&grainColour?.mode()==='grain'?renderedStyles.get(t.spot.key):undefined} title={filterNotes.get(t.spot.key)} data-filtered={filterNotes.get(t.spot.key)?'true':undefined} data-point-key={t.spot.key} data-sample={t.spot.sampleName} oncontextmenu={e => { e.preventDefault(); e.stopPropagation(); openMenu(t.spot, e.currentTarget); }} onkeydown={e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); e.stopPropagation(); openMenu(t.spot, e.currentTarget); } }} onclick={e=>{if(!onbox||e.detail===0)onselect(t.spot);}} onmouseenter={()=>pointHover(t)} onmouseleave={clearPointHover} onfocus={()=>pointHover(t)} onblur={clearPointHover}></button>
  {/each}
  </div>
  <div class="canvas" bind:this={host}></div>
  {#if data.marks.length === 0}<p class="muted small empty-state">No stored values for these axes.</p>{/if}
  {#each offscale as group}<button type="button" class="offscale-arrow" class:left={group.edge==='left'} class:right={group.edge==='right'} class:top={group.edge==='top'} class:bottom={group.edge==='bottom'} aria-label={group.title} title={group.title}>{group.arrow} {group.marks.length}</button>{/each}
  <canvas class="hover-overlay" aria-hidden="true" bind:this={overlay}></canvas>
  {#if box}
    <div class="selection-box" style:left="{Math.min(box.start[0], box.end[0])}px" style:top="{Math.min(box.start[1], box.end[1])}px"
      style:width="{Math.abs(box.start[0] - box.end[0])}px" style:height="{Math.abs(box.start[1] - box.end[1])}px"></div>
  {/if}
  {#if bandHovered}<div class="tooltip band-tooltip small" role="tooltip">{bandTitle}</div>{/if}
  {#if hovered && visibleKeys.has(hovered.key)}{#key hovered.key}<div class="tooltip small" data-testid="plot-point-tooltip" use:mountedTooltip class:summary={hoverSummary} style:left="{hoverSummary ? 8 : tooltip.x}px" style:top="{hoverSummary ? 8 : tooltip.y}px">{sharedHover ? hovered.label : hovered.sampleName}{#if filterNotes.get(hovered.key)}<br />{filterNotes.get(hovered.key)}{/if}{#if sharedHover && hovered.date}<br />{dateLabel(hovered)} Ma{/if}</div>{/key}{/if}
</div>
{#if offscale.length}<div class="offscale-legend muted small" aria-label="Off scale spots">{#each offscale as group}<span title={group.title}>{group.marks.length} dashed spot{group.marks.length===1?'':'s'} off scale ({group.edge})</span>{/each}</div>{/if}
<div popover="manual" role="menu" tabindex="-1" aria-label="Spot actions" class="panel stack spot-menu" bind:this={menu} use:containedPopover={{ anchor: () => menuAnchor, w: 220, h: ontoggle ? 190 : 150 }} onkeydown={menuKey}>
  <button class="btn" role="menuitem" disabled={!menuSpot?.atlasProjectId} title={menuSpot?.atlasProjectId ? 'Edit in grainatlas (E)' : 'No published images'} onclick={() => act('atlas')}>Edit in grainatlas <kbd>E</kbd></button>
  <button class="btn" role="menuitem" disabled={!menuSpot?.sessionId && !menuSpot?.runId} title={menuSpot?.sessionId || menuSpot?.runId ? 'Open in Studio (S)' : 'Not measured yet'} onclick={() => act('studio')}>Open in Studio <kbd>S</kbd></button>
  {#if ontoggle}<button class="btn" role="menuitem" onclick={() => act('hide')}>Hide spot</button>{/if}
</div>
{#if onbox && !compact}
  <div class="navigation row wrap" role="group" aria-label={`${plotLabel} navigation`}>
    <SegmentedControl label="Plot tool" size="small" wrap options={tools.map(t => ({value:t.id,label:t.label,title:t.title}))} value={tool} onchange={value => tool = value as DragTool} />
    <div class="navigation-secondary">{@render secondaryNavigation()}</div>
    <IconButton size="small" icon="zoom-in" label="Zoom in" title="Zoom in about the center" onclick={() => zoom(0.67)} />
    <IconButton size="small" icon="zoom-out" label="Zoom out" title="Zoom out about the center" onclick={() => zoom(1.5)} />
    <IconButton size="small" icon="fit" label="Fit all" title="Fit all visible spots" onclick={fitAll} />
  </div>
{/if}
{#if legend}<div class="legend small" aria-label="Sample legend">{#each data.legend as sample (sample.key)}
  <button class="chip" class:dimmed={!sample.shown} aria-pressed={sample.shown} aria-label={`${sample.shown ? 'Hide' : 'Show'} ${sample.name}`}
    title="Click to toggle; Shift-click to toggle a range; Alt/Option-click or Alt+Enter/Space to show only this sample"
    onclick={e => visibility?.toggle(sample.key, e)} onkeydown={e => visibility?.keydown(sample.key, e)}>{#if !followGrain||grainColour?.mode()!=='grain'}<i style:background={color(sample.name)}></i>{/if}{sample.name}</button>
{/each}</div>{/if}

<style>
  .empty-state{position:absolute;inset:40% 10% auto 20%;margin:0;text-align:center;pointer-events:none;background:var(--plot-bg);}
  .offscale-arrow{min-height:0;min-width:0;width:auto;height:auto;line-height:1.2;position:absolute;z-index:2;background:var(--plot-bg);border:1px solid var(--hairline);border-radius:var(--radius-sm);font-size:var(--font-label);padding:2px 4px;}
  .offscale-arrow.left{left:82px;top:50%;}.offscale-arrow.right{right:6px;top:50%;}.offscale-arrow.top{top:6px;left:50%;}.offscale-arrow.bottom{bottom:34px;left:50%;}
  .offscale-legend{display:flex;gap:8px;flex-wrap:wrap;flex:none;}
  .plot-toolbar{display:flex;align-items:center;gap:3px;min-height:var(--control-height);flex:none;min-width:0;white-space:nowrap;}
  .primary-plot-toolbar{display:contents;}
  .quick-navigation{display:flex;}
  .overflow-navigation,.overflow-toolbar{display:flex;flex-wrap:wrap;gap:4px;}

  .compact-navigation{display:flex;align-items:center;margin-left:auto;flex:none;gap:0;}
  .plot-overflow{padding:8px;background:var(--plot-bg);color:var(--text);border:1px solid var(--hairline);font-size:var(--font-label);gap:6px;}
  .plot-overflow:not(:popover-open){display:none;}
  .chart.compact{min-height:90px;}
  .spot-menu {background:var(--plot-bg);color:var(--text);gap:4px;padding:6px;border:1px solid var(--hairline);}
  .spot-menu:not(:popover-open) {display:none;} .spot-menu .btn {white-space:normal;justify-content:space-between;text-align:left;font-size:var(--font-label);}
  .chart { position:relative; flex:1; min-height:150px;min-width:0;max-width:100%;max-height:100%;contain:size layout paint;border-radius:var(--radius-sm); background:var(--plot-bg); overflow:hidden; }
  .point-targets {position:absolute;inset:0;pointer-events:none;z-index:1;}
  .hover-overlay {position:absolute;inset:0;width:100%;height:100%;max-width:100%;max-height:100%;pointer-events:none;}
  .point-target {pointer-events:auto;position:absolute;z-index:1;width:12px;height:12px;transform:translate(-50%,-50%);padding:0;border:0;background:transparent;border-radius:50%;cursor:pointer;}
  .navigable .point-target {touch-action:none;}
  .navigable:not(.panning) .point-target {cursor:crosshair;}
  .navigable :global(.u-over) {touch-action:none;cursor:crosshair;}
  .navigable.panning :global(.u-over) {cursor:grab;}
  .navigable.panning :global(.u-over:active) {cursor:grabbing;}
  .selection-box {position:absolute;pointer-events:none;border:1px solid var(--accent);background:var(--accent-soft);}
  .navigation {gap:4px;flex:none;}
  .navigation-secondary {display:contents;}
  @container (max-width:760px) {.navigation-secondary {display:none;}}
  .zoom-axis select {font-size:var(--font-label);padding:2px 4px;}
  .canvas { position:absolute; inset:0; width:100%;height:100%;max-width:100%;max-height:100%;contain:strict;overflow:hidden; }
  .canvas :global(.uplot) {width:100%;height:100%;max-width:100%;max-height:100%;overflow:hidden;}
  .canvas :global(.u-wrap) {max-width:100%;max-height:100%;overflow:hidden;}
  .legend { display:flex; flex-wrap:wrap; gap:4px 12px; padding:4px; overflow-wrap:anywhere; }
  .legend .chip { gap:5px; padding:2px 6px; font-size:var(--font-label); }
  .legend .dimmed {opacity:0.45;}
  i { width:10px;height:10px;flex:none;border-radius:50%; }
  .band-tooltip{left:8px;bottom:8px;max-width:calc(100% - 16px)!important;max-height:calc(100% - 16px);overflow:hidden;}
  .tooltip.summary{max-width:calc(100% - 16px);box-sizing:border-box}
  .tooltip { position:absolute;pointer-events:none;background:var(--plot-bg);border:1px solid var(--hairline);padding:5px;box-sizing:border-box;max-width:min(202px,calc(100% - 16px));max-height:calc(100% - 16px);overflow:hidden;overflow-wrap:anywhere; }
</style>
