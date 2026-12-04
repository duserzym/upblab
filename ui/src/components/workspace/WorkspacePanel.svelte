<script lang="ts">
  import { getContext, setContext, type Snippet } from 'svelte';
  import IconButton from '../ui/IconButton.svelte';
  let { id, title, children, maximize, active = true, collapsed = false, collapse, maximized = false, hide, hideDisabled = false, hideLabel = 'Hide', railAxis, movement, ongrab, onmove, onrelease }: {
    hideLabel?: string; id: string; title: string; children: Snippet; maximize: () => void; active?: boolean; collapsed?: boolean; collapse?: () => void; maximized?: boolean; hide?: () => void; hideDisabled?: boolean; railAxis?: 'x'|'y'; movement?: Snippet; ongrab?: (e:PointerEvent)=>void; onmove?: (e:PointerEvent)=>void; onrelease?: (e:PointerEvent)=>void;
  } = $props();
  let focused = $state(false);
  const parentVisible=getContext<()=>boolean>('upbstudio.review-visible')??(()=>true);
  // Retain panel state while releasing hidden canvases, observers and hit targets.
  setContext('upbstudio.review-visible',()=>active&&!collapsed&&parentVisible());
</script>
<section class="workspace-panel" class:focused class:collapsed class:horizontal-rail={collapsed&&railAxis==='y'} data-panel={id} aria-label={title} tabindex="-1" onpointerdown={e=>{if(!(e.target as Element).closest('button,input,select,a,textarea,[tabindex="0"]'))e.currentTarget.focus({preventScroll:true});}} onfocusin={() => focused = true} onfocusout={() => focused = false}>
  <!-- svelte-ignore a11y_no_static_element_interactions (Pointer header drag has a keyboard move menu.) -->
  <header class:movable={!!ongrab} onpointerdown={ongrab} onpointermove={onmove} onpointerup={onrelease} onpointercancel={onrelease} onlostpointercapture={onrelease}>{#if ongrab&&!collapsed}<span class="drag-grip" aria-hidden="true">⠿</span>{/if}<h2 title={title}>{title}</h2><span class="actions">
    {#if movement&&!collapsed}{@render movement()}{/if}
    {#if hide}<IconButton class="panel-close" size="small" icon="close" label={`${hideLabel} ${title}`} disabled={hideDisabled} title={hideDisabled ? 'At least one plot must stay visible.' : `${hideLabel} ${title}`} onclick={hide} />{/if}
    {#if collapse}<IconButton size="small" icon={collapsed ? 'show' : 'hide'} label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`} onclick={collapse} />{/if}
    {#if collapsed&&!collapse}<IconButton size="small" icon="show" label={`Expand ${title}`} onclick={maximize} />{/if}
    {#if !collapsed}<IconButton size="small" icon={maximized ? 'restore' : 'maximize'} label={`${maximized ? 'Restore' : 'Maximize'} ${title}`} onclick={maximize} />{/if}
  </span></header>
  <div class="panel-content" hidden={collapsed}>{@render children()}</div>
</section>
<style>
  .workspace-panel { container-type:inline-size; contain: layout paint; isolation: isolate; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: var(--glass-strong); box-shadow: 0 1px 2px var(--glass-edge); }
  .focused { border-color: color-mix(in srgb, var(--accent) 65%, var(--hairline)); }
  header { min-height: calc(var(--control-height) + 2px); flex: none; display: flex; flex-wrap: nowrap; align-items: center; gap: 2px 4px; padding: 1px 4px 1px 6px; border-bottom: 1px solid var(--hairline); background: color-mix(in srgb, var(--bg) 36%, var(--plot-bg)); min-width: 0; }
  .movable { cursor: grab; touch-action: none; }
  .movable:hover { background: color-mix(in srgb, var(--row-hover) 65%, color-mix(in srgb, var(--bg) 36%, var(--plot-bg))); }
  .movable:active { cursor: grabbing; }
  .drag-grip { flex: none; color: var(--text-faint); font-size: var(--font-label); line-height: 1; user-select: none; }
  .movable:hover .drag-grip { color: var(--text-muted); }
  h2 { flex: 1; min-width: 0; font-size: var(--font-label); font-weight: 600; color: var(--text); letter-spacing: -0.005em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin: 0; }
  .workspace-panel[data-panel=left]:not(.collapsed) > header h2 {white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;}
  .actions { margin-left: auto; display: flex; align-items: center; gap: 0; flex: none; color: var(--text-muted); }
  .actions :global(button.small) { width: 24px; height: var(--control-compact); min-height: var(--control-compact); color: var(--text-muted); border-radius: calc(var(--radius-sm) - 2px); }
  .actions :global(button.small svg) { width: 15px; height: 15px; }
  .actions :global(button.small:hover:not(:disabled)) { background: var(--row-hover); border-color: transparent; color: var(--text); }
  .actions :global(button.small:focus-visible) { outline-offset: -2px; }
  .actions :global(button.small:disabled) { opacity: 0.35; }
  .actions :global(button.panel-close svg) { width: 14px; height: 14px; }
  .actions :global(button.panel-close:hover:not(:disabled)) { color: var(--text); background: var(--row-hover); border-color: transparent; }
  @container (max-width: 220px) {
    .workspace-panel:not(.collapsed) > header { padding: 1px 3px 1px 4px; gap: 2px; }
    .workspace-panel:not(.collapsed) .actions :global(button.small) { width: 22px; }
  }
  .panel-content { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; padding: 6px 8px; gap: 5px; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
  .panel-content[hidden] { display: none; }
  .workspace-panel[data-panel=left] .panel-content { padding: 6px; gap: 4px; }
  .workspace-panel[data-panel=concordia] .panel-content, .workspace-panel[data-panel=ranked] .panel-content, .workspace-panel[data-panel=density] .panel-content { scrollbar-gutter: auto; padding: 4px 6px 6px; gap: 3px; }
  .collapsed header { height: 100%; min-height: 28px; flex-direction: column-reverse; flex-wrap: nowrap; justify-content: flex-end; gap: 6px; padding: 6px 0; border-bottom: 0; background: color-mix(in srgb, var(--bg) 65%, var(--plot-bg)); }
  .collapsed h2 { writing-mode: vertical-rl; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 0; min-width: 0; flex: 0 1 auto; color: var(--text-muted); font-weight: 550; }
  .collapsed .actions { margin: 0; flex-direction: column; align-items: center; }
  .horizontal-rail header { flex-direction: row; padding: 0 6px; height: 28px; min-height: 28px; }
  .horizontal-rail h2 { writing-mode: horizontal-tb; }
  .horizontal-rail .actions { margin-left: auto; flex-direction: row; }
</style>
