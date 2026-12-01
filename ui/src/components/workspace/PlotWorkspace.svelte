<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import WorkspacePanel from './WorkspacePanel.svelte';
  import Splitter from './Splitter.svelte';
  import { defaultWorkspace, parseWorkspace, resizeWorkspace, trackLimits, panelVisibility, visiblePlots, type Track, type WorkspaceLayout } from '../../lib/workspace-layout';
  import { viewerRead, viewerSave, viewerScope } from '../../lib/viewer-settings.svelte';
  let { viewer, left, right, bottom, plots, leftTitle = 'Capsules & chemistry', rightTitle = 'Fraction details', bottomTitle = 'Individual results', header, visibility = false }: {
    viewer: string; left: Snippet; right: Snippet; bottom: Snippet; plots: {id: string; title: string; content: Snippet}[];
    header?: Snippet<[Snippet]>; visibility?: boolean;
    leftTitle?: string; rightTitle?: string; bottomTitle?: string;
  } = $props();
  let width = $state(1280), height = $state(600), centreWidth = $state(700),secondaryWidth=$state(350),secondaryHeight=$state(400);
  let layout = $state<WorkspaceLayout>(defaultWorkspace());
  let maximized = $state<string | null>(null);
  let owner = $derived(viewerScope(viewer));
  const storedLayout = $derived(viewerRead(viewer));
  let previousOwner = '';
  $effect(() => { const key = owner, raw = storedLayout; untrack(() => { layout = parseWorkspace(raw, window.innerWidth); if(previousOwner !== key)maximized = null; previousOwner=key; }); });
  const shownPlots = $derived(visibility ? plots.filter(p => visiblePlots(layout, plots.map(p => p.id)).includes(p.id)) : plots);
  const panels = $derived([{id:'left',title:leftTitle}, ...plots, {id:'right',title:rightTitle}, {id:'table',title:bottomTitle}]);
  const shown = (id: string) => !visibility || !layout.hidden.includes(id) || shownPlots.some(p => p.id === id);
  const lastPlot = (id: string) => shownPlots.length === 1 && shownPlots[0]?.id === id;
  function hide(id: string) { layout = panelVisibility(layout,id,plots.map(p => p.id)); if(maximized === id) maximized = null; save(); }
  const secondaryCount=$derived(plots.slice(1).filter(p=>shown(p.id)).length);
  const plotTracks=$derived(shown(plots[0].id) ? secondaryCount ? `${layout.split}fr 8px ${1-layout.split}fr` : 'minmax(0,1fr) 0px 0px' : '0px 0px minmax(0,1fr)');
  const secondaryTracks=$derived(plots.length===3 ? shown(plots[1].id)&&shown(plots[2].id) ? `${layout.secondarySplit}fr 8px ${1-layout.secondarySplit}fr` : shown(plots[1].id) ? 'minmax(0,1fr) 0px 0px' : '0px 0px minmax(0,1fr)' : 'minmax(0,1fr)');
  const leftWidth = $derived(layout.leftCollapsed ? 32 : Math.min(layout.left, width * .25));
  const rightWidth = $derived(layout.rightCollapsed ? 32 : Math.min(layout.right, width * .29));
  function save() { void viewerSave(viewer, JSON.stringify(layout)); }
  function change(track: Track, delta: number) {
    layout = resizeWorkspace(layout, track, layout[track] + (track === 'right' || track === 'table' ? -delta : track === 'split' ? delta / Math.max(1, layout.stacked ? height : centreWidth) : track==='secondarySplit'?delta/Math.max(1,layout.stacked?secondaryWidth:secondaryHeight):delta));
  }
  function resetTrack(track: Track) { layout = resizeWorkspace(layout, track, defaultWorkspace(width)[track]); save(); }
  function toggle(id: string) { maximized = maximized === id ? null : id; }
  function collapse(side: 'leftCollapsed' | 'rightCollapsed') { layout = {...layout, [side]: !layout[side]}; save(); }
</script>
<svelte:window onkeydown={e => { if (e.key === 'Escape' && !e.defaultPrevented) maximized = null; }} />
{#snippet layoutActions()}
{#if visibility}<details class="panels-menu"><summary class="btn layout-action">Panels</summary><div class="panel-choices">{#each panels as panel (panel.id)}<label title={lastPlot(panel.id) ? 'At least one plot must stay visible.' : undefined}><input type="checkbox" checked={shown(panel.id)} disabled={lastPlot(panel.id)} onchange={() => hide(panel.id)} />{panel.title}</label>{/each}<small class="muted">At least one plot must stay visible.</small></div></details>{/if}
<button class="btn layout-action" aria-pressed={layout.stacked} onclick={() => { layout = {...layout, stacked: !layout.stacked}; save(); }}>Stack plots</button>
<button class="btn layout-action" onclick={() => { layout = defaultWorkspace(width); maximized = null; save(); }}>Reset layout</button>
{/snippet}
{#if header}{@render header(layoutActions)}{:else}<div class="workspace-tools"><span class="muted">Select a panel; Maximize for detail; Esc restores</span>{@render layoutActions()}</div>{/if}
<div class="workspace" class:maximized={!!maximized} bind:clientWidth={width} bind:clientHeight={height} style:grid-template-columns={`${shown("left") ? leftWidth : 0}px ${shown("left") ? 8 : 0}px minmax(0,1fr) ${shown("right") ? 8 : 0}px ${shown("right") ? rightWidth : 0}px`}>
  <div class="slot rail" class:invisible={!shown("left")} class:solo={maximized === 'left'}><WorkspacePanel hide={visibility ? () => hide('left') : undefined} id="left" title={leftTitle} collapsed={!maximized && layout.leftCollapsed} collapse={() => collapse('leftCollapsed')} maximize={() => toggle('left')} maximized={maximized === 'left'}>{@render left()}</WorkspacePanel></div>
  <Splitter inactive={!shown('left')} label="Left rail width" value={layout.left} min={150} max={360} ondelta={d => change('left', d)} onend={save} onreset={() => resetTrack('left')} />
  <div class="centre" bind:clientWidth={centreWidth} style:grid-template-rows={`minmax(0,1fr) ${shown("table") ? 8 : 0}px ${shown("table") ? Math.min(layout.table, height * (shownPlots.length === 3 && height < 520 ? .2 : .4)) : 0}px`}>
    <div class="plots" class:stacked={layout.stacked} style={layout.stacked ? `grid-template-rows:${plotTracks}` : `grid-template-columns:${plotTracks}`}>
      <div class="slot" class:invisible={!shown(plots[0].id)} class:solo={maximized === plots[0].id}><WorkspacePanel hide={visibility ? () => hide(plots[0].id) : undefined} hideDisabled={lastPlot(plots[0].id)} id={plots[0].id} title={plots[0].title} maximize={() => toggle(plots[0].id)} maximized={maximized === plots[0].id}>{@render plots[0].content()}</WorkspacePanel></div>
      <Splitter inactive={!shown(plots[0].id)||!secondaryCount} label="Plot split" horizontal={layout.stacked} value={layout.split} min={trackLimits.split[0]} max={trackLimits.split[1]} ondelta={d => change('split', d)} onend={save} onreset={() => resetTrack('split')} />
      <div class="secondary" class:invisible={!secondaryCount} bind:clientWidth={secondaryWidth} bind:clientHeight={secondaryHeight} style={`grid-template-${layout.stacked?'columns':'rows'}:${secondaryTracks}`}>
        {#each plots.slice(1) as plot,i (plot.id)}
          {#if i>0}<Splitter inactive={secondaryCount<2} label="Secondary plot split" horizontal={!layout.stacked} value={layout.secondarySplit} min={.2} max={.8} ondelta={d=>change('secondarySplit',d)} onend={save} onreset={()=>resetTrack('secondarySplit')} />{/if}
          <div class="slot" class:invisible={!shown(plot.id)} class:solo={maximized === plot.id}><WorkspacePanel hide={visibility ? () => hide(plot.id) : undefined} hideDisabled={lastPlot(plot.id)} id={plot.id} title={plot.title} maximize={() => toggle(plot.id)} maximized={maximized === plot.id}>{@render plot.content()}</WorkspacePanel></div>
        {/each}
      </div>
    </div>
    <Splitter inactive={!shown('table')} label="Results table height" horizontal value={layout.table} min={90} max={400} ondelta={d => change('table', d)} onend={save} onreset={() => resetTrack('table')} />
    <div class="slot" class:invisible={!shown("table")} class:solo={maximized === 'table'}><WorkspacePanel hide={visibility ? () => hide('table') : undefined} id="table" title={bottomTitle} maximize={() => toggle('table')} maximized={maximized === 'table'}>{@render bottom()}</WorkspacePanel></div>
  </div>
  <Splitter inactive={!shown('right')} label="Right rail width" value={layout.right} min={190} max={420} ondelta={d => change('right', d)} onend={save} onreset={() => resetTrack('right')} />
  <div class="slot rail" class:invisible={!shown("right")} class:solo={maximized === 'right'}><WorkspacePanel hide={visibility ? () => hide('right') : undefined} id="right" title={rightTitle} collapsed={!maximized && layout.rightCollapsed} collapse={() => collapse('rightCollapsed')} maximize={() => toggle('right')} maximized={maximized === 'right'}>{@render right()}</WorkspacePanel></div>
</div>
<style>
  .invisible{visibility:hidden;pointer-events:none}.panels-menu{position:relative}.panels-menu summary{list-style:none;cursor:pointer}.panel-choices{position:absolute;right:0;top:100%;z-index:5;display:grid;gap:6px;width:230px;max-height:260px;overflow:auto;padding:10px;background:var(--bg);border:1px solid var(--hairline);border-radius:var(--radius-sm)}.panel-choices label{display:flex;gap:6px;align-items:center;font-size:var(--font-label)}
  .layout-action{padding:2px 7px;font-size:var(--font-label);white-space:nowrap}.workspace-tools{display:flex;align-items:center;gap:8px;flex:none;height:var(--control-height);font-size:var(--font-label);min-width:0}.workspace-tools .btn{padding:2px 7px;font-size:var(--font-label)}.workspace-tools span{margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.workspace{display:grid;position:relative;flex:1;min-width:0;min-height:0;overflow:hidden}.centre,.plots,.secondary{display:grid;min-width:0;min-height:0}.slot{display:flex;min-width:0;min-height:0;overflow:hidden}.slot :global(.workspace-panel){flex:1}.stacked{grid-template-columns:minmax(0,1fr)!important}.maximized .centre,.maximized .plots,.maximized .secondary{display:contents}.maximized :global(.splitter),.maximized .slot{display:none}.maximized .slot.solo{display:flex;position:absolute;inset:0;z-index:2;background:var(--bg)}
</style>
