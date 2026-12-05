<script lang="ts">
  import { decayCaption } from '../../lib/concordia-envelope';
  import IconButton from '../ui/IconButton.svelte';
  let {active=false}:{active?:boolean}=$props();
  const caption=decayCaption(),id=$props.id();
  let open=$state(false),pinned=false;
  let anchor=$state<HTMLButtonElement>(),popup=$state<HTMLDivElement>();
  function place(){
    if(!anchor||!popup)return;
    const r=anchor.getBoundingClientRect(),w=Math.min(490,window.innerWidth-24);
    Object.assign(popup.style,{width:`${w}px`,left:`${Math.max(12,Math.min(r.right-w,window.innerWidth-w-12))}px`,top:'12px'});
    const h=popup.getBoundingClientRect().height;
    popup.style.top=`${Math.max(12,Math.min(r.bottom+8,window.innerHeight-h-12))}px`;
  }
  function show(){if(!popup)return;if(!popup.matches(':popover-open'))popup.showPopover();open=true;place();}
  function close(){pinned=false;popup?.hidePopover();open=false;}
  function leave(){if(!pinned&&document.activeElement!==anchor)close();}
  // Manual top-layer behavior keeps a second click on the trigger from being
  // light-dismissed and immediately reopened by the same click.
  $effect(()=>{
    if(!open)return;
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){close();event.preventDefault();event.stopPropagation();}};
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  });

</script>
<svelte:window onresize={()=>{if(open)place();}} onpointerdown={e=>{if(open&&!anchor?.contains(e.target as Node)&&!popup?.contains(e.target as Node))close();}} />
{#snippet content()}
  {#each caption.decays as d}<p>λ<sub>{d.isotope}</sub> = {d.mantissa} × 10<sup>{d.exponent.replace('-','−')}</sup> yr<sup>−1</sup> ± {d.percent} % (2σ), {d.citation}</p>{/each}
  <p><sup>238</sup>U/<sup>235</sup>U = {caption.uranium} (held fixed), {caption.uraniumCitation}</p>
  <p>{caption.method}</p>
{/snippet}
<!-- Hover and keyboard/button activation share a native top-layer surface, clear of clipped plots. -->
<div class="decay-caption" data-testid="decay-basis" data-band-active={active}>
  <!-- svelte-ignore a11y_no_static_element_interactions (The button supplies keyboard access.) -->
  <div class="caption-trigger" onpointerenter={show} onpointerleave={leave} onfocusin={show} onfocusout={e=>{if(!pinned&&!popup?.contains(e.relatedTarget as Node))close();}}>
    <IconButton size="small" icon="info" label="Decay constants and band method" title="Decay constants and Concordia uncertainty method" bind:element={anchor} aria-expanded={open} aria-controls={`${id}-basis`} aria-describedby={open?`${id}-basis`:undefined} onclick={()=>{if(pinned)close();else {pinned=true;show();}}} />
  </div>
  <div id={`${id}-basis`} class="caption-popover" data-testid="decay-caption-popover" role="tooltip" aria-label="Decay constants and band method" popover="manual" bind:this={popup} ontoggle={e=>{open=(e as ToggleEvent).newState==='open';if(!open)pinned=false;}}>
    {@render content()}
  </div>
</div>
<style>
  .decay-caption { flex: none; min-width: 0; display:inline-flex;align-items:center; color: var(--text-muted); font-size: var(--font-label); line-height: 1.45; overflow-wrap: anywhere; }
  .caption-trigger { display: inline-flex; align-items: center; min-width: 0; border-radius: var(--radius-sm); }
  .caption-popover { position: fixed; inset: auto; margin: 0; box-sizing: border-box; max-width: calc(100vw - 24px); max-height: calc(100vh - 24px); overflow: auto; padding: 12px 14px; border: 1px solid color-mix(in srgb, var(--text) 14%, transparent); border-radius: var(--radius-sm); background: var(--plot-bg); color: var(--text); font-size: var(--font-label); font-variant-numeric: tabular-nums; line-height: 1.5; overflow-wrap: anywhere; box-shadow: var(--glass-shadow); }
  .caption-popover p:last-child { color: var(--text-muted); margin-top: 4px; padding-top: 6px; border-top: 1px solid var(--hairline); }
  p { margin: 0; padding: 2px 0; }
  sup, sub { font-size: 0.8em; line-height: 0; }
</style>
