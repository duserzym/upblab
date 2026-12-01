<script lang="ts">
  import { storedNeutralInk } from '../../lib/chart-colors';
  import { datasetColor, type DatasetRef } from '../../lib/compilation';
  let {ref}:{ref:DatasetRef}=$props();
</script>
<svg class="dataset-symbol" viewBox="0 0 32 18" width="32" height="18" aria-hidden="true" style:color={datasetColor(ref)===storedNeutralInk?'var(--text)':datasetColor(ref)}>
  <path d="M1 9H31" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray={ref.style?.dash} />
  {#if ref.style?.marker==='square'}<rect x="12" y="5" width="8" height="8" fill="currentColor" />
  {:else if ref.style?.marker==='triangle'}<path d="M16 4L21 13H11Z" fill="currentColor" />
  {:else if ref.style?.marker==='diamond'}<path d="M16 3L21 9L16 15L11 9Z" fill="currentColor" />
  {:else if ref.style?.marker==='cross'}<path d="M11 9H21M16 4V14" stroke="currentColor" stroke-width="2" />
  {:else}<circle cx="16" cy="9" r="4" fill="currentColor" />{/if}
</svg>
<style>.dataset-symbol{flex:none;vertical-align:middle}</style>
