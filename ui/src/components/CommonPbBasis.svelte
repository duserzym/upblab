<script lang="ts">
  import { readCommonPb,formatCommonPb } from '../lib/common-pb';
  let {stored}:{stored:unknown}=$props();
  const text=$derived(formatCommonPb(readCommonPb(stored)));
</script>
<p class="small basis" data-testid="common-pb-basis" title={text}><strong>Common Pb:</strong> {text}</p>
<style>.basis{margin:4px 0;font-size:var(--font-label);line-height:1.4;overflow-wrap:anywhere;min-width:0;max-width:100%}</style>
