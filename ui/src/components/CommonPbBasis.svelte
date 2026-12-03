<script lang="ts">
  import { readCommonPb,formatCommonPb } from '../lib/common-pb';
  let {stored}:{stored:unknown}=$props();
  const text=$derived(formatCommonPb(readCommonPb(stored)));
</script>
<p class="small basis" data-testid="common-pb-basis"><strong>Common Pb:</strong> {text}</p>
<style>.basis{margin:4px 0;overflow-wrap:anywhere;min-width:0}</style>
