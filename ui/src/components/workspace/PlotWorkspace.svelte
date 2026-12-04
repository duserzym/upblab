<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import PanelsMenu from './PanelsMenu.svelte';
  import WorkspacePanel from './WorkspacePanel.svelte';
  import Splitter from './Splitter.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { containedPopover } from '../../lib/contained-popover';
  import { dock, edgeAt, resize, resizeVisible, type Edge, type Rect } from '../../lib/review-layout';
  import { defaultDocked, readDocked, workspaceGeometry, orientPlots, workspaceRatio, type PanelId, type DockedWorkspace } from '../../lib/docked-workspace';
  import { panelVisibility, visiblePlots } from '../../lib/workspace-layout';
  import { observeLayoutSize } from '../../lib/layout-size';
  import { viewerRead, viewerSave, viewerScope } from '../../lib/viewer-settings.svelte';
  let { viewer, left, right, bottom, plots, leftTitle = 'Capsules & chemistry', rightTitle = 'Fraction details', bottomTitle = 'Individual results', header, visibility = false }: {
    viewer: string; left: Snippet; right: Snippet; bottom: Snippet; plots: {id: string; title: string; content: Snippet}[];
    header?: Snippet<[Snippet]>; visibility?: boolean;
    leftTitle?: string; rightTitle?: string; bottomTitle?: string;
  } = $props();
  const tims=$derived(viewer==='review-tims');
  const plotIds=$derived(plots.map(p=>p.id as PanelId));
  const panelSignature=$derived(plotIds.join(','));
  let width=$state(1280),height=$state(600),surface=$state<HTMLDivElement>();
  let layout=$state<DockedWorkspace>(defaultDocked(true,['concordia','ranked']));
  let maximized=$state<string|null>(null);
  const owner=$derived(viewerScope(viewer)), stored=$derived(viewerRead(viewer));
  let previousOwner='';
  let dragging=$state<{pane:PanelId;pointer:number;x:number;y:number;moving:boolean;target?:PanelId;edge?:Edge}>();
  $effect(()=>{const key=owner,raw=stored,signature=panelSignature,isTims=tims;untrack(()=>{layout=readDocked(raw,isTims,signature.split(',') as PanelId[],window.innerWidth);if(previousOwner!==key){maximized=null;dragging=undefined;}previousOwner=key;});});
  const panels=$derived([{id:'left' as PanelId,title:leftTitle,content:left},...plots.map(p=>({...p,id:p.id as PanelId})),{id:'right' as PanelId,title:rightTitle,content:right},{id:'table' as PanelId,title:bottomTitle,content:bottom}]);
  const geo=$derived(workspaceGeometry({...layout,hidden:visibility?layout.hidden:[]},width,height,tims,plotIds));
  const shown=(id:string)=>!!geo.tiles[id as PanelId];
  const lastPlot=(id:string)=>visiblePlots(layout,plotIds).length===1&&visiblePlots(layout,plotIds)[0]===id;
  function save(){void viewerSave(viewer,JSON.stringify(layout));}
  function hide(id:string){
    const fromHeader = surface?.contains(document.activeElement);
    layout={...layout,...panelVisibility(layout,id,plotIds)};if(maximized===id)maximized=null;save();
    if (fromHeader) (surface?.parentElement?.querySelector<HTMLButtonElement>('[data-panels-trigger]'))?.focus();
  }
  function reset(){layout=defaultDocked(tims,plotIds,width);maximized=null;save();}
  function move(pane:PanelId,target:PanelId,edge:Edge){layout={...layout,tree:dock(layout.tree,pane,target,edge)};save();}
  function tileStyle(r:Rect){return `left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`;}
  function measure(node:HTMLDivElement){return {destroy:observeLayoutSize(node,(w,h)=>{width=w;height=h;})};}
  function grab(e:PointerEvent,pane:PanelId){
    if(e.button!==0||maximized||(e.target as Element).closest('button,input,select,a'))return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging={pane,pointer:e.pointerId,x:e.clientX,y:e.clientY,moving:false};
  }
  function slide(e:PointerEvent){
    if(!dragging||e.pointerId!==dragging.pointer||!surface)return;
    if(!dragging.moving&&Math.hypot(e.clientX-dragging.x,e.clientY-dragging.y)<5)return;
    dragging.moving=true;
    const b=surface.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;
    dragging.target=panels.find(p=>{const r=geo.tiles[p.id];return p.id!==dragging?.pane&&r&&x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height;})?.id;
    dragging.edge=dragging.target?edgeAt(geo.tiles[dragging.target]!,x,y):undefined;
  }
  function release(e:PointerEvent){if(!dragging||e.pointerId!==dragging.pointer)return;const d=dragging;dragging=undefined;if(e.type==='pointerup'&&d.target&&d.edge)move(d.pane,d.target,d.edge);}
  type Divider=typeof geo.dividers[number];
  function change(d:Divider,delta:number){const dim=d.axis==='x'?'width':'height',total=Math.max(1,d.area[dim]-8);const ratio=Math.max(d.minRatio,Math.min(d.maxRatio,(d.position+delta)/total));layout={...layout,tree:resized(d,ratio)};}
  function resized(d: Divider, ratio: number) {
    if (!geo.reflowed) return resizeVisible(layout.tree, visibility ? layout.hidden : [], d.path, ratio);
    // A smaller window may use another topology. Keep every closed panel in
    // the saved tree when accepting a resize of that temporary arrangement.
    let tree = resize(geo.tree, d.path, ratio);
    const target = visiblePlots(layout, plotIds)[0] as PanelId;
    for (const id of layout.hidden) tree = dock(tree, id as PanelId, target, 'right');
    return tree;
  }
  function resetDivider(d:Divider){layout={...layout,tree:resized(d,workspaceRatio(geo.tree,d.path,tims,plotIds))};save();}
</script>
<svelte:window onkeydown={e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector(':popover-open')){maximized=null;dragging=undefined;}}} onblur={()=>dragging=undefined} />
{#snippet layoutActions()}
  {#if visibility}<PanelsMenu items={panels.map(p => ({id:p.id,title:p.title,checked:shown(p.id),disabled:lastPlot(p.id)}))} onchange={hide} />{/if}
  <button class="btn layout-action" aria-pressed={layout.stacked} onclick={()=>{layout={...layout,stacked:!layout.stacked};layout.tree=orientPlots(layout.tree,plotIds,layout.stacked);save();}}>Stack plots</button>
  <button class="btn layout-action" onclick={reset}>Reset layout</button>
  {#if geo.reflowed}<span class="reflow-indicator"><IconButton size="small" icon="info" label="Panels arranged to fit this window" title="Panels arranged to fit this window. Widen the window to restore your saved arrangement." /></span>{/if}
{/snippet}
{#if header}{@render header(layoutActions)}{:else}<div class="workspace-tools"><span class="muted">Drag headers to move panels</span>{@render layoutActions()}</div>{/if}
<div class="workspace" class:manipulating={dragging?.moving} bind:this={surface} use:measure data-viewer={viewer}>
  {#each panels as panel (panel.id)}
    {@const active=shown(panel.id)&&(!maximized||maximized===panel.id)}
    {@const r=maximized===panel.id?{x:0,y:0,width,height}:geo.tiles[panel.id]??{x:0,y:0,width:0,height:0}}
      <div class="slot" class:drag-source={dragging?.moving&&dragging.pane===panel.id} class:drop-target={dragging?.moving&&dragging.pane!==panel.id} hidden={!active} style={tileStyle(r)}>
        {#snippet movement()}
          <IconButton size="small" icon="more" id={`${viewer}-move-${panel.id}`} label={`Move ${panel.title}`} title="Move panel" popovertarget={`${viewer}-menu-${panel.id}`} />
          <div class="move-menu" id={`${viewer}-menu-${panel.id}`} popover="auto" use:containedPopover={{anchor:()=>surface?.querySelector<HTMLElement>(`#${viewer}-move-${panel.id}`)??undefined,w:330,h:260}}>
            <strong>Move panel: {panel.title}</strong>
            {#each panels.filter(p=>p.id!==panel.id&&shown(p.id)) as target}
              <div class="destination"><span>{target.title}</span>{#each ['left','right','top','bottom'] as edge,i}<button class="btn" aria-label={`Dock ${edge} of ${target.title}`} onclick={e=>{e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover();move(panel.id,target.id,edge as Edge);surface?.querySelector<HTMLButtonElement>(`#${viewer}-move-${panel.id}`)?.focus();}}>{['←','→','↑','↓'][i]}</button>{/each}</div>
            {/each}
          </div>
        {/snippet}
        <WorkspacePanel id={panel.id} title={panel.title} {active} {movement} ongrab={e=>grab(e,panel.id)} onmove={slide} onrelease={release} railAxis={geo.rails[panel.id]} collapsed={!maximized&&!!geo.rails[panel.id]} collapse={panel.id==='left'||panel.id==='right'?()=>{const key=panel.id==='left'?'leftCollapsed':'rightCollapsed';layout={...layout,[key]:!layout[key]};if(!layout[key]&&workspaceGeometry(layout,width,height,tims,plotIds).rails[panel.id])maximized=panel.id;save();}:undefined} maximize={()=>maximized=maximized===panel.id?null:panel.id} maximized={maximized===panel.id} hide={visibility?()=>hide(panel.id):undefined} hideDisabled={lastPlot(panel.id)} hideLabel={tims ? 'Close' : 'Hide'}>
          {@render panel.content()}
        </WorkspacePanel>
        {#if dragging?.moving&&dragging.target===panel.id}<div class="drop-edge {dragging.edge}"><span>Dock {dragging.edge} of {panel.title}</span></div>{/if}
      </div>
  {/each}
  {#if !maximized}{#each geo.dividers as d (d.path.join('.'))}<div class="divider" style={tileStyle(d.rect)}><Splitter label={`Resize panels ${d.path.join('.')||'root'}`} horizontal={d.axis==='y'} value={d.position/Math.max(1,d.area[d.axis==='x'?'width':'height']-8)} min={d.minRatio} max={d.maxRatio} ondelta={delta=>change(d,delta)} onend={save} onreset={()=>resetDivider(d)} /></div>{/each}{/if}
</div>
<style>
  .workspace { position: relative; flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
  .slot { position: absolute; display: flex; min-width: 0; min-height: 0; overflow: hidden; }
  .slot[hidden] { display: none; }
  .slot :global(.workspace-panel) { flex: 1; }
  .drag-source { opacity: 0.55; }
  .divider { position: absolute; display: flex; }
  .divider :global(.splitter) { flex: 1; position: relative; background: transparent; }
  .divider :global(.splitter::after) { content: ''; position: absolute; width: 3px; height: 28px; left: calc(50% - 1.5px); top: calc(50% - 14px); border-radius: 3px; background: transparent; }
  .divider :global(.splitter.horizontal::after) { width: 28px; height: 3px; left: calc(50% - 14px); top: calc(50% - 1.5px); }
  .divider :global(.splitter:hover), .divider :global(.splitter:focus-visible) { background: color-mix(in srgb, var(--accent) 10%, transparent); outline: none; }
  .divider :global(.splitter:hover::after), .divider :global(.splitter:focus-visible::after) { background: var(--accent); }
  .divider :global(.splitter:focus-visible) { outline: 2px solid var(--focus); outline-offset: -2px; }
  .manipulating { user-select: none; -webkit-user-select: none; }
  .drop-target { outline: 1.5px dashed color-mix(in srgb, var(--accent) 55%, transparent); outline-offset: -3px; border-radius: var(--radius-sm); }
  .drop-edge { position: absolute; inset: 0; background: color-mix(in srgb, var(--accent) 18%, transparent); border: 2px solid var(--accent); border-radius: var(--radius-sm); pointer-events: none; display: grid; place-items: center; padding: 8px; z-index: 2; }
  .drop-edge span { background: var(--plot-bg); color: var(--text); border: 1px solid var(--accent); border-radius: 999px; padding: 4px 10px; font-size: var(--font-label); font-weight: 550; box-shadow: var(--glass-shadow); text-align: center; }
  .drop-edge.left { right: 50%; }
  .drop-edge.right { left: 50%; }
  .drop-edge.top { bottom: 50%; }
  .drop-edge.bottom { top: 50%; }
  .workspace-tools { display: flex; align-items: center; gap: 8px; flex: none; min-height: var(--control-height); font-size: var(--font-label); }
  .workspace-tools span { margin-right: auto; }
  .layout-action { padding: 0 10px; font-size: var(--font-label); font-weight: 500; border-radius: var(--radius-sm); white-space: nowrap; }
  .layout-action[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); font-weight: 600; }
  .reflow-indicator { display: inline-flex; align-items: center; border-radius: var(--radius-sm); background: var(--accent-soft); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent); }
  .move-menu { background: var(--plot-bg); color: var(--text); border: 1px solid color-mix(in srgb, var(--text) 14%, transparent); border-radius: var(--radius-sm); padding: 10px 12px; font-size: var(--font-label); box-shadow: var(--glass-shadow); }
  .move-menu strong { display: block; font-weight: 600; padding-bottom: 6px; margin-bottom: 4px; border-bottom: 1px solid var(--hairline); }
  .destination { display: grid; grid-template-columns: minmax(0, 1fr) repeat(4, 32px); align-items: center; gap: 4px; margin-top: 6px; }
  .destination span { overflow-wrap: anywhere; color: var(--text-muted); }
  .destination .btn { padding: 0; min-width: 0; justify-content: center; border-radius: var(--radius-sm); }
</style>
