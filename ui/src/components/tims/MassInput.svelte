<script lang="ts">
  import { fullMassPaste, massDraft, massParts } from '../../lib/tims-mass-input';
  let { label, value, onchange, defaultWhole = '0', disabled = false, readonly = false, ondecimalkeydown }: {
    label: string; value: string; onchange: (value: string) => void; defaultWhole?: string;
    disabled?: boolean; readonly?: boolean; ondecimalkeydown?: (event: KeyboardEvent) => void;
  } = $props();
  const parts = $derived(massParts(value, defaultWhole));
  let wholeInput: HTMLInputElement | undefined, decimalInput: HTMLInputElement | undefined;
  export function focusDecimal() { decimalInput?.focus(); decimalInput?.select(); }
  function paste(event: ClipboardEvent) {
    if (disabled || readonly) return;
    const reading = fullMassPaste(event.clipboardData?.getData('text/plain') ?? '');
    if (reading !== null) { event.preventDefault(); onchange(reading); }
  }
</script>
<div class="mass-input" role="group" aria-label={label}>
  <span class="mass-context">{label}</span>
  <div class="mass-parts">
    <label><span class="small muted">Whole grams</span>
      <input bind:this={wholeInput} type="text" inputmode="numeric" aria-label={`${label}; Whole grams`}
        value={parts.whole} {disabled} {readonly} onpaste={paste}
        oninput={event => onchange(massDraft(event.currentTarget.value, parts.decimal))} />
    </label>
    <span class="separator" aria-hidden="true">.</span>
    <label><span class="small muted">Decimal digits</span>
      <input bind:this={decimalInput} type="text" inputmode="numeric" aria-label={`${label}; Decimal digits`}
        value={parts.decimal} {disabled} {readonly} onpaste={paste}
        oninput={event => onchange(massDraft(parts.whole, event.currentTarget.value))}
        onkeydown={event => {
          if (event.key === 'ArrowLeft' && decimalInput?.selectionStart === 0 && decimalInput.selectionEnd === 0) {
            event.preventDefault(); wholeInput?.focus(); wholeInput?.select();
          } else ondecimalkeydown?.(event);
        }} />
    </label>
    <span class="units" aria-hidden="true">g</span>
  </div>
</div>
<style>
  .mass-input { max-width:100%; }
  .mass-context { overflow-wrap:anywhere; }
  .mass-input, label { display:grid;gap:4px;min-width:0; }
  .mass-parts { display:grid;grid-template-columns:minmax(0, .75fr) auto minmax(0, 1.25fr) auto;gap:4px;align-items:end;min-width:0; }
  input { width:100%;min-width:0;padding-inline:.45rem;font-variant-numeric:tabular-nums; }
  .small { font-size:var(--font-label); }
  .separator, .units { padding-bottom:.45rem; }
</style>
