<script lang="ts">
  let { name }: { name: string } = $props();
</script>

<span class="wrapping-name" title={name}>{#each name.split(/(?<=[_.-])/) as part}{part}<wbr />{/each}</span>

<style>
  .wrapping-name { overflow-wrap: anywhere; white-space: normal; min-width: 0; }
</style>
