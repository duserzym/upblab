<script lang="ts">
  import type { Snippet } from 'svelte';
  import IconButton from '../ui/IconButton.svelte';
  let { id, title, children, maximize, collapsed = false, collapse, maximized = false, hide, hideDisabled = false }: {
    id: string; title: string; children: Snippet; maximize: () => void; collapsed?: boolean; collapse?: () => void; maximized?: boolean; hide?: () => void; hideDisabled?: boolean;
  } = $props();
  let focused = $state(false);
</script>
<section class="workspace-panel" class:focused class:collapsed data-panel={id} aria-label={title} tabindex="-1" onpointerdown={e=>{if(!(e.target as Element).closest('button,input,select,a,textarea,[tabindex="0"]'))e.currentTarget.focus({preventScroll:true});}} onfocusin={() => focused = true} onfocusout={() => focused = false}>
  <header><h2 title={title}>{title}</h2><span class="actions">
    {#if hide}<IconButton size="small" icon="close" label={`Hide ${title}`} disabled={hideDisabled} title={hideDisabled ? 'At least one plot must stay visible.' : `Hide ${title}`} onclick={hide} />{/if}
    {#if collapse}<IconButton size="small" icon={collapsed ? 'show' : 'hide'} label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`} onclick={collapse} />{/if}
    {#if !collapsed}<IconButton size="small" icon={maximized ? 'restore' : 'maximize'} label={`${maximized ? 'Restore' : 'Maximize'} ${title}`} onclick={maximize} />{/if}
  </span></header>
  <div class="panel-content" hidden={collapsed}>{@render children()}</div>
</section>
<style>
  .workspace-panel[data-panel=concordia] .panel-content,.workspace-panel[data-panel=ranked] .panel-content,.workspace-panel[data-panel=density] .panel-content{scrollbar-gutter:auto;padding:4px;gap:2px;}
  .workspace-panel[data-panel=concordia] header,.workspace-panel[data-panel=ranked] header,.workspace-panel[data-panel=density] header{height:var(--control-height);}
  .workspace-panel{contain:layout paint;isolation:isolate;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--glass-strong)}
  .focused{border-color:var(--accent)}header{height:var(--control-height);flex:none;display:flex;align-items:center;gap:4px;padding:0 6px;border-bottom:1px solid var(--hairline);min-width:0}h2{font-size:var(--font-label);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0}.actions{margin-left:auto;display:flex}.panel-content{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;padding:6px;gap:4px;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable}.panel-content[hidden]{display:none}.workspace-panel:not(.collapsed)[data-panel=left] header,.workspace-panel:not(.collapsed)[data-panel=right] header{height:auto;min-height:var(--control-height);flex-wrap:wrap;padding-block:4px}.workspace-panel:not(.collapsed)[data-panel=left] h2,.workspace-panel:not(.collapsed)[data-panel=right] h2{white-space:normal;overflow:visible;text-overflow:clip;flex:1 0 100%;overflow-wrap:anywhere}.collapsed header{height:100%;flex-direction:column-reverse;justify-content:flex-end;padding:4px 0}.collapsed h2{writing-mode:vertical-rl}.collapsed .actions{margin:0;flex-direction:column;align-items:center}
</style>
