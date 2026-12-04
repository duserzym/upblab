<script lang="ts">
  import { viewerRead, viewerSave, viewerScope } from '../../lib/viewer-settings.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { containedPopover } from '../../lib/contained-popover';
  import type { Snippet } from 'svelte';
  import { settings } from '../../lib/settings.svelte';
  import { defaultRatio, equalLayout, dock, edgeAt, gap, geometry, minimum, panes, presetLayout, readLayout, readHidden, visibleTree, resizeVisible, resize, type Preset, type Edge, type Layout, type Pane, type Rect } from '../../lib/review-layout';

  let { active, ready, split, spots, plots, details, images, headerActions, detailsRail, imagesTitle, plotMinHeight=minimum.plots.y, maximised=$bindable(null), width=$bindable(0) }: {
    plotMinHeight?: number;
    maximised?: Pane|null; width?: number;
    active: boolean; ready: boolean; split: boolean;
    spots: Snippet; plots: Snippet; details: Snippet; images: Snippet<[boolean, string]>;
    imagesTitle?: Snippet;
    headerActions?: Snippet<[Pane]>; detailsRail?: Snippet<[() => void]>;
  } = $props();

  const title = { spots: 'Spots', plots: 'Age & plots', details: 'Spot metadata', images: 'SEM images' };
  const edges: Edge[] = ['left', 'right', 'top', 'bottom'];
  let imagesMenu = $state(false);
  let surface = $state<HTMLDivElement>();
  let height = $state(0);
  let draft = $state.raw<Layout>();
  let collapsed = $state<Pane[]>([]);
  let hidden = $state<Pane[]>([]);
  let metadataRail = $state(false);
  $effect(()=>{void scope;hidden=readHidden(stored);try {const value=JSON.parse(stored??'{}');metadataRail=value.metadataRail===true;collapsed=Array.isArray(value.collapsed)?value.collapsed.filter((id:Pane)=>panes.includes(id)&&id!=='plots'):[];}catch{collapsed=[];metadataRail=false;}});
  let drag = $state<{ pane: Pane; pointer: number; x: number; y: number; moving: boolean; target?: Pane; edge?: Edge }>();
  let sizing = $state<{ pointer: number; offset: number }>();
  const stored = $derived(viewerRead(split ? 'review-la-split' : 'review-la-solo'));
  // Legacy machine-wide layouts are claimed once by the first active account.
  // Once a scoped LA layout exists, another account starts from its own defaults.
  const legacy = $derived(Object.keys(settings.viewerWorkspaces).some(k=>k.includes('review-la-')) ? '' : split ? settings.reviewDockSplit : settings.reviewDockSolo);
  const layout = $derived(draft ?? readLayout(stored ?? legacy, split, settings.reviewDataWidth, width));
  $effect(()=>{
    if(!active||!ready||Object.keys(settings.viewerWorkspaces).some(k=>k.includes('review-la-')))return;
    const migrated:Record<string,string>={};
    for(const [view,raw,images] of [['review-la-split',settings.reviewDockSplit,true],['review-la-solo',settings.reviewDockSolo,false]] as const){
      if(raw)migrated[viewerScope(view)]=JSON.stringify({version:3,collapsed,hidden,metadataRail,tree:readLayout(raw,images,settings.reviewDataWidth, width)});
    }
    if(Object.keys(migrated).length)void settings.update({viewerWorkspaces:{...settings.viewerWorkspaces,...migrated}},{keysOnly:true}).catch(()=>{});
  });
  $effect(()=>{
    const raw=stored;if(!active||!ready||!raw)return;
    try {const value=JSON.parse(raw);if((value.version??1)>=2)return;
      const tree=readLayout(raw,split,settings.reviewDataWidth, width);
      if(!equalLayout(tree,value.tree??value))void viewerSave(split?'review-la-split':'review-la-solo',JSON.stringify({version:3,tree,collapsed:value.collapsed??[]}));
    }catch{/* Invalid layouts already use the safe default. */}
  });
  const visibleLayout = $derived(visibleTree(layout, hidden) ?? 'plots');
  // When only metadata and the plot remain, reuse the metadata rail so the
  // plot gets the freed width. Expand still offers the full metadata view.
  const effectiveCollapsed = $derived(metadataRail && !hidden.includes('details') ? [...new Set<Pane>([...collapsed, 'details'])] : collapsed);
  const panelMinimum = $derived.by(() => {
    const wanted = {...minimum, plots:{...minimum.plots, y:Math.max(minimum.plots.y,plotMinHeight)}};
    // At short window heights the chart must yield, rather than turn the main
    // plot into a rail solely because its controls need more space.
    return geometry(visibleLayout,width,height,{minimum:wanted,collapseOrder:['details','spots','images','plots'],collapsed:effectiveCollapsed}).rails.plots ? minimum : wanted;
  });
  const { tiles, dividers, rails } = $derived(geometry(visibleLayout, width, height, {minimum:panelMinimum,collapseOrder:['details','spots','images','plots'],collapsed:effectiveCollapsed}));
  const scope=$derived(viewerScope(split?'review-la-split':'review-la-solo'));
  $effect(()=>{void scope;draft=undefined;drag=undefined;sizing=undefined;imagesMenu=false;});
  const empty = { x: 0, y: 0, width: 0, height: 0 };

  function closeImagesMenu(restore = false) {
    imagesMenu = false;
    if (restore) surface?.querySelector<HTMLButtonElement>('[aria-label="Move SEM images"]')?.focus();
  }
  function menuKey(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (imagesMenu) {
      event.preventDefault();
      closeImagesMenu(true);
      return;
    }
    // Native popovers consume Escape themselves; in-tile drawers have window
    // handlers too. Wait for a task, not a microtask: microtasks run between
    // listeners, before a drawer registered later has handled the event.
    if (document.querySelector(':popover-open')) return;
    setTimeout(() => { if (!event.defaultPrevented) maximised = null; }, 0);
  }
  function maximise(pane: Pane) {
    imagesMenu = false;
    surface?.querySelectorAll<HTMLElement>(':popover-open').forEach(menu => menu.hidePopover());
    maximised = maximised === pane ? null : pane;
  }
  function headerDoubleClick(event: MouseEvent, pane: Pane) {
    if (!(event.target as Element).closest('button')) maximise(pane);
  }
  function menuOutside(event: PointerEvent) {
    const target = event.target as Element;
    if (!target.closest('#dock-images, [aria-label="Move SEM images"]')) closeImagesMenu();
  }
  $effect(() => { if (!active || !split || !ready) imagesMenu = false; });
  $effect(() => { if (!split && maximised === 'images') maximised = null; });

  export function applyPreset(name: Preset) {
    maximised = null;
    imagesMenu = false;
    draft = undefined;
    collapsed = [];
    hidden = [];
    metadataRail = false;
    const json = JSON.stringify({version:3,collapsed,hidden,metadataRail,tree:presetLayout(name, split, width)});
    void viewerSave(split ? 'review-la-split' : 'review-la-solo', json);
  }

  function save(next: Layout) {
    const json = JSON.stringify({version:3,collapsed,hidden,metadataRail,tree:next});
    void viewerSave(split ? 'review-la-split' : 'review-la-solo', json);
  }

  function expandPane(pane:Pane){
    if (pane === 'details') metadataRail = false;
    const next=collapsed.filter(id=>id!==pane);
    if(geometry(visibleLayout,width,height,{minimum:panelMinimum,collapseOrder:['details','spots','images','plots'],collapsed:next}).rails[pane])maximise(pane);
    else {collapsed=next;save(layout);}
  }
  export function panelChoices() {
    return panes.map(id => ({id, title: title[id], checked: id !== 'images' || split ? !hidden.includes(id) : false, disabled: id === 'plots'}));
  }
  export function showPane(pane: Pane) {
    metadataRail = false;
    hidden = hidden.filter(id => id !== pane);
    collapsed = collapsed.filter(id => id !== pane);
    maximised = null;
    save(layout);
  }
  export function togglePane(pane: Pane) {
    if (pane === 'plots') return;
    if (hidden.includes(pane)) { showPane(pane); return; }
    imagesMenu = false;
    maximised = null;
    hidden = [...hidden, pane];
    metadataRail = pane !== 'details' && hidden.includes('spots') && (!split || hidden.includes('images'));
    save(layout);
    // A closed header cannot retain keyboard focus.
    if (!document.querySelector('[role="menu"][aria-label="Panels"]:popover-open')) document.querySelector<HTMLButtonElement>('.la-review [data-panels-trigger]')?.focus();
  }
  function resized(path: import('../../lib/review-layout').Path, ratio: number) {
    const projected = resize(visibleLayout, path, ratio, {width, height}, {minimum:panelMinimum, collapseOrder:['details','spots','images','plots'], collapsed:effectiveCollapsed});
    let node = projected;
    for (const side of path) {if (typeof node === 'string') break; node = node[side];}
    return resizeVisible(layout, hidden, path, typeof node === 'string' ? ratio : node.ratio);
  }
  function move(pane: Pane, target: Pane, edge: Edge) {
    save(dock(layout, pane, target, edge));
  }

  function tileStyle(rect: Rect) {
    return `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px`;
  }

  function grab(e: PointerEvent, pane: Pane) {
    if (e.button !== 0 || drag || sizing || maximised || (e.target as Element).closest('button:not(.grip)')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { pane, pointer: e.pointerId, x: e.clientX, y: e.clientY, moving: false };
  }

  function slide(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId || !surface) return;
    if (!drag.moving && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    const bounds = surface.getBoundingClientRect();
    const x = e.clientX - bounds.left, y = e.clientY - bounds.top;
    drag.moving = true;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.target = panes.find(pane => {
      const r = tiles[pane];
      return pane !== drag?.pane && r && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
    });
    drag.edge = drag.target ? edgeAt(tiles[drag.target]!, x, y) : undefined;
  }

  function release(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (e.type === 'pointerup' && drag.target && drag.edge) move(drag.pane, drag.target, drag.edge);
    drag = undefined;
  }

  type Divider = (typeof dividers)[number];
  const coordinate = (e: PointerEvent, d: Divider) => d.axis === 'x' ? e.clientX : e.clientY;
  const length = (d: Divider) => Math.max(1, (d.axis === 'x' ? d.area.width : d.area.height) - gap);
  function grabDivider(e: PointerEvent, divider: Divider) {
    if (e.button !== 0 || drag || sizing) return;
    const el = e.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    sizing = { pointer: e.pointerId, offset: coordinate(e, divider) - (divider.axis === 'x' ? rect.left : rect.top) };
  }

  function slideDivider(e: PointerEvent, divider: Divider) {
    if (!sizing || sizing.pointer !== e.pointerId || !surface) return;
    const bounds = surface.getBoundingClientRect();
    const origin = (divider.axis === 'x' ? bounds.left : bounds.top) + divider.area[divider.axis];
    draft = resized(divider.path, (coordinate(e, divider) - origin - sizing.offset) / length(divider));
  }

  function releaseDivider(e: PointerEvent) {
    if (!sizing || sizing.pointer !== e.pointerId) return;
    if (e.type === 'pointerup' && draft) save(draft);
    draft = undefined;
    sizing = undefined;
  }

  function dividerKey(e: KeyboardEvent, divider: Divider) {
    const [back, forward] = divider.axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    if (![back, forward, 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const delta = e.shiftKey ? 40 : 12;
    const ratio = e.key === 'Home' ? 0 : e.key === 'End' ? 1 :
      (divider.position + (e.key === back ? -delta : delta)) / length(divider);
    save(resize<Pane>(layout, divider.path, ratio, { width, height }, {minimum:panelMinimum,collapseOrder:['details','spots','images','plots'],collapsed:effectiveCollapsed}));
  }
</script>

{#snippet destinations(pane: Pane)}
  <span class="muted small">Dock {title[pane]} next to</span>
  {#each panes.filter(target => target !== pane && tiles[target]) as target}
    <div class="destination"><span>{title[target]}</span>
      {#each edges as edge, i}
        <button class="btn" aria-label={`Dock ${edge} of ${title[target]}`} title={edge}
          onclick={e => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); imagesMenu = false; move(pane, target, edge); }}>
          {['←', '→', '↑', '↓'][i]}
        </button>
      {/each}
    </div>
  {/each}
{/snippet}
<svelte:window onblur={() => closeImagesMenu()} onkeydown={menuKey} onpointerdown={menuOutside} />

<div class="dock" class:manipulating={drag?.moving || sizing} bind:this={surface} bind:clientWidth={width} bind:clientHeight={height}
  hidden={!active || !ready}>
  {#each panes as pane (pane)}
    {@const rect = maximised === pane ? { x: 0, y: 0, width, height } : tiles[pane] ?? empty}
    {@const rail = !maximised && rails[pane]}
    {@const shown = active && ready && !!tiles[pane] && (!maximised || maximised === pane)}
    <section data-collapsed={!!rail} data-review-panel={pane} class="tile" class:rail={!!rail} class:rail-x={rail === 'x'} class:drag-source={drag?.moving && drag.pane === pane} hidden={!shown} aria-label={title[pane]}
      style={tileStyle(rect)} style:max-width={`max(0px, calc(100% - ${rect.x}px))`} style:max-height={`max(0px, calc(100% - ${rect.y}px))`}>
      {#if rail}
        <span class="rail-close"><IconButton class="panel-close" size="small" icon="close" label={`Close ${title[pane]}`} disabled={pane === 'plots'} onclick={() => togglePane(pane)} /></span>
        {#if pane === 'details' && rail === 'y' && detailsRail}
          {@render detailsRail(() => maximise(pane))}
        {:else}
          <button class="rail-button" aria-label={`Expand ${title[pane]}`} title={`Expand ${title[pane]}`} onclick={() => expandPane(pane)}>{title[pane]}</button>
        {/if}
      {/if}
      <!-- svelte-ignore a11y_no_static_element_interactions (Header double-click complements the maximise button.) -->
      <header hidden={!!rail} onpointerdown={e=>grab(e,pane)} onpointermove={slide} onpointerup={release} onpointercancel={release} onlostpointercapture={release} ondblclick={event => headerDoubleClick(event, pane)}>
        <div class="heading"><button class="grip" title="Drag to another panel edge to move" aria-label={`Drag ${title[pane]}`}><span aria-hidden="true">⠿</span></button><div class="tile-title">{#if pane === 'images' && imagesTitle}{@render imagesTitle()}{:else}<span title={title[pane]}>{title[pane]}</span>{/if}</div></div>
        <div class="header-actions">{#if headerActions}{@render headerActions(pane)}{/if}
        <IconButton class="panel-close" size="small" icon="close" label={`Close ${title[pane]}`} disabled={pane === 'plots'} title={pane === 'plots' ? 'At least one plot must stay visible.' : `Close ${title[pane]}`} onclick={() => togglePane(pane)} />
        {#if pane!=='plots'}<IconButton size="small" icon="hide" label={`Collapse ${title[pane]}`} onclick={()=>{maximised=null;collapsed=[...collapsed,pane];save(layout);}} />{/if}<IconButton size="small" icon={maximised === pane ? 'restore' : 'maximize'} label={`${maximised === pane ? 'Restore' : 'Maximise'} ${title[pane]}`} aria-pressed={maximised === pane} title={`${maximised === pane ? 'Restore' : 'Maximise'} ${title[pane]}. ${maximised === pane ? 'Restore panel' : 'Maximise panel'}`} onclick={() => maximise(pane)} />
        {#if pane === 'images'}
          <IconButton size="small" icon="more" label="Move SEM images" title="Move panel" aria-expanded={imagesMenu} aria-controls="dock-images" onclick={() => imagesMenu = !imagesMenu} />
        {:else}
          <IconButton size="small" icon="more" id={`dock-trigger-${pane}`} label={`Move ${title[pane]}`} title="Move panel" popovertarget={`dock-${pane}`} />
          <div id={`dock-${pane}`} class="move-menu" popover="auto"
            use:containedPopover={{anchor: () => surface?.querySelector<HTMLElement>(`#dock-trigger-${pane}`) ?? undefined, w: 310, h: 180}}>
            {@render destinations(pane)}
          </div>
        {/if}
        </div>
      </header>
      {#if pane === 'images' && imagesMenu}
        <!-- The Images body is native, so its own menu must also take layout space. -->
        <div id="dock-images" class="move-menu image-menu" role="group" aria-label="Move SEM images">
          {@render destinations(pane)}
        </div>
      {/if}
      <div class="body" hidden={!!rail}>
        {#if pane === 'images'}
          <!-- Review is the only active module owner here. Sessions and People
               already receive active=false from App while this dock is active. -->
          {@render images(shown && !rail && !drag?.moving, tileStyle(rect))}
        {:else if pane === 'spots'}{@render spots()}
        {:else if pane === 'plots'}{@render plots()}
        {:else}{@render details()}{/if}
      </div>
      {#if drag?.target === pane && drag.edge}<div class="drop-edge {drag.edge}"><span>Dock {drag.edge} of {title[pane]}</span></div>{/if}
    </section>
  {/each}
  {#if active && ready && !maximised}
    {#each dividers as divider (divider.path.join('.'))}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Focusable splitter.) -->
      <div class="divider" class:vertical={divider.axis === 'x'} style={tileStyle(divider.rect)} role="separator" tabindex="0"
        aria-label="Resize panels" aria-orientation={divider.axis === 'x' ? 'vertical' : 'horizontal'}
        aria-valuenow={Math.round(100 * divider.position / length(divider))} title="Drag or use arrow keys to resize; double-click to reset"
        onpointerdown={e => grabDivider(e, divider)} onpointermove={e => slideDivider(e, divider)}
        onpointerup={releaseDivider} onpointercancel={releaseDivider} onlostpointercapture={releaseDivider}
        ondblclick={() => save(resized(divider.path, defaultRatio(visibleLayout, divider.path, split, settings.reviewDataWidth, width)))}
        onkeydown={e => dividerKey(e, divider)}></div>
    {/each}
  {/if}
</div>
{#if drag?.moving}<div class="drag-ghost" style:left={`clamp(8px, ${drag.x + 12}px, calc(100vw - 180px))`} style:top={`${drag.y + 12}px`} aria-hidden="true">⠿ {title[drag.pane]}</div>{/if}

<style>
  .dock { position: relative; flex: 1; min-height: 0; min-width: 0; overflow: hidden; }
  /* The inline maxima follow the live dock even before its size bindings run.
     A tall-window tile must not retain that height for one frame on shrink. */
  .tile { container-type: inline-size; position: absolute; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; contain:layout paint; border-radius: var(--radius-sm); border: 1px solid var(--hairline); background: var(--glass-strong); box-shadow: 0 1px 2px var(--glass-edge); }
  .tile.rail:not(.rail-x) {padding-right:var(--control-compact);}
  .tile.rail { border: 0; box-shadow: inset 0 0 0 1px var(--hairline); }
  .tile[hidden], .tile header[hidden], .body[hidden], .dock[hidden] { display: none; }
  .tile header { display: flex; align-items: center; justify-content: space-between; gap: 2px; height: calc(var(--control-height) + 2px); min-height: calc(var(--control-height) + 2px); padding: 0 4px; flex: none; border-bottom: 1px solid var(--hairline); background: color-mix(in srgb, var(--bg) 36%, var(--plot-bg)); cursor: grab; touch-action: none; }
  .tile header:hover { background: color-mix(in srgb, var(--row-hover) 65%, color-mix(in srgb, var(--bg) 36%, var(--plot-bg))); }
  .tile header:active { cursor: grabbing; }
  .heading, .header-actions { display: flex; align-items: center; min-width: 0; }
  .heading { flex: 1; gap: 2px; }
  .header-actions { flex: none; gap: 0; color: var(--text-muted); }
  .header-actions :global(.atlas-edit) { margin-right: 3px; }
  .header-actions :global(button.small) { width: 24px; height: var(--control-compact); min-height: var(--control-compact); border-radius: calc(var(--radius-sm) - 2px); }
  .header-actions :global(button.small svg) { width: 15px; height: 15px; }
  .header-actions :global(button.small:hover:not(:disabled)) { background: var(--row-hover); border-color: transparent; color: var(--text); }
  .header-actions :global(button.small:focus-visible) { outline-offset: -2px; }
  .header-actions :global(button.small:disabled) { opacity: 0.35; }
  .header-actions :global(button.panel-close svg), .rail-close :global(button.panel-close svg) { width: 14px; height: 14px; }
  .header-actions :global(button.panel-close:hover:not(:disabled)), .rail-close :global(button.panel-close:hover:not(:disabled)) { color: var(--text); background: var(--row-hover); border-color: transparent; }
  .tile-title { flex: 1; min-width: 0; font-size: var(--font-label); font-weight: 600; color: var(--text); letter-spacing: -0.005em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tile[data-review-panel="images"] .tile-title :global(.mount-title) { text-align: left; }
  .rail-close {position:absolute;top:0;right:0;z-index:1;}
  .rail-x .rail-button {padding-bottom:var(--control-compact);}
  .rail-button { flex: 1; min-width: 0; padding: 0; border: 0; background: color-mix(in srgb, var(--bg) 55%, var(--plot-bg)); color: var(--text-muted); font-size: var(--font-label); font-weight: 550; cursor: pointer; }
  .rail-button:hover { background: var(--row-hover); color: var(--text); }
  .rail-x .rail-button { writing-mode: vertical-rl; transform: rotate(180deg); }
  .grip, .dock-menu { border: 0; background: transparent; color: var(--text); padding: 2px 5px; font-size: var(--font-label); white-space: nowrap; border-radius: var(--radius-sm); }
  .grip { flex: none; display: inline-grid; place-items: center; width: 14px; min-height: var(--control-compact); height: var(--control-compact); padding: 0; cursor: grab; touch-action: none; }
  .grip span { color: var(--text-faint); line-height: 1; }
  .grip:hover span { color: var(--text-muted); }
  .grip:active { cursor: grabbing; }
  @container (max-width: 480px) {
    .tile[data-review-panel="images"] .header-actions :global(.atlas-edit .edit-long) { display: none; }
    .tile[data-review-panel="images"] .header-actions :global(.atlas-edit .edit-short) { display: inline; }
  }
  @container (max-width: 280px) {
    .tile[data-review-panel="images"] .header-actions :global(.atlas-edit .edit-short),
    .tile[data-review-panel="images"] .header-actions :global(.atlas-edit .edit-long) { display: none; }
    .tile[data-review-panel="images"] .header-actions :global(.atlas-edit) { width: 28px; padding: 0; gap: 0; margin-right: 2px; justify-content: center; }
  }
  @container (max-width: 240px) {
    /* Keep the mount opener usable when a single row cannot leave it 80px. */
    .tile[data-review-panel="images"] header { height: auto; min-height: calc(2 * var(--control-height)); flex-wrap: wrap; gap: 0; }
    .tile[data-review-panel="images"] .heading { flex-basis: 100%; height: var(--control-height); }
    .tile[data-review-panel="images"] .header-actions { margin-left: auto; }
  }
  @container (max-width: 220px) {
    .tile header { padding: 0 3px; gap: 2px; }
    .grip { width: 12px; }
    .header-actions :global(button.small) { width: 22px; }
  }
  .dock-menu { cursor: pointer; font-weight: 700; font-size: var(--font-label); }
  .grip:hover, .dock-menu:hover { background: var(--row-hover); }
  .body { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; container-type: inline-size; }
  .divider { position: absolute; cursor: row-resize; touch-action: none; border-radius: 4px; }
  .divider.vertical { cursor: col-resize; }
  .divider::after { content: ''; position: absolute; width: 3px; height: 28px; left: calc(50% - 1.5px); top: calc(50% - 14px); background: transparent; border-radius: 3px; }
  .divider:not(.vertical)::after { width: 28px; height: 3px; left: calc(50% - 14px); top: calc(50% - 1.5px); }
  .divider:hover, .divider:focus-visible { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .divider:hover::after, .divider:focus-visible::after, .divider:active::after { background: var(--accent); }
  .manipulating { user-select: none; -webkit-user-select: none; }
  .manipulating :global(iframe) { pointer-events: none; }
  .drag-source { opacity: 0.55; }
  .drop-edge { position: absolute; inset: 0; pointer-events: none; background: color-mix(in srgb, var(--accent) 18%, transparent); border: 2px solid var(--accent); border-radius: var(--radius-sm); z-index: 1; display: grid; place-items: center; text-align: center; padding: 6px; }
  .drop-edge span, .drag-ghost { background: var(--plot-bg); color: var(--text); border: 1px solid var(--accent); border-radius: 999px; padding: 4px 10px; font-size: var(--font-label); font-weight: 550; box-shadow: var(--glass-shadow); }
  .drag-ghost { max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; position: fixed; pointer-events: none; z-index: 10; }
  .drop-edge.left { right: 50%; } .drop-edge.right { left: 50%; }
  .drop-edge.top { bottom: 50%; } .drop-edge.bottom { top: 50%; }
  .move-menu { color: var(--text); background: var(--plot-bg); padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--text) 14%, transparent); border-radius: var(--radius-sm); box-shadow: var(--glass-shadow); }
  .image-menu { flex: none; max-height: min(180px, calc(100% - 60px)); overflow: auto; min-width: 0; border-radius: 0; }
  .destination { display: grid; grid-template-columns: minmax(0, 1fr) repeat(4, minmax(0, 32px)); align-items: center; gap: 4px; margin-top: 6px; font-size: var(--font-label); }
  .destination span { overflow-wrap: anywhere; min-width: 0; color: var(--text-muted); }
  .destination .btn { padding: 0; min-width: 0; justify-content: center; border-radius: var(--radius-sm); }
</style>
