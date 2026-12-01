<script lang="ts">
  import Dock from './workspace/ReviewDock.svelte';
  import type { ComponentProps } from 'svelte';
  let props: ComponentProps<typeof Dock> = $props();
  let dock: ReturnType<typeof Dock>;
  export function applyPreset(name: import('../lib/review-layout').Preset) { dock?.applyPreset(name); }
</script>
<Dock {...props} bind:this={dock} />
