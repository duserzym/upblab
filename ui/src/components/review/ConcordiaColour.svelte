<script lang="ts">
  import { concordiaColour, concordiaColours, saveConcordiaColour, resetConcordiaColour } from '../../lib/concordia-colour.svelte';
  import { canvasColor } from '../../lib/chart-colors';
  import { containedPopover } from '../../lib/contained-popover';
  let { disabled = false }: { disabled?: boolean } = $props();
  const id = $props.id();
  const colour = $derived(concordiaColour());
  let anchor = $state<HTMLButtonElement>(), popup = $state<HTMLDivElement>();
  let open = $state(false), custom = $state('#009e73');
  function opened(event: Event) {
    const wasOpen = open;
    open = (event as ToggleEvent).newState === 'open';
    // WebKit does not focus clicked buttons, so native restoration can miss the swatch.
    if (wasOpen && !open && !disabled) anchor?.focus({ preventScroll: true });
  }
  $effect(() => { if (open && anchor) custom = canvasColor(getComputedStyle(anchor), colour); });
  $effect(() => { if (disabled) popup?.hidePopover(); });
</script>
<button class="chip colour-swatch" type="button" data-testid="concordia-colour-swatch" aria-label="Concordia uncertainty colour" title="Concordia uncertainty colour"
  {disabled} bind:this={anchor} popovertarget={id} aria-haspopup="dialog" aria-expanded={open} aria-controls={id}><i style:background={colour} aria-hidden="true"></i></button>
<div {id} class="panel stack colour-popover" role="dialog" aria-label="Concordia uncertainty colour" data-testid="concordia-colour-popover" popover="auto" bind:this={popup} ontoggle={opened}
  use:containedPopover={{ anchor: () => anchor, w: 246, h: 164 }}>
  <span class="small">Concordia uncertainty</span>
  <div class="presets" role="group" aria-label="Preset colours">
    {#each concordiaColours as preset}
      <button class="chip colour-swatch" type="button" aria-label={preset.name} title={preset.name} aria-pressed={colour === preset.value}
        onclick={() => void saveConcordiaColour(preset.value)}><i style:background={preset.value} aria-hidden="true"></i></button>
    {/each}
  </div>
  <label class="custom">Custom colour <input type="color" aria-label="Custom concordia uncertainty colour" bind:value={custom} oninput={e => void saveConcordiaColour(e.currentTarget.value)} /></label>
  <button class="btn" type="button" onclick={() => void resetConcordiaColour()}>Reset to default</button>
</div>
<style>
  .colour-swatch{display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;min-height:34px;padding:0;border-radius:var(--radius-sm);}
  .colour-swatch i{display:block;width:18px;height:18px;border:1px solid var(--hairline);border-radius:var(--radius-sm);}
  .colour-swatch[aria-pressed=true]{outline:2px solid var(--accent);outline-offset:-2px;}
  .colour-popover{padding:8px;gap:6px;background:var(--plot-bg);color:var(--text);border:1px solid var(--hairline);font-size:var(--font-label);}
  .colour-popover:not(:popover-open){display:none;}
  .presets{display:flex;flex-wrap:wrap;gap:4px;}
  .custom{display:flex;align-items:center;justify-content:space-between;gap:8px;}
  input[type=color]{width:44px;height:34px;padding:2px;cursor:pointer;}
</style>
