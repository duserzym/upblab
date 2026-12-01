<script lang="ts">
  import { capsulePalette, type CapsuleColor, type CapsuleHue } from '../../lib/tims-capsule-palette';
  let { value = $bindable<CapsuleColor>('automatic'), automatic, disabled = false }: { value?: CapsuleColor; automatic?: CapsuleHue; disabled?: boolean } = $props();
  const ramp = $derived(capsulePalette.find(ramp => ramp.name === (value === 'automatic' ? automatic : value)) ?? capsulePalette[0]);
  const id = $props.id();
</script>
<div class="stack color-picker">
  <label for={id}>Set color</label>
  <div class="row">
    <select {id} bind:value {disabled} aria-describedby={`${id}-scope`}>
      <option value="automatic">Automatic / reset</option>
      {#each capsulePalette as color}<option value={color.name}>{color.name[0].toUpperCase() + color.name.slice(1)}</option>{/each}
    </select>
    <span class="small muted" aria-live="polite">{value === 'automatic' ? automatic ? `Automatic: ${automatic}` : 'Assigned after creation' : ramp.name}</span>
  </div>
  {#if value !== 'automatic' || automatic}<div class="row previews" role="group" aria-label={`${ramp.name} color preview`}>
    {#each ['light', 'dark'] as theme}<span class="preview" class:dark={theme === 'dark'}><span>{theme === 'light' ? 'Light' : 'Dark'}</span>{#each ramp[theme as 'light' | 'dark'] as color}<i style:background={color} aria-hidden="true"></i>{/each}</span>{/each}
  </div>{/if}
  <p id={`${id}-scope`} class="small muted">Colors are saved on this device for your account, server and lab. Other users and devices keep their own colors.</p>
</div>
<style>
  .color-picker{gap:5px;min-width:0}.row{gap:8px;flex-wrap:wrap;align-items:center}select{max-width:18rem;min-width:0}p{margin:0}
  .preview{display:inline-flex;align-items:center;gap:4px;background:var(--preview-light-bg);color:var(--preview-light-ink);border:1px solid var(--hairline);border-radius:var(--radius-sm);padding:5px 7px;font-size:var(--font-label)}
  .preview.dark{background:var(--preview-dark-bg);color:var(--preview-dark-ink)}.preview i{display:block;width:15px;height:15px;border-radius:2px}
</style>
