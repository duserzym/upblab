<script lang="ts">
  import type { Snippet } from 'svelte';
  import IconButton from '../ui/IconButton.svelte';
  let { id, title, children, maximize, collapsed = false, collapse, maximized = false, hide, hideDisabled = false, railAxis, movement, ongrab, onmove, onrelease }: {
    id: string; title: string; children: Snippet; maximize: () => void; collapsed?: boolean; collapse?: () => void; maximized?: boolean; hide?: () => void; hideDisabled?: boolean; railAxis?: 'x'|'y'; movement?: Snippet; ongrab?: (e:PointerEvent)=>void; onmove?: (e:PointerEvent)=>void; onrelease?: (e:PointerEvent)=>void;
  } = $props();
  let focused = $state(false);
</script>
<section class="workspace-panel" class:focused class:collapsed class:horizontal-rail={collapsed&&railAxis==='y'} data-panel={id} aria-label={title} tabindex="-1" onpointerdown={e=>{if(!(e.target as Element).closest('button,input,select,a,textarea,[tabindex="0"]'))e.currentTarget.focus({preventScroll:true});}} onfocusin={() => focused = true} onfocusout={() => focused = false}>
  <!-- svelte-ignore a11y_no_static_element_interactions (Pointer header drag has a keyboard move menu.) -->
  <header class:movable={!!ongrab} onpointerdown={ongrab} onpointermove={onmove} onpointerup={onrelease} onpointercancel={onrelease} onlostpointercapture={onrelease}><h2 title={title}>{title}</h2><span class="actions">
    {#if movement&&!collapsed}{@render movement()}{/if}
    {#if hide}<IconButton size="small" icon="close" label={`Hide ${title}`} disabled={hideDisabled} title={hideDisabled ? 'At least one plot must stay visible.' : `Hide ${title}`} onclick={hide} />{/if}
    {#if collapse}<IconButton size="small" icon={collapsed ? 'show' : 'hide'} label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`} onclick={collapse} />{/if}
    {#if collapsed&&!collapse}<IconButton size="small" icon="show" label={`Expand ${title}`} onclick={maximize} />{/if}
    {#if !collapsed}<IconButton size="small" icon={maximized ? 'restore' : 'maximize'} label={`${maximized ? 'Restore' : 'Maximize'} ${title}`} onclick={maximize} />{/if}
  </span></header>
  <div class="panel-content" hidden={collapsed}>{@render children()}</div>
</section>
<style>
  .workspace-panel{contain:layout paint;isolation:isolate;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--glass-strong)}
  .focused{border-color:var(--accent)}
  header{min-height:var(--control-height);flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:2px 4px;padding:2px 6px;border-bottom:1px solid var(--hairline);min-width:0}
  .movable{cursor:grab;touch-action:none}h2{flex:1;min-width:80px;font-size:var(--font-label);white-space:normal;overflow-wrap:anywhere;margin:0}.actions{margin-left:auto;display:flex;flex:none}
  .panel-content{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;padding:6px;gap:4px;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable}.panel-content[hidden]{display:none}
  .workspace-panel[data-panel=concordia] .panel-content,.workspace-panel[data-panel=ranked] .panel-content,.workspace-panel[data-panel=density] .panel-content{scrollbar-gutter:auto;padding:4px;gap:2px}
  .collapsed header{height:100%;min-height:28px;flex-direction:column-reverse;flex-wrap:nowrap;justify-content:flex-end;padding:4px 0}.collapsed h2{writing-mode:vertical-rl;min-width:0;flex:0}.collapsed .actions{margin:0;flex-direction:column;align-items:center}
  .horizontal-rail header{flex-direction:row;padding:0 4px;height:28px;min-height:28px}.horizontal-rail h2{writing-mode:horizontal-tb}.horizontal-rail .actions{margin-left:auto;flex-direction:row}
</style>
