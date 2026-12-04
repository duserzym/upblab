<script lang="ts">
  import Facts from '../ui/Facts.svelte';
  import { compactCommonPb, formatCommonPb } from '../../lib/common-pb';
  import TimsFractions from './TimsFractions.svelte';
  import { oversight, READ_ONLY_REASON } from '../../lib/oversight.svelte';
  import { editInAtlas, openInStudio } from '../../lib/apps.svelte';
  import AtlasGuidance from '../AtlasGuidance.svelte';
  import StudioGuidance from '../StudioGuidance.svelte';
  import { review } from '../../lib/review.svelte';
  import { shell } from '../../lib/shell.svelte';
  import { dateLabel, number, spotFractions } from '../../lib/review-data';
  const spot = $derived(review.selected);
  const hasFractions = $derived(!!spot && spotFractions(spot, review.fractionIndex).length > 0);
  const run = $derived(spot?.runId ? review.runInfo[spot.runId] : null);
  const metrics = ['206Pb/238U_age', '207Pb/206Pb_age', '206Pb/238U', '207Pb/206Pb', '207Pb/235U', '238U/206Pb', 'U', 'Th', 'Pb', 'Th/U', 'disc%'];
  const names: Record<string, string> = { '206Pb/238U_age': '206Pb/238U date (Ma)', '207Pb/206Pb_age': '207Pb/206Pb date (Ma)', 'disc%': 'Discordance (%)', 'U': 'U (ppm)', 'Th': 'Th (ppm)', 'Pb': 'Pb (ppm)' };
  const fmt = (v: unknown) => { const n = number(v); return n === null ? '—' : Number(n.toPrecision(4)).toString(); };
  /** A value with its 2se, both rounded to two significant figures of the uncertainty. */
  const pair = (v: unknown, e: unknown) => {
    const n = number(v), u = number(e);
    if (n === null) return '—';
    if (u === null || u <= 0) return fmt(n);
    const d = Math.min(8, Math.max(0, 1 - Math.floor(Math.log10(u))));
    return `${n.toFixed(d)} ± ${u.toFixed(d)}`;
  };
</script>
{#if spot}
  <div class="details" class:with-tims={hasFractions}>
    <header class="identity">
      <div class="identity-actions">
        <div class="identity-name">
          <h2>{spot.label}</h2>
          <p class="small"><Facts values={{Sample: spot.sampleName, Kind: spot.isReference ? spot.kind.replaceAll('_',' ') : null, Grain: spot.grainLabel??'none'}} /></p>
        </div>
        <div class="openers row">
        <button class="btn edit-action" aria-label="Edit in grainatlas" disabled={!!oversight.viewAs || !spot.atlasProjectId} title={oversight.viewAs ? READ_ONLY_REASON : spot.atlasProjectId ? 'Edit this spot in grainatlas (E)' : 'No published images'} onclick={() => void editInAtlas({ project: spot!.atlasProjectId, mount: spot!.mountId, spot: spot!.atlasSpotId }, 'review')}><span aria-hidden="true">✎</span> <span class="edit-long">Edit in grainatlas</span><span class="edit-short">Edit atlas</span></button>
        <button class="btn edit-action" aria-label="Edit in UPbRPy Studio" disabled={!!oversight.viewAs || !spot.runId && !spot.sessionId} title={oversight.viewAs ? READ_ONLY_REASON : spot.runId || spot.sessionId ? 'Edit this spot\'s data reduction in UPbRPy Studio (S)' : 'Not measured yet'} onclick={() => void openInStudio({ session: spot!.sessionId, run: spot!.runId, acquisition: spot!.acquisitionId }, 'review')}><span aria-hidden="true">✎</span> <span class="edit-long">Edit in UPbRPy Studio</span><span class="edit-short">Edit Studio</span></button>
        </div>
      </div>
      <p class="small muted"><Facts values={{Mount: review.mounts.find(m=>m.id===spot.mountId)?.label??spot.mountId??'Not recorded', Session: spot.sessionKey??spot.sessionId??'Not recorded'}} /></p>
      <AtlasGuidance mount={spot.mountId} from="review" />
      <StudioGuidance from="review" />
    </header>
    {#if !spot.acquisitionId || !spot.runId}
      <p class="muted">{spot.acquisitionId?'no result in this run':'not measured yet; no result in this run'}</p>
    {:else}
      <section class="date">
        <h3>Preferred date</h3>
        <p class="value">{dateLabel(spot)}{spot.date?' Ma':''}</p>
        <p class="small muted"><Facts values={{Method: `${spot.date?.method??'Not recorded'} (2σ, 2se)`, Acceptance: spot.date?.passes===true?'pass':spot.date?.passes===false?'does not pass':'not recorded'}} /></p>
      </section>
      <section class="values">
        <h3>Dates, ratios and concentrations (± 2se)</h3>
        <dl class="grid-kv small">
          {#each metrics.filter(metric => !spot.date?.method || metric !== `${spot.date.method}_age`) as metric}
            <dt>{names[metric]??metric}</dt><dd class="num">{pair(spot.values[metric], spot.values[metric+'_2e'])}</dd>
          {/each}
        </dl>
      </section>
      <section class="flags">
        <h3>Flags</h3>
        {#if spot.flags.length}<ul class="small warning">{#each spot.flags as flag}<li>{flag}</li>{/each}</ul>{:else}<p class="small faint">None recorded</p>{/if}
      </section>
    {/if}
    {#if hasFractions}<div class="tims-fractions"><TimsFractions /></div>{/if}
    <div class="more row">
      {#if spot.acquisitionId}<button class="btn" onclick={()=>void shell.handleLink(`upbdb://acquisition/${spot!.acquisitionId}`,'review')}>Raw sweeps in Sessions</button>{/if}
    </div>
    {#if spot.acquisitionId && spot.runId}
      <section class="run-info" data-testid="spot-run">
        <h3>Run</h3><div class="run-heading">
        <p class="mono small run" title={spot.runId}><Facts values={{ID: spot.runId.length > 16 ? spot.runId.slice(0,12) : spot.runId, Status: run?.is_preferred?'preferred':'not preferred'}} /></p>
          <p class="small basis" data-testid="common-pb-basis" title={`${spot.commonPb ? formatCommonPb(spot.commonPb) : 'not recorded'}. Source: stored result/run settings, or a run parameter document already in the shared 60 s cache. No additional request.`}>
            <strong>Common Pb:</strong>
            {spot.commonPb ? compactCommonPb(spot.commonPb) : 'not recorded'}
          </p>
        </div>
        <p class="small muted"><Facts values={{Pipeline: run?.pipeline_version??'not recorded', Operator: run?.run_by??'not recorded'}} /></p>
      </section>
    {/if}
  </div>
{:else}<p class="muted">Select a spot to see its stored results.</p>{/if}
<style>
  .details {display:grid;grid-template-columns:minmax(0,1fr);gap:4px;min-width:0;overflow-wrap:anywhere;}
  .details > * {min-width:0;}
  .details > p.muted {grid-column:1 / -1;}
  h2,h3,p {margin:0;} h2 {font-size:var(--font-body);overflow-wrap:anywhere;min-width:0;}
  h3 {font-size:var(--font-label);line-height:12px;font-weight:500;color:var(--text-muted);margin:0 0 2px;}
  .small,.grid-kv {font-size:var(--font-label);line-height:1.3;}
  /* Align inline fact groups to the text row, without extra baseline descenders. */
  .details :global(.facts) {vertical-align:top;line-height:inherit;column-gap:8px;}
  .identity {display:grid;gap:2px;min-width:0;} .identity p {overflow-wrap:anywhere;}
  .identity-actions {display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;}
  .identity-name {flex:1 1 180px;display:grid;gap:2px;min-width:0;}
  .openers, .more {flex-wrap:wrap;gap:4px;} .btn {font-size:var(--font-label);padding:3px 8px;white-space:normal;text-align:left;border-radius:var(--radius-sm);}
  .edit-short {display:none;}
  @container (max-width: 480px) {
    .openers .btn {padding:3px 7px;white-space:nowrap;}
    .openers .edit-long {display:none;}
    .openers .edit-short {display:inline;}
  }
  .value {font-size:var(--font-heading);font-weight:550;white-space:nowrap;color:var(--accent);}
  dd {min-width:0;} dt {min-width:0;overflow-wrap:anywhere;} .num {white-space:nowrap;overflow-wrap:normal;}
  .run {overflow-wrap:anywhere;}
  .run-heading {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;gap:2px 8px;min-width:0;}
  .run-heading .run {flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .basis {flex:1 1 140px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  ul {margin:0;padding-left:16px;} .warning {color:var(--warning);}
  .grid-kv {grid-template-columns:minmax(0,1fr) max-content;gap:1px 8px;margin:0;}
  .grid-kv dd {box-shadow:inset 0 -1px var(--hairline);}
  /* The dock body is the query container for the grid itself. */
  @container (min-width: 420px) {
    .details {grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);grid-template-areas:"id id" "date flags" "values values" "run run" "more more";align-items:start;column-gap:8px;}
    .details.with-tims {grid-template-areas:"id id" "date flags" "values values" "run run" "more more" "tims tims";}
    .grid-kv {grid-template-columns:minmax(min-content,1fr) max-content minmax(min-content,1fr) max-content;}
    .tims-fractions {grid-area:tims;min-width:0;}
    .identity {grid-area:id;} .date {grid-area:date;} .values {grid-area:values;} .flags {grid-area:flags;} .more {grid-area:more;} .run-info {grid-area:run;}
    .identity-actions {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;}
    .run-info {display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;}
    .run-info h3 {grid-row:1 / span 2;margin:0;line-height:inherit;}
    .run-info p {min-width:0;}
  }
  @container (min-width: 560px) {
    .details {grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) auto;grid-template-areas:"id id id" "date flags more" "values values values" "run run run";}
    .details.with-tims {grid-template-areas:"id id id" "date flags more" "values values values" "run run run" "tims tims tims";}
  }
  @container (min-width: 900px) {
    .identity-actions {display:flex;}
    .grid-kv {grid-template-columns:minmax(min-content,1fr) max-content;}
    .details {grid-template-columns:minmax(0,1fr) minmax(0,1.3fr) minmax(0,0.9fr);grid-template-areas:"id values flags" "date values more" "run run run";}
    .details.with-tims {grid-template-areas:"id values flags" "date values more" "run run run" "tims tims tims";}
  }
</style>
