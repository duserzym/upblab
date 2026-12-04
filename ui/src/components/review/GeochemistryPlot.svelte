<script lang="ts">
  import Facts from '../ui/Facts.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { containedPopover } from '../../lib/contained-popover';
  import { getContext, untrack } from 'svelte';
  import GeochemPanel from './GeochemPanel.svelte';
  import QuantityPicker from './QuantityPicker.svelte';
  import { axisLabel, catalogue, resolveQuantity } from '../../lib/geochem';
  import { MINERALS, MAX_PANELS, applyPreset, gridColumns, loadBoards, saveBoards, mineralFor, preset, panel, type Mineral, type Panel } from '../../lib/geochem-board';
  import type { Bounds } from './plot-viewport';
  import type { ReviewSpot } from '../../lib/review-data';
  let { rows, catalogueRows = rows, shownCount = rows.length, selected, material, onselect, mineral=$bindable('Zircon'), materialSeen=$bindable(null), panels=$bindable([]), maximized=$bindable(null), viewports=$bindable({}) }: {
    mineral?: Mineral; materialSeen?: string|null; panels?: Panel[]; maximized?: string|null; viewports?: Record<string,Bounds|null>;
    rows: ReviewSpot[]; catalogueRows?: ReviewSpot[]; shownCount?: number; selected: string | null; material?: string; onselect: (s: ReviewSpot) => void;
  } = $props();
  let boards = $state(loadBoards());
  const visible = getContext<() => boolean>('upbstudio.review-visible') ?? (() => true);
  let width = $state(0), host = $state<HTMLDivElement>();
  let picker = $state<{ panel: string; axis: 'x' | 'y'; anchor: HTMLElement } | null>(null);
  let presetAnchor = $state<HTMLButtonElement>();
  let presetPopup = $state<HTMLDivElement>();
  const editedPanel = $derived(panels.find(p => p.id === picker?.panel));
  $effect(() => { if (picker && !editedPanel) picker = null; });
  const quantities = $derived(catalogue(catalogueRows));
  const columns = $derived(gridColumns(width));
  const measured = $derived(width > 0);
  const shown = $derived(maximized ? panels.filter(p=>p.id===maximized) : panels);
  $effect(() => {
    const key = material ?? '';
    untrack(() => { if (materialSeen !== key) { materialSeen = key; switchMineral(mineralFor(material)); } });
  });
  const viewportKey = (p: Panel) => JSON.stringify([p.id,p.type,p.x,p.y,p.logX,p.logY]);
  $effect(() => {
    if (!visible() || !host) return;
    const ro = new ResizeObserver(([e]) => { width=Math.floor(e.contentRect.width); });
    ro.observe(host); return ()=>ro.disconnect();
  });
  $effect(() => {
    const cols = columns;
    if (!measured) return;
    untrack(()=>{if (!boards[mineral] && !maximized && !picker) {const count=cols===3?6:4;if(panels.length!==count)panels=[...panels.slice(0,count),...preset(mineral).slice(panels.length,count)];}});
  });
  function switchMineral(m: Mineral) {
    mineral=m; maximized=null; picker=null;
    panels=boards[m] ?? preset(m).slice(0,gridColumns(width)===3?6:4);
  }
  function update(next: Panel[]) {
    panels=next; boards={...boards,[mineral]:next}; saveBoards(boards);
  }
  function replace(p: Panel) { update(panels.map(current=>current.id===p.id?p:current)); }
  function pick(id: string) {
    const p = panels.find(p => p.id === picker?.panel);
    if (p && picker) replace(id === 'ree' ? {...p,type:'ree'} : {...p,type:'biplot',[picker.axis]:id});
  }
  function choose(panel: string, axis: 'x' | 'y', anchor: HTMLElement) {
    picker = picker?.panel === panel && picker.axis === axis ? null : {panel,axis,anchor};
  }
  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !host?.getClientRects().length || document.querySelector(':popover-open')) return;
    if (picker) {
      const anchor = picker.anchor;
      picker=null; anchor.focus(); event.preventDefault();
    } else if (maximized && !document.querySelector(':popover-open')) { maximized=null; event.preventDefault(); }
  }
  function remove(id: string) { if (picker?.panel===id) picker=null; update(panels.filter(p=>p.id!==id)); if(maximized===id) maximized=null; }
</script>
<svelte:window onkeydown={escape} />
<div class="geochemistry">
<div class="board-toolbar row">
  <span class="section-label">Geochemistry</span>
  <label>Mineral <select aria-label="Preset mineral" value={mineral} onchange={e=>switchMineral(e.currentTarget.value as Mineral)}>{#each MINERALS as m}<option>{m}</option>{/each}</select></label>
  <IconButton size="small" icon="rows" popovertarget="review-geochem-presets" label="Presets" bind:element={presetAnchor} />
  <div class="preset-menu" use:containedPopover={{anchor: () => presetAnchor, w: 360, h: 220}} popover="auto" id="review-geochem-presets" bind:this={presetPopup}>
    <h3>Replace board with a mineral preset</h3>
    {#each MINERALS as m}<button class="btn preset-action" aria-label={`Apply ${m} preset`} aria-pressed={mineral===m} onclick={()=>{mineral=m;update(applyPreset(m));maximized=null;picker=null;presetPopup?.hidePopover();}}>{m}</button>{/each}
    <p class="small muted">Choose a preset to replace the current panels. You can change each axis afterwards.</p>
  </div>
  <span class="small muted"><Facts values={{Panels: `${panels.length}/${MAX_PANELS}`, Access: 'read-only'}} /></span>
</div>
{#if picker && editedPanel}
  {#key `${picker.panel}-${picker.axis}`}
    <QuantityPicker {quantities} anchor={picker.anchor} axis={picker.axis.toUpperCase()} title={`Axis: ${picker.axis.toUpperCase()}. Panel: ${panels.findIndex(p=>p.id===picker?.panel)+1}. Quantity: ${axisLabel(resolveQuantity(editedPanel[picker.axis], quantities))}`} onpick={pick} onclose={()=>picker=null} />
  {/key}
{/if}
<div class="board" bind:this={host} data-testid="geochem-board" data-columns={columns} data-mineral={mineral} data-panel-count={panels.length}>
  {#if !shownCount}<p class="muted empty" role="status">No samples shown</p>{/if}
  <div class="grid" class:maximized={!!maximized} style:--columns={columns}>
    {#each shown as p (p.id)}<GeochemPanel bind:viewport={() => viewports[viewportKey(p)] ?? null, value => viewports = {...viewports,[viewportKey(p)]:value}} panel={p} pickerAxis={picker?.panel===p.id?picker.axis:undefined} onchoose={(axis,anchor)=>choose(p.id,axis,anchor)} {rows} {quantities} {selected} {onselect} maximized={maximized===p.id} onchange={replace} onmaximize={()=>{picker=null;maximized=maximized===p.id?null:p.id;}} onremove={()=>remove(p.id)} />{/each}
    {#if !maximized && panels.length<MAX_PANELS}<button class="add" onclick={()=>update([...panels,panel('Th','U')])}><span aria-hidden="true">＋</span> Add panel</button>{/if}
  </div>
</div>
</div>
<style>
  .preset-action { border-radius: var(--radius-sm); margin: 3px; font-size:var(--font-label); padding: 3px 7px; } .preset-action[aria-pressed=true] { color: var(--accent); background: var(--accent-soft); border-color: var(--accent); }
  .geochemistry {display:flex;flex-direction:column;flex:1;gap:8px;min-height:0;min-width:0;}
  .board-toolbar {flex-wrap:wrap;gap:8px;flex:none;min-width:0;} .section-label {font-size:var(--font-label);letter-spacing:normal;text-transform:none;color:var(--text-muted);} label {font-size:var(--font-label);display:flex;align-items:center;gap:4px;}select {font-size:var(--font-label);padding:3px 6px;max-width:120px;}
  .preset-menu {position:fixed;margin:0;max-width:min(360px,calc(100vw - 24px));padding:12px;background:var(--plot-bg);color:var(--text);border:1px solid var(--hairline);border-radius:var(--radius-sm);box-shadow:var(--glass-shadow);}.preset-menu h3 {font-size:var(--font-label);margin-bottom:8px;}.preset-menu p {font-size:var(--font-label);margin-top:8px;}
  .board {flex:1;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;container-type:size;}
  .grid {display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));grid-auto-rows:max(275px,calc((100cqh - 8px) / 2));gap:8px;min-width:0;}
  .grid.maximized {grid-template-columns:minmax(0,1fr);grid-auto-rows:max(300px,100cqh);}
  .add {min-height:100px;display:flex;align-items:center;justify-content:center;gap:8px;color:var(--text-muted);border:1px dashed var(--hairline);border-radius:var(--radius-sm);background:var(--glass);cursor:pointer;font-size:var(--font-label);}.add:hover {color:var(--accent);border-color:var(--accent);}.add span {font-size:var(--font-title);}.empty {padding:12px;font-size:var(--font-label);}
</style>
