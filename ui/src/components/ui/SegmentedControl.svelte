<!-- Usage: <SegmentedControl {options} bind:value label="Views" />; view switches only. -->
<script lang="ts">
  import { segmentedIndex, type SegmentedOption } from '../../lib/ui-controls';
  let { options, value = $bindable(), label, onchange, size = 'normal', wrap = false, disabled = false }: {
    options: SegmentedOption[]; value: string; label: string; onchange?: (value: string) => void; size?: 'small' | 'normal'; wrap?: boolean; disabled?: boolean;
  } = $props();
  let buttons = $state<HTMLButtonElement[]>([]);
  const active = $derived(Math.max(0, options.findIndex(option => option.value === value)));
  function select(index: number) { value = options[index].value; onchange?.(value); }
  function keyboard(event: KeyboardEvent, index: number) {
    const next = segmentedIndex(event.key, index, options.length);
    if (next === null || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); select(next); buttons[next]?.focus();
  }
</script>
<div class="segments" class:small={size === 'small'} class:wrap role="radiogroup" aria-label={label}>
  {#each options as option, index (option.value)}
    <button type="button" value={option.value} role="radio" aria-checked={value === option.value} aria-label={option.ariaLabel ?? option.label}
      title={option.title ?? option.ariaLabel ?? option.label} tabindex={index === active ? 0 : -1}
      {disabled} bind:this={buttons[index]} onclick={() => select(index)} onkeydown={event => keyboard(event, index)}>{option.label}</button>
  {/each}
</div>
<style>
  .segments { display: inline-flex; flex: none; border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: var(--glass-strong); }
  button { border: 0; border-radius: 0; height: calc(var(--control-height) - 2px); padding: 2px 10px; font-size: var(--font-label); background: transparent; cursor: pointer; white-space: nowrap; }
  button + button { border-left: 1px solid var(--hairline); }
  button:first-child { border-radius: calc(var(--radius-sm) - 1px) 0 0 calc(var(--radius-sm) - 1px); }
  button:last-child { border-radius: 0 calc(var(--radius-sm) - 1px) calc(var(--radius-sm) - 1px) 0; }
  button[aria-checked=true] { background: var(--accent-soft); color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  button:hover { background-color: var(--row-hover); }
  button:active { background-image: linear-gradient(var(--press), var(--press)); }
  button:focus-visible { position: relative; z-index: 1; outline: 2px solid var(--focus); outline-offset: 2px; }
  .small button { height: calc(var(--control-height) - 2px); padding: 2px 8px; font-size:var(--font-label); }
  .wrap { flex-wrap: wrap; width: fit-content; min-width: 0; max-width: 100%; }
  .wrap button { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; }
  button:disabled { opacity: .5; cursor: default; }
</style>
