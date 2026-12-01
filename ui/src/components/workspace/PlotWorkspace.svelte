<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import WorkspacePanel from './WorkspacePanel.svelte';
  import Splitter from './Splitter.svelte';
  import { defaultWorkspace, parseWorkspace, resizeWorkspace, trackLimits, type Track, type WorkspaceLayout } from '../../lib/workspace-layout';
  import { viewerRead, viewerSave, viewerScope } from '../../lib/viewer-settings.svelte';
  let { viewer, left, right, bottom, plots, leftTitle = 'Capsules & chemistry', rightTitle = 'Fraction details', bottomTitle = 'Individual results', header }: {
    viewer: string; left: Snippet; right: Snippet; bottom: Snippet; plots: {id: string; title: string; content: Snippet}[];
    header?: Snippet<[Snippet]>;
    leftTitle?: string; rightTitle?: string; bottomTitle?: string;
  } = $props();
  let width = $state(1280), height = $state(600), centreWidth = $state(700),secondaryWidth=$state(350),secondaryHeight=$state(400);
  let layout = $state<WorkspaceLayout>(defaultWorkspace());
  let maximized = $state<string | null>(null);
  let owner = $derived(viewerScope(viewer));
  const storedLayout = $derived(viewerRead(viewer));
  let previousOwner = '';
  $effect(() => { const key = owner, raw = storedLayout; untrack(() => { layout = parseWorkspace(raw, window.innerWidth); if(previousOwner !== key)maximized = null; previousOwner=key; }); });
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
<button class="btn layout-action" aria-pressed={layout.stacked} onclick={() => { layout = {...layout, stacked: !layout.stacked}; save(); }}>Stack plots</button>
<button class="btn layout-action" onclick={() => { layout = defaultWorkspace(width); maximized = null; save(); }}>Reset layout</button>
{/snippet}
{#if header}{@render header(layoutActions)}{:else}<div class="workspace-tools"><span class="muted">Select a panel · Maximize for detail · Esc restores</span>{@render layoutActions()}</div>{/if}
<div class="workspace" class:maximized={!!maximized} bind:clientWidth={width} bind:clientHeight={height} style:grid-template-columns={`${leftWidth}px 8px minmax(0,1fr) 8px ${rightWidth}px`}>
  <div class="slot rail" class:solo={maximized === 'left'}><WorkspacePanel id="left" title={leftTitle} collapsed={!maximized && layout.leftCollapsed} collapse={() => collapse('leftCollapsed')} maximize={() => toggle('left')} maximized={maximized === 'left'}>{@render left()}</WorkspacePanel></div>
  <Splitter label="Left rail width" value={layout.left} min={150} max={360} ondelta={d => change('left', d)} onend={save} onreset={() => resetTrack('left')} />
  <div class="centre" bind:clientWidth={centreWidth} style:grid-template-rows={`minmax(0,1fr) 8px ${Math.min(layout.table, height * (plots.length === 3 && height < 520 ? .2 : .4))}px`}>
    <div class="plots" class:stacked={layout.stacked} style={layout.stacked ? `grid-template-rows:${layout.split}fr 8px ${1-layout.split}fr` : `grid-template-columns:${layout.split}fr 8px ${1-layout.split}fr`}>
      <div class="slot" class:solo={maximized === plots[0].id}><WorkspacePanel id={plots[0].id} title={plots[0].title} maximize={() => toggle(plots[0].id)} maximized={maximized === plots[0].id}>{@render plots[0].content()}</WorkspacePanel></div>
      <Splitter label="Plot split" horizontal={layout.stacked} value={layout.split} min={trackLimits.split[0]} max={trackLimits.split[1]} ondelta={d => change('split', d)} onend={save} onreset={() => resetTrack('split')} />
      <div class="secondary" bind:clientWidth={secondaryWidth} bind:clientHeight={secondaryHeight} style={plots.length===3?`grid-template-${layout.stacked?'columns':'rows'}:${layout.secondarySplit}fr 8px ${1-layout.secondarySplit}fr`:''}>
        {#each plots.slice(1) as plot,i (plot.id)}
          {#if i>0}<Splitter label="Secondary plot split" horizontal={!layout.stacked} value={layout.secondarySplit} min={.2} max={.8} ondelta={d=>change('secondarySplit',d)} onend={save} onreset={()=>resetTrack('secondarySplit')} />{/if}
          <div class="slot" class:solo={maximized === plot.id}><WorkspacePanel id={plot.id} title={plot.title} maximize={() => toggle(plot.id)} maximized={maximized === plot.id}>{@render plot.content()}</WorkspacePanel></div>
        {/each}
      </div>
    </div>
    <Splitter label="Results table height" horizontal value={layout.table} min={90} max={400} ondelta={d => change('table', d)} onend={save} onreset={() => resetTrack('table')} />
    <div class="slot" class:solo={maximized === 'table'}><WorkspacePanel id="table" title={bottomTitle} maximize={() => toggle('table')} maximized={maximized === 'table'}>{@render bottom()}</WorkspacePanel></div>
  </div>
  <Splitter label="Right rail width" value={layout.right} min={190} max={420} ondelta={d => change('right', d)} onend={save} onreset={() => resetTrack('right')} />
  <div class="slot rail" class:solo={maximized === 'right'}><WorkspacePanel id="right" title={rightTitle} collapsed={!maximized && layout.rightCollapsed} collapse={() => collapse('rightCollapsed')} maximize={() => toggle('right')} maximized={maximized === 'right'}>{@render right()}</WorkspacePanel></div>
</div>
<style>
  .layout-action{padding:2px 7px;font-size:11px;white-space:nowrap}.workspace-tools{display:flex;align-items:center;gap:8px;flex:none;height:30px;font-size:11px;min-width:0}.workspace-tools .btn{padding:2px 7px;font-size:11px}.workspace-tools span{margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.workspace{display:grid;position:relative;flex:1;min-width:0;min-height:0;overflow:hidden}.centre,.plots,.secondary{display:grid;min-width:0;min-height:0}.slot{display:flex;min-width:0;min-height:0;overflow:hidden}.slot :global(.workspace-panel){flex:1}.stacked{grid-template-columns:minmax(0,1fr)!important}.maximized .centre,.maximized .plots,.maximized .secondary{display:contents}.maximized :global(.splitter),.maximized .slot{display:none}.maximized .slot.solo{display:flex;position:absolute;inset:0;z-index:2;background:var(--bg)}
</style>
