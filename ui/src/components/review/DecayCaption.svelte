<script lang="ts">
  import { decayCaption } from '../../lib/concordia-envelope';
  import IconButton from '../ui/IconButton.svelte';
  let {active}:{active:boolean}=$props();
  const caption=decayCaption(),id=$props.id();
  let compact=$state(true),open=$state(false),pinned=false;
  let anchor=$state<HTMLButtonElement>(),popup=$state<HTMLDivElement>();
  function measure(node:HTMLElement){
    const owner=node.parentElement!;
    const observer=new ResizeObserver(()=>{const r=owner.getBoundingClientRect();compact=r.width<540||r.height<480;});
    observer.observe(owner);return {destroy(){observer.disconnect();}};
  }
  function place(){
    if(!anchor||!popup)return;
    const r=anchor.getBoundingClientRect(),w=Math.min(490,window.innerWidth-24);
    Object.assign(popup.style,{width:`${w}px`,left:`${Math.max(12,Math.min(r.right-w,window.innerWidth-w-12))}px`,top:'12px'});
    const h=popup.getBoundingClientRect().height;
    popup.style.top=`${Math.max(12,Math.min(r.top-h-8,window.innerHeight-h-12))}px`;
  }
  function show(){if(!active||!compact||!popup)return;if(!popup.matches(':popover-open'))popup.showPopover();open=true;place();}
  function close(){pinned=false;popup?.hidePopover();open=false;}
  function leave(){if(!pinned)close();}
  $effect(()=>{if(!active||!compact)close();});
</script>
<svelte:window onresize={()=>{if(open)place();}} />
{#snippet content()}
  {#each caption.decays as d}<p>λ<sub>{d.isotope}</sub> = {d.mantissa} × 10<sup>{d.exponent.replace('-','−')}</sup> yr<sup>−1</sup> ± {d.percent} % (2σ), {d.citation}</p>{/each}
  <p><sup>238</sup>U/<sup>235</sup>U = {caption.uranium} (held fixed), {caption.uraniumCitation}</p>
  <p>{caption.method}</p>
{/snippet}
<!-- Hover and keyboard/button activation share a native top-layer surface, clear of clipped plots. -->
<div class="decay-caption" data-testid="decay-basis" data-collapsed={compact} use:measure>
  {#if active}
    {#if compact}
      <!-- svelte-ignore a11y_no_static_element_interactions (Tooltip also opens from the keyboard button.) -->
      <div class="caption-trigger" onpointerenter={show} onpointerleave={leave} onfocusout={e=>{if(!popup?.contains(e.relatedTarget as Node))leave();}}>
        <IconButton size="small" icon="info" label="Decay constants and band method" bind:element={anchor} aria-expanded={open} aria-controls={`${id}-basis`} onclick={()=>{if(pinned)close();else {pinned=true;show();}}} />
        <span class="muted">Decay constants &amp; band method</span>
      </div>
      <div id={`${id}-basis`} class="caption-popover" data-testid="decay-caption-popover" role="dialog" aria-label="Decay constants and band method" popover="auto" bind:this={popup} ontoggle={e=>{open=(e as ToggleEvent).newState==='open';if(!open)pinned=false;}}>
        <div class="popover-heading"><strong>Decay constants</strong><IconButton size="small" icon="close" label="Close decay constants" onclick={()=>{close();anchor?.focus();}} /></div>
        {@render content()}
      </div>
    {:else}<div class="caption-lines" data-testid="decay-caption-lines">{@render content()}</div>{/if}
  {/if}
</div>
<style>
  .decay-caption { flex: none; min-width: 0; min-height: 28px; color: var(--text-muted); font-size: var(--font-label); line-height: 1.45; overflow-wrap: anywhere; }
  .caption-trigger { display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 2px 6px 2px 2px; border-radius: var(--radius-sm); }
  .caption-trigger span { color: var(--text-muted); overflow-wrap: anywhere; }
  .caption-lines { padding: 6px 8px 4px; border-top: 1px solid var(--hairline); font-variant-numeric: tabular-nums; display: flex; flex-direction: column; gap: 1px; }
  .caption-lines p:last-child { color: var(--text-faint); padding-top: 2px; }
  .caption-popover { position: fixed; inset: auto; margin: 0; box-sizing: border-box; max-width: calc(100vw - 24px); max-height: calc(100vh - 24px); overflow: auto; padding: 12px 14px; border: 1px solid color-mix(in srgb, var(--text) 14%, transparent); border-radius: var(--radius-sm); background: var(--plot-bg); color: var(--text); font-size: var(--font-label); font-variant-numeric: tabular-nums; line-height: 1.5; overflow-wrap: anywhere; box-shadow: var(--glass-shadow); }
  .popover-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 6px; margin-bottom: 6px; border-bottom: 1px solid var(--hairline); color: var(--text); }
  .popover-heading strong { font-weight: 600; }
  .caption-popover p:last-child { color: var(--text-muted); margin-top: 4px; padding-top: 6px; border-top: 1px solid var(--hairline); }
  p { margin: 0; padding: 2px 0; }
  sup, sub { font-size: 0.8em; line-height: 0; }
</style>
