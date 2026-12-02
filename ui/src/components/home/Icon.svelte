<script lang="ts">
  import MethodIcon from '../ui/MethodIcon.svelte';
  let { kind, size = 16 }: { kind: 'folder' | 'files' | 'session' | 'images' | 'laser' | 'tims'; size?: 16 | 24 | 40 } = $props();
</script>
{#if kind === 'folder' || kind === 'files'}
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if kind === 'folder'}<path d="M3 7V5h6l2 2h10v13H3Z"/><path d="M3 10h18"/>
    {:else}<path d="M8 3h8l4 4v14H8Z"/><path d="M16 3v5h4M4 7v14M11 12h6M11 16h6"/>{/if}
  </svg>
{:else}
  <MethodIcon kind={kind === 'session' ? 'la' : kind === 'laser' ? 'log' : kind} {size} />
{/if}
<style>svg { width: 1.8rem; height: 1.8rem; flex: none; color: var(--accent); }</style>
