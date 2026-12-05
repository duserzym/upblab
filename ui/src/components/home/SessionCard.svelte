<script lang="ts">
  import MethodIcon from '../ui/MethodIcon.svelte';
  import Facts from '../ui/Facts.svelte';
  import { displayDate } from '../../lib/display-date';
  import MetaChip from '../ui/MetaChip.svelte';
  import { oversight, READ_ONLY_REASON } from '../../lib/oversight.svelte';
  import { ownerName } from '../../lib/records.svelte';
  import { localInventory } from '../../lib/local-sessions.svelte';
  import type { LocalSession } from '../../lib/platform';
  import { openInStudio } from '../../lib/apps.svelte';
  import type { SessionRow } from '../../lib/overview.svelte';
  import PinButton from './PinButton.svelte';
  import MineralIcon from './MineralIcon.svelte';
  import { plural } from '../../lib/plural';
  import { day, kindColor, kindLabel, kindSegments, runStatus } from '../../lib/home';
  import { shell } from '../../lib/shell.svelte';
  import { review } from '../../lib/review.svelte';
  let { row, local, dense = false, pinned = false, togglePin }: { row: SessionRow; local?: LocalSession; dense?: boolean; pinned?: boolean; togglePin?: () => void } = $props();
  const hatchId = $props.id();
  const s = $derived(row.session);
  const status = $derived(runStatus(row));
  const segments = $derived(kindSegments(s.acquisition_count, row.kindCounts));
  const counts = $derived(segments.map(({ kind, count }) => `${kindLabel(kind)}: ${count}`).join(', ') || 'No spots');
  const date = $derived(day(s.started_at));
  const people = $derived([dense && ownerName(s) ? `Owner: ${ownerName(s)}` : null, s.analyst ? `Analyst: ${s.analyst}` : null, s.instrument?.name ? `Instrument: ${s.instrument.name}` : null].filter(Boolean).join(', '));
  const byline = $derived([date, people].filter(Boolean).join(', ') || 'Date and analyst not recorded');
</script>
<article class="panel session-card" class:dense data-testid="session-card">
  <div class="heading">
    <MethodIcon kind="la" size={16} />
    <button class="main mono" title={`Session: ${s.session_key}. Spots: ${counts}. ${status.text}`} aria-label="Open session {s.session_key}" onclick={() => void shell.handleLink(`upbdb://session/${s.id}`, 'home')}><span class="key">{s.session_key}</span></button>
    {#if togglePin}<PinButton label={s.session_key} {pinned} toggle={togglePin} />{/if}
    <span class="mineral"><MetaChip text={s.material || 'Unspecified'}>{#snippet icon()}<MineralIcon mineral={s.material} />{/snippet}</MetaChip></span>
  </div>
  <div class="byline">
    <p class="muted small byline-text" title={byline}><Facts values={{Date: displayDate(s.started_at), Owner: dense ? ownerName(s) : null, Analyst: s.analyst, Instrument: s.instrument?.name}} /></p>
    {#if (s.laser_log_count ?? 0) > 0}
      {@const label = `${s.laser_log_count} laser log${s.laser_log_count === 1 ? '' : 's'} tied, ${s.laser_has_times ? 'with laser times' : 'no laser times'}`}
      <button class="chip access" title={label} aria-label={label} onclick={() => void shell.handleLink(`upbdb://session/${s.id}`, 'home')}>Laser log</button>
    {/if}
    {#if local}<MetaChip text="Local copy" />{/if}
    {#if row.access}<span class="access" title={row.access.owner ? `Session owner: ${row.access.owner}` : 'Your session access'}><MetaChip text={row.access.role} /></span>{/if}
  </div>
  <details class="spot-details">
    <summary class="spot-line" title={counts} aria-label={`Spot breakdown for ${s.session_key}, ${plural(s.acquisition_count, 'spot')}, ${counts}`}>
      <svg viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern id={hatchId} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill="var(--hairline)" />
            <path d="M-1 1L1 -1M0 4L4 0M3 5L5 3" stroke="var(--text-faint)" stroke-width="1" />
          </pattern>
        </defs>
        {#each segments as segment (segment.kind)}
          <rect x={segment.x} width={segment.width} height="5" fill={segment.kind === 'unclassified' ? `url(#${hatchId})` : kindColor(segment.kind)}>
            <title>{kindLabel(segment.kind)}: {segment.count}</title>
          </rect>
        {/each}
      </svg>
      <span>{plural(s.acquisition_count, 'spot')}</span>
      <span class="chevron" aria-hidden="true"></span>
    </summary>
    <ul class="breakdown small">
      {#each segments as { kind, count } (kind)}
        <li><i class:unclassified={kind === 'unclassified'} style:background-color={kind === 'unclassified' ? 'var(--bg)' : kindColor(kind)} aria-hidden="true"></i>{kindLabel(kind)} <strong>{count}</strong></li>
      {:else}
        <li>No spots</li>
      {/each}
    </ul>
  </details>
  {#if !dense && ownerName(s)}<p class="muted small ellipsis">Owner: {ownerName(s)}</p>{/if}
  <div class="footer">
    <p class="run small" title={status.text}><span class="dot" style:background={`var(--${status.tone})`} aria-hidden="true"></span><Facts values={row.preferred && status.tone==='ok' ? {Run: 'preferred', Pipeline: `${row.preferred.pipeline_name} ${row.preferred.pipeline_version}`.trim(), Completed: row.preferred.completed_at ? displayDate(row.preferred.completed_at) : null, Status: row.preferred.completed_at ? null : row.preferred.status} : {Reduction: status.text}} /></p>
    <div class="controls">
      {#if row.runs && row.runs > 0}<button class="btn" onclick={(e) => { e.stopPropagation(); shell.show('review'); void review.open({ kind: 'session', id: s.id }); }}>Review</button>{/if}
      {#if local && local.openable !== false}<button class="btn" disabled={!!localInventory.opening || !!oversight.viewAs} title={oversight.viewAs ? READ_ONLY_REASON : undefined} onclick={() => void localInventory.open(local)}>Open in UPbRPy Studio</button>
      {:else if !local}<button class="btn" disabled={!!oversight.viewAs} title={oversight.viewAs ? READ_ONLY_REASON : undefined} onclick={(e) => { e.stopPropagation(); void openInStudio({ session: s.id, run: null }, 'home'); }}>Reduce</button>{/if}
    </div>
  </div>
</article>
<style>
  .session-card { border:0; border-bottom:1px solid var(--hairline); border-radius:0; background:transparent; position: relative; min-width: 0; padding: var(--space-2) var(--space-3); display: flex; flex-direction: column; gap: var(--space-1); box-shadow: none; }
  .session-card:hover, .session-card:focus-within { border-color: var(--accent); }
  .heading { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
  .main { border: 0; background: none; padding: 0; text-align: left; color: var(--text); font-weight: 600; min-width: 0; cursor: pointer; flex: 1; }
  .key { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .main::after { content: ''; position: absolute; inset: 0; border-radius: var(--radius); }
  .chip { font-size:var(--font-label); padding: 0 var(--space-1); white-space: nowrap; }
  .mineral { display: flex; align-items: center; gap: 2px; max-width: 40%; text-transform: capitalize; }
  .byline { display: flex; align-items: center; justify-content: space-between; gap: var(--space-1); min-width: 0; }
  .access { position: relative; z-index: 1; }
  p { margin: 0; }
  .byline-text { display: flex; gap: 0.3em; min-width: 0; }
  .ellipsis { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .spot-details { position: relative; z-index: 1; }
  .spot-line { display: flex; align-items: center; gap: var(--space-1); color: var(--text-muted); cursor: pointer; list-style: none; }
  .spot-line::-webkit-details-marker { display: none; }
  .spot-line:hover { color: var(--accent); }
  .spot-line svg { height: 5px; width: 100%; min-width: 0; flex: 1; border-radius: 2px; overflow: hidden; }
  .spot-line span { white-space: nowrap; font-size:var(--font-label); }
  .chevron { width: 5px; height: 5px; border: solid currentColor; border-width: 0 1px 1px 0; transform: translateY(-1px) rotate(45deg); margin-right: 2px; }
  details[open] .chevron { transform: translateY(1px) rotate(225deg); }
  .breakdown { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-2); padding: var(--space-1) 0 0; margin: 0; }
  .breakdown li { display: inline-flex; align-items: center; gap: var(--space-1); }
  .breakdown i { width: 0.6rem; height: 0.45rem; border-radius: 2px; }
  .breakdown i.unclassified { background: repeating-linear-gradient(135deg, var(--text-faint) 0 1px, var(--hairline) 1px 3px); }
  .footer { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); }
  .run { display: flex; align-items: center; gap: var(--space-1); min-width: 0; flex: 1 1 0; font-size:var(--font-label); }
  .dot { width: 0.45rem; height: 0.45rem; }
  .controls { position: relative; z-index: 1; display: flex; flex-wrap: wrap; gap: var(--space-1); margin-left: auto; }
  .btn { padding: 0.1rem var(--space-2); font-size:var(--font-label); border-radius: var(--radius-sm); }
  .dense { border: 0; border-bottom: 1px solid var(--hairline); border-radius: 0; background: transparent; padding: var(--space-2) 0; gap: var(--space-1); }
  .dense:hover { background: var(--row-hover); }
  .dense .main { font-family: var(--font-sans); font-size:var(--font-label); }
  .dense .footer { min-height: 26px; }
</style>
