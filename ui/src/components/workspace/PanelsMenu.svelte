<script lang="ts">
  import { tick } from 'svelte';
  import { openOverlay, closeOverlay } from '../../lib/overlays.svelte';
  let { items, onchange }: {items: {id: string; title: string; checked: boolean; disabled?: boolean}[]; onchange: (id: string) => void} = $props();
  const id = $props.id();
  let trigger = $state<HTMLButtonElement>(), menu = $state<HTMLDivElement>(), open = $state(false);
  let current = $state('');
  function focus(index: number) {
    const buttons = [...(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]') ?? [])];
    const button = buttons[(index + buttons.length) % buttons.length];
    if (button) {current = button.dataset.id ?? ''; button.focus();}
  }
  function close(restore = true) {
    if (menu?.matches(':popover-open')) menu.hidePopover();
    if (restore) trigger?.focus();
  }
  async function show(last = false) {
    menu?.showPopover();
    await tick();
    focus(last ? items.length - 1 : 0);
  }
  function place() {
    if (!trigger || !menu) return;
    const r = trigger.getBoundingClientRect(), width = Math.min(232, innerWidth - 16);
    menu.style.left = `${Math.max(8, Math.min(r.right - width, innerWidth - width - 8))}px`;
    menu.style.top = `${Math.min(r.bottom + 4, innerHeight - 80)}px`;
    menu.style.width = `${width}px`;
    menu.style.maxHeight = `${Math.max(64, innerHeight - r.bottom - 12)}px`;
  }
  function toggle(event: ToggleEvent) {
    open = event.newState === 'open';
    if (open) { place(); openOverlay(id); } else closeOverlay(id);
  }
  function key(event: KeyboardEvent) {
    const index = items.findIndex(item => item.id === current);
    if (event.key === 'Escape') {event.preventDefault(); event.stopPropagation(); close();}
    else if (event.key === 'Tab') close();
    else if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      event.preventDefault();
      focus(event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && event.key !== ' ') {
      const ordered = [...items.slice(index + 1), ...items.slice(0, index + 1)];
      const next = ordered.find(item => item.title.toLowerCase().startsWith(event.key.toLowerCase()));
      if (next) {event.preventDefault(); focus(items.indexOf(next));}
    }
  }
  $effect(() => () => closeOverlay(id));
</script>
<svelte:window onresize={() => close(false)} />
<button class="btn panels-trigger" data-panels-trigger bind:this={trigger} aria-haspopup="menu" aria-expanded={open} aria-controls={id}
  onclick={() => open ? close() : void show()}
  onkeydown={e => {if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {e.preventDefault(); void show(e.key === 'ArrowUp');}}}>Panels</button>
<!-- svelte-ignore a11y_interactive_supports_focus (The menu uses roving item focus.) -->
<div {id} bind:this={menu} class="panel-choices" role="menu" aria-label="Panels" popover="auto" onbeforetoggle={toggle} onkeydown={key}>
  {#each items as item (item.id)}
    <button type="button" role="menuitemcheckbox" data-id={item.id} aria-checked={item.checked} aria-disabled={item.disabled || undefined}
      tabindex={current === item.id ? 0 : -1} onfocus={() => current = item.id}
      onclick={() => {if (!item.disabled) onchange(item.id);}}>
      <span class="check-box" aria-hidden="true">{item.checked ? '✓' : ''}</span><span class="panel-name">{item.title}</span>
    </button>
  {/each}
  <small class="muted">At least one plot must stay visible.</small>
</div>
<style>
  .panels-trigger {font-size:var(--font-label);font-weight:500;padding:0.2rem 0.7rem;white-space:nowrap;}
  .panels-trigger[aria-expanded=true] {background:var(--accent-soft);border-color:var(--accent);color:var(--text);}
  .panel-choices {position:fixed;inset:auto;margin:0;box-sizing:border-box;overflow:auto;padding:6px;background:var(--plot-bg);color:var(--text);border:1px solid color-mix(in srgb,var(--text) 14%,transparent);border-radius:var(--radius-sm);box-shadow:var(--glass-shadow);}
  .panel-choices:popover-open {display:grid;gap:2px;}
  .panel-choices button {display:flex;align-items:center;gap:8px;width:100%;min-width:0;text-align:left;min-height:var(--control-compact);padding:4px 8px;border:0;border-radius:calc(var(--radius-sm) - 2px);background:transparent;color:var(--text);font-size:var(--font-label);cursor:pointer;}
  .panel-choices button:hover:not([aria-disabled=true]),.panel-choices button:focus-visible {background:var(--row-hover);}
  .panel-choices button:active:not([aria-disabled=true]) {background-image:linear-gradient(var(--press),var(--press));}
  .panel-choices button[aria-disabled=true] {color:var(--text-muted);cursor:default;}
  .check-box {display:inline-grid;place-items:center;width:15px;height:15px;flex:none;border:1px solid var(--text-faint);border-radius:4px;background:transparent;color:transparent;font-size:var(--font-label);font-weight:600;line-height:1;}
  .panel-choices button[aria-checked=true] .check-box {background:var(--accent);border-color:var(--accent);color:var(--accent-contrast);}
  .panel-choices button[aria-disabled=true][aria-checked=true] .check-box {background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 45%,var(--hairline));color:var(--accent);}
  .panel-name {min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  small {margin-top:3px;padding:6px 8px 2px;border-top:1px solid var(--hairline);font-size:var(--font-label);line-height:1.35;}
</style>
