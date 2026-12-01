<script lang="ts">
  let { label, horizontal = false, value, min, max, ondelta, onreset, onend = () => {}, inactive = false }: {
    label: string; horizontal?: boolean; value: number; min: number; max: number;
    ondelta: (delta: number) => void; onreset: () => void; onend?: () => void; inactive?: boolean;
  } = $props();
  let drag: {id: number; at: number} | null = null;
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    e.currentTarget instanceof HTMLElement && e.currentTarget.setPointerCapture(e.pointerId);
    drag = {id: e.pointerId, at: horizontal ? e.clientY : e.clientX};
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    const at = horizontal ? e.clientY : e.clientX;
    ondelta(at - drag.at); drag.at = at;
  }
  function end() { if (drag) onend(); drag = null; }
  function key(e: KeyboardEvent) {
    const back = horizontal ? 'ArrowUp' : 'ArrowLeft', forward = horizontal ? 'ArrowDown' : 'ArrowRight';
    if (e.key === 'Home') { e.preventDefault(); onreset(); }
    if (e.key === back || e.key === forward) { e.preventDefault(); ondelta((e.key === back ? -1 : 1) * (e.shiftKey ? 40 : 10)); onend(); }
  }
</script>
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (ARIA range separator is keyboard resizable) -->
<div role="separator" tabindex={inactive ? -1 : 0} aria-hidden={inactive || undefined} aria-label={label} aria-orientation={horizontal ? 'horizontal' : 'vertical'} aria-valuenow={Math.round(value * 100) / 100} aria-valuemin={min} aria-valuemax={max}
  class="splitter" class:horizontal class:inactive onpointerdown={down} onpointermove={move} onpointerup={end} onpointercancel={end} onlostpointercapture={end} ondblclick={onreset} onkeydown={key}></div>
<style>
  .inactive{visibility:hidden;pointer-events:none;min-width:0!important;min-height:0!important}
  .splitter{touch-action:none;cursor:col-resize;min-width:8px;min-height:8px;border-radius:3px;background:transparent}.horizontal{cursor:row-resize}.splitter:hover,.splitter:focus-visible{background:var(--accent-soft);outline:1px solid var(--accent)}
</style>
