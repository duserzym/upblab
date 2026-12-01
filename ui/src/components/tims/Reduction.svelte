<script lang="ts">
  import Facts from '../ui/Facts.svelte';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { identity } from '../../lib/identity.svelte';
  import { reduction, type ReductionFraction } from '../../lib/tims-reduction-api';
  import { capsuleLabel, tims, type FractionOut, type ListPage } from '../../lib/tims-api';
  import { nextReduction, runChip, overviewRevisions, datePairs, formatTimsPair, formatTimsMetric, stored, revisionState, unavailable, timsPairTitle } from '../../lib/tims-reduction-display';
  import { outbox } from '../../lib/outbox.svelte';
  import { launchReduction } from '../../lib/tims-reduction-launch';
  import ReductionRevision from './ReductionRevision.svelte';
  import ReductionDetail from './ReductionDetail.svelte';
  import SegmentedControl from '../ui/SegmentedControl.svelte';
  import StatusChip from '../ui/StatusChip.svelte';
  let { batch, lab, fractions }: { batch: string; lab: string; fractions: FractionOut[] } = $props();
  let mode = $state('batch'), sample = $state(''), selected = $state('');
  let registry = $state.raw<FractionOut[]>([]), registryPage = $state.raw<ListPage<FractionOut> | null>(null);
  const fractionIndex = $derived(new Map([...fractions, ...registry].map(fraction => [fraction.id, fraction])));
  let rows = $state.raw<ReductionFraction[]>([]), page = $state.raw<ListPage<ReductionFraction> | null>(null);
  let error = $state(''), busy = $state(false), message = $state('');
  let generation = 0, registryGeneration = 0;
  let registryBusy = $state(false), registryError = $state('');
  const samples = $derived([...new Map(fractions.map(fraction => [fraction.sample.id, fraction.sample])).values()]);
  const source = $derived(JSON.stringify([identity.target?.server, identity.account?.id, identity.revision]));
  const context = $derived(JSON.stringify([source, batch, mode, sample]));
  $effect(() => { void batch; void source; void mode; void sample; untrack(() => { selected = ''; rows = []; registry = []; registryPage = null; registryBusy = false; registryError = message = ''; registryGeneration++; page = null; void load(); }); });
  onDestroy(() => { generation++; registryGeneration++; });
  onMount(() => outbox.subscribe(entry => { if (rows.some(row => entry.objectKey === `reduction:${row.fraction_id}` || row.runs.some(run => entry.objectKey === `acquisition:${run.id}`))) void load(); }));
  async function load(more = false) {
    const gen = ++generation, owner = context; busy = true; error = '';
    try {
      if (mode === 'sample' && !sample) return;
      if (!more && mode === 'sample') void loadRegistry();
      const next = more ? await page?.more() : await reduction.overview(mode === 'batch' ? { batch_id: batch } : { sample_id: sample });
      if (gen !== generation || owner !== context || !next) return;
      rows = more ? [...rows, ...next.items] : next.items; page = next;
    } catch (e) { if (gen === generation && owner === context) error = String(e); } finally { if (gen === generation && owner === context) busy = false; }
  }
  async function loadRegistry(more = false) {
    const gen = ++registryGeneration, owner = context; registryBusy = true; registryError = '';
    try {
      const catalog = more ? await registryPage?.more() : await tims.fractions({ sample });
      if (gen !== registryGeneration || owner !== context || !catalog) return;
      registry = more ? [...registry, ...catalog.items] : catalog.items; registryPage = catalog;
    } catch (e) { if (gen === registryGeneration && owner === context) registryError = String(e); }
    finally { if (gen === registryGeneration && owner === context) registryBusy = false; }
  }
  async function launch(app: 'filament' | 'idtims', kind: 'fraction' | 'batch' | 'sample', id: string) {
    const owner = context; message = '';
    try { await launchReduction(app, kind, id); if (owner === context) message = `Opened ${app === 'filament' ? 'filament' : 'ID-TIMS Reduction'}. It uses its own UPbDB connection and sign-in.`; }
    catch (e) { if (owner === context) message = String(e); }
  }
</script>
<section class="stack reduction" aria-label="TIMS reduction" data-testid="tims-reduction">
  <header class="row"><h3>Reduction</h3><SegmentedControl label="Reduction scope" value={mode} options={[{value:'batch',label:'Batch'},{value:'sample',label:'Sample'}]} onchange={value => mode = value} size="small" />
    {#if mode === 'sample'}<label>Sample<select aria-label="Reduction sample" bind:value={sample}><option value="">Choose sample</option>{#each samples as item}<option value={item.id}>{item.name}</option>{/each}</select></label>{/if}
    <button class="btn small" disabled={busy} onclick={() => void load()}>Refresh reduction</button>
    <button class="btn small" class:primary={!selected} onclick={() => void launch('filament', 'batch', batch)}>Open batch in filament</button>
    <button class="btn small" disabled={mode === 'sample' && !sample} onclick={() => void launch('idtims', mode === 'sample' ? 'sample' : 'batch', mode === 'sample' ? sample : batch)}>Calculate {mode} dates</button>
  </header>
  <p class="muted small">Stored engine results only; dates ± 2σ in Ma. Approve immutable revisions in fraction details.</p>
  {#if message}<p role="status">{message}</p>{/if}{#if error}<p class="error" role="alert">{error}</p>{/if}{#if busy}<p role="status">Loading reduction…</p>{/if}
  {#if registryError}<p class="error" role="status">Capsule labels: {registryError}</p><button class="btn small" onclick={() => void loadRegistry()}>Retry capsule labels</button>{/if}
  {#if registryPage?.nextCursor}<button class="btn small" disabled={registryBusy} onclick={() => void loadRegistry(true)}>Load more capsule labels</button>{/if}
  {#if selected}<ReductionDetail fraction={selected} lab={fractionIndex.get(selected)?.lab_id ?? (mode === 'batch' ? lab : '')} onclose={() => selected = ''} />{:else}
    <section class="reduction-table" aria-label="Fraction reduction overview">
      <table>
        <colgroup><col class="fraction-col" /><col class="sample-col" /><col class="runs-col" /><col class="ratio-col" />{#each datePairs as _}<col class="date-col" />{/each}{#each [1,2,3] as _}<col class="chemistry-col" />{/each}<col class="action-col" /></colgroup>
        <thead><tr><th scope="col">Capsule / fraction</th><th scope="col">Sample</th><th scope="col">Runs</th><th scope="col">Ratios</th>{#each datePairs as pair}<th scope="col" class="date-heading">{pair.label}<span>Ma ± 2σ</span></th>{/each}<th scope="col" class="chemistry-col">Th/U</th><th scope="col" class="chemistry-col">Pb*/Pbc</th><th scope="col" class="chemistry-col">Pbc<span>pg</span></th><th scope="col">Next</th></tr></thead>
        <tbody>
        {#each rows as row (row.fraction_id)}
          {@const fraction = fractionIndex.get(row.fraction_id)}
          {@const next = nextReduction(row)}
          {@const dateRevisions = overviewRevisions(row.current_date, row.latest_date)}
          <!-- The fraction button provides native keyboard access; clicking any non-action cell opens the same detail. -->
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
          <tr data-testid="reduction-row" onclick={() => selected = row.fraction_id}>
            <th scope="row"><button class="fraction-link" aria-label={`Open fraction ${row.name}`} onclick={event => { event.stopPropagation(); selected = row.fraction_id; }}><strong><Facts values={{Capsule: fraction ? capsuleLabel(fraction) : unavailable, Fraction: row.name}} /></strong></button></th>
            <td class="sample" title={fraction?.sample.name ?? samples.find(item => item.id === row.sample_id)?.name ?? 'Sample name unavailable'}>{fraction?.sample.name ?? samples.find(item => item.id === row.sample_id)?.name ?? unavailable}</td>
            <td class="runs"><StatusChip text={runChip(row.runs, 'Pb', row.runs_truncated)} /><StatusChip text={runChip(row.runs, 'U', row.runs_truncated)} /></td>
            <td class="revisions">{#each overviewRevisions(row.current_ratio, row.latest_ratio) as revision}<ReductionRevision {revision} />{:else}<StatusChip text="None" />{/each}</td>
            {#each datePairs as pair, index}<td class="num dates">{#each dateRevisions as revision}<div class="date-value">{#if dateRevisions.length > 1 || !revision.is_current || revision.is_stale}<span class="state">{#if index === 0}{#if dateRevisions.length > 1 || !revision.is_current}<StatusChip {...revisionState(revision)} />{/if}{#if revision.is_stale}<StatusChip text="Stale" tone="warning" />{/if}{/if}</span>{/if}<span title={timsPairTitle(revision[pair.value], revision[pair.error])}>{formatTimsPair(revision[pair.value], revision[pair.error])}</span></div>{:else}{unavailable}{/each}</td>{/each}
            {#each ['th_u','pb_star_pbc','pbc_pg'] as key}<td class="num chemistry-col" title={stored((row.current_date ?? row.latest_date)?.[key] as number | string | null)}>{formatTimsMetric((row.current_date ?? row.latest_date)?.[key] as number | string | null, key as 'th_u' | 'pb_star_pbc' | 'pbc_pg')}</td>{/each}
            <td class="action"><button class="btn small" onclick={event => { event.stopPropagation(); if (next.label === 'Review draft') selected = row.fraction_id; else void launch(next.app, 'fraction', row.fraction_id); }}>{next.label}</button></td>
          </tr>
        {:else}<tr><td colspan="11">{busy ? 'Loading reduction…' : mode === 'sample' && !sample ? 'Choose a sample.' : error ? 'Reduction unavailable.' : 'No fractions in this scope.'}</td></tr>{/each}
        </tbody>
      </table>
    </section>
    {#if page?.nextCursor}<button class="btn" disabled={busy} onclick={() => void load(true)}>Load more fractions</button>{/if}
  {/if}
</section>
<style>
  .reduction{min-width:0;min-height:0;overflow:auto;padding:8px;container-type:inline-size}.row{flex-wrap:wrap;gap:6px}h3,p{margin:0}.small{font-size:var(--font-label)}label{display:flex;gap:4px;align-items:center;font-size:var(--font-label)}select{max-width:200px;min-width:0}button{white-space:normal}
  .reduction-table{min-width:0;border:1px solid var(--hairline);border-radius:var(--radius-sm);background:var(--glass)}table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:var(--font-label)}thead{position:sticky;top:0;z-index:2;background:var(--glass-strong);backdrop-filter:blur(20px)}th,td{padding:6px 5px;border-bottom:1px solid var(--hairline);text-align:left;vertical-align:middle;min-width:0;overflow-wrap:anywhere}thead th{font-size:var(--font-label);font-weight:500;color:var(--text-muted)}thead th span{display:block;font-size:var(--font-label)}tbody tr:last-child>*{border-bottom:0}tbody tr:hover{background:var(--row-hover);cursor:pointer}tbody th{font-weight:600}.fraction-link{border:0;background:transparent;text-align:left;padding:0;color:var(--text);cursor:pointer;width:100%;font-size:var(--font-label)}.fraction-link:focus-visible,.action button:focus-visible{outline:2px solid var(--focus);outline-offset:3px}.sample{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.runs :global(.status){display:block;font-size:var(--font-label);padding:1px 4px;margin:2px 0}.revisions :global(.revision)+:global(.revision){margin-top:5px}.num{text-align:right;font-variant-numeric:tabular-nums}.date-value+.date-value{margin-top:5px}.date-value>span:last-child{display:block;white-space:nowrap}.state{display:block;min-height:14px}.state :global(.status){font-size:var(--font-label);padding:0 3px;margin-bottom:2px}.action .btn{padding:3px 5px;font-size:var(--font-label);width:100%}.fraction-col{width:10%}.sample-col{width:8%}.runs-col{width:10%}.ratio-col{width:13%}.date-col{width:13%}.chemistry-col{width:4%}.action-col{width:8%}
  @container(max-width:1100px){.chemistry-col{display:none}.fraction-col{width:12%}.sample-col{width:9%}.runs-col{width:11%}.ratio-col{width:15%}.date-col{width:15%}.action-col{width:8%}}
  @container(max-width:800px){.sample-col,.sample,thead th:nth-child(2){display:none}.fraction-col{width:13%}.runs-col{width:12%}.ratio-col{width:15%}.date-col{width:17%}.action-col{width:9%}.date-value>span:last-child{white-space:normal}}
</style>
