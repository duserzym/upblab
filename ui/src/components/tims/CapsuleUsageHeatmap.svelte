<script lang="ts">
  import Facts from '../ui/Facts.svelte';
  import { tick } from 'svelte';
  import { shell } from '../../lib/shell.svelte';
  import { addDays } from '../../lib/tims-batch-list';
  import { containRect } from '../../lib/contain';
  import { usageLevel, type UsageDay } from '../../lib/tims-capsule-usage';
  let { name, start, end, weeks, days, loaded, partial, pinned, onpick, density = 'compact', showHeader = true }: {
    pinned: string; onpick: (date: string) => void; name: string; start: string; end: string; weeks: number; days?: Map<string, UsageDay>; loaded: boolean; partial: boolean;
    density?: 'compact' | 'comfortable'; showHeader?: boolean;
  } = $props();
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthFormat = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
  const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' });
  const displayDate = (date: string) => dateFormat.format(new Date(`${date}T00:00:00Z`));
  let hovered = $state(''), focused = $state(''), roving = $state(''), detailLimit = $state(20);
  let grid = $state<HTMLDivElement>();
  let heatmapEl = $state<HTMLDivElement>();
  let detail = $state<HTMLElement>();
  let hint = $state<HTMLDivElement>();
  let hintStyle = $state('');
  const dates = $derived(Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)));
  const labels = $derived(dates.flatMap((date, i) => (i === 0 && Number(date.slice(8)) <= 24 || date.endsWith('-01')) && date <= end
    ? [{ column: Math.floor(i / 7) + 1, month: monthFormat.format(new Date(`${date}T00:00:00Z`)) }] : []));
  const preview = $derived(hovered || focused);
  const picked = $derived(pinned ? days?.get(pinned) : undefined);
  const tabDate = $derived(roving || [...(days?.keys() ?? [])].sort().at(-1) || end);
  const practicalSummary = (date: string) => days?.get(date)?.events.slice(0, 3)
    .map(item => item.legacy ? 'Batch start' : item.label).join('. ') ?? '';
  function summary(date: string) {
    const day = days?.get(date);
    if (!day) return loaded && !partial ? 'No recorded activity' : 'No activity in loaded records';
    const steps = day.events.filter(item => !item.legacy);
    const starts = day.events.length - steps.length;
    return [steps.length ? `${day.recorded} capsule-step records. ${steps.length} step ${steps.length === 1 ? 'entry' : 'entries'}` : '',
      starts ? `${starts} batch ${starts === 1 ? 'start' : 'starts'} only` : ''].filter(Boolean).join('. ');
  }
  $effect(() => {
    const date = preview;
    if (!date || !grid || !hint || typeof window === 'undefined') { hintStyle = ''; return; }
    const cell = grid.querySelector<HTMLElement>(`[data-day="${date}"]`) ?? heatmapEl;
    if (!cell) { hintStyle = ''; return; }
    const place = () => {
      if (!hint) return;
      const bounds = { left: 8, top: 8, width: Math.max(0, window.innerWidth - 16), height: Math.max(0, window.innerHeight - 16) };
      const size = hint.getBoundingClientRect();
      const rect = containRect({ w: size.width, h: size.height }, cell.getBoundingClientRect(), bounds);
      hintStyle = `left:${Math.round(rect.left)}px;top:${Math.round(rect.top)}px`;
    };
    place();
    const onScroll = () => { hovered = ''; focused = ''; };
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => { document.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', place); };
  });
  async function focusDate(date: string) {
    roving = date;
    await tick();
    grid?.querySelector<HTMLButtonElement>(`[data-day="${date}"]`)?.focus({ preventScroll: true });
  }
  function handleKey(event: KeyboardEvent, date: string) {
    if (event.key === 'Escape') {
      if (pinned) closeDetails();
      hovered = ''; focused = '';
      return;
    }
    const delta: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    if (!(event.key in delta) && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next = event.key === 'Home' ? start : event.key === 'End' ? end : addDays(date, delta[event.key]);
    hovered = '';
    void focusDate(next < start ? start : next > end ? end : next);
  }
  function closeDetails() { const date = pinned; onpick(''); if (date) void focusDate(date); }
</script>

<svelte:window onkeydown={event => {
  if (event.key === 'Escape' && pinned && detail?.contains(event.target as Node)) {
    event.preventDefault(); closeDetails();
  }
}} />

<div class="usage">
  <div class="heatmap" class:pending={!loaded} class:comfortable={density === 'comfortable'} class:compact-row={!showHeader} bind:this={heatmapEl} style:--weeks={weeks} aria-label={`${name} usage heatmap`} role="group">
    {#if showHeader}
      <div class="months columns" aria-hidden="true">
        {#each labels as label}<span style:grid-column={label.column}>{label.month}</span>{/each}
      </div>
    {/if}
    <div class="weekdays" aria-hidden="true">
      {#each weekdays as day, i}<span>{showHeader && i % 2 ? day : ''}</span>{/each}
    </div>
    <div class="days columns" bind:this={grid}>
      {#each dates as date (date)}
        {#if date <= end}
          <button type="button" class="day" class:current={date === end} data-day={date} data-level={usageLevel(days?.get(date))}
            aria-label={`${displayDate(date)}: ${summary(date)}${practicalSummary(date) ? `. ${practicalSummary(date)}` : ''}`} aria-pressed={pinned === date}
            tabindex={tabDate === date ? 0 : -1} onpointerenter={() => hovered = date} onpointerleave={() => hovered = ''}
            onfocus={() => { focused = date; roving = date; }} onblur={() => focused = ''}
            onkeydown={event => handleKey(event, date)} onclick={() => { onpick(pinned === date ? '' : date); detailLimit = 20; }}></button>
        {:else}
          <span class="spacer" aria-hidden="true"></span>
        {/if}
      {/each}
    </div>
    {#if preview}
      <div class="hint" bind:this={hint} aria-hidden="true" style={hintStyle}>
        <strong>{displayDate(preview)}</strong>
        <span>{summary(preview)}</span>
        {#if days?.get(preview)}
          <span>{practicalSummary(preview)}{(days.get(preview)?.events.length ?? 0) > 3 ? ' …' : ''}</span>
        {/if}
      </div>
    {/if}
  </div>
  {#if pinned}
    <section class="day-detail stack" bind:this={detail} aria-label={`Usage on ${displayDate(pinned)}`}>
      <div class="detail-title row"><strong>{displayDate(pinned)}</strong><button class="btn small" onclick={closeDetails}>Close details</button></div>
      <p class="small muted">{summary(pinned)}</p>
      {#if picked}
        <ul>
          {#each picked.events.slice(0, detailLimit) as item (item.key)}
            <li><button class="btn small event-link" onclick={() => void shell.openTimsBatch(item.batch.id, item.step_id || null)}>
              <strong>{item.legacy ? 'Batch start' : item.label}</strong>
              {#if !item.legacy}<span><Facts values={{Step: item.step_name, Method: item.method_code}} /></span>{/if}
              <span><Facts values={{Samples: item.batch.samples?.map(sample => sample.name).filter(Boolean).join(', ') || 'Not recorded', Started: item.batch.samples?.length ? null : displayDate(item.batch.started_on), Capsules: item.legacy ? null : item.capsule_count}} /></span>
            </button></li>
          {/each}
        </ul>
        {#if picked.events.length > detailLimit}<button class="btn small" onclick={() => detailLimit += 20}>Show more entries ({picked.events.length - detailLimit} remaining)</button>{/if}
      {/if}
    </section>
  {/if}
</div>

<style>
  p { margin: 0; }
  .usage { display: contents; }
  /* Weeks share the available timeline width. Keep rows compact even for
     short periods; narrow calendars still shrink their cells together. */
  .heatmap { grid-column: 2; width: 100%; min-width: 0; display: grid; position: relative; grid-template-columns: 32px minmax(0, 1fr); column-gap: 6px; row-gap: 2px; }
  .heatmap.comfortable { row-gap: 4px; }
  .heatmap.compact-row { row-gap: 0; }
  .columns { display: grid; grid-template-columns: repeat(var(--weeks), minmax(0, 1fr)); gap: 2px; }
  .months { grid-column: 2; height: 17px; font-size:var(--font-label); color: var(--text-muted); white-space: nowrap; }
  .months span:nth-last-child(1) { justify-self: end; }
  .weekdays { display: grid; grid-template-rows: repeat(7, minmax(0, 1fr)); contain: size; gap: 2px; color: var(--text-muted); }
  .weekdays span { font-size:var(--font-label); line-height: 1; white-space: nowrap; align-self: center; }
  .days { grid-auto-flow: column; grid-template-rows: repeat(7, auto); align-self: start; }
  .day, .spacer { width: 100%; aspect-ratio: 1; max-height: 11px; min-width: 0; }
  .heatmap.comfortable .day, .heatmap.comfortable .spacer { max-height: 14px; }
  .day { display: block; padding: 0; border: 1px solid transparent; border-radius: 2px; background: var(--plot-grid); cursor: pointer; }
  .day[data-level="1"] { background: var(--set-1); }
  .day[data-level="2"] { background: var(--set-2); }
  .day[data-level="3"] { background: var(--set-3); }
  .day[data-level="4"] { background: var(--set-4); }
  .day[data-level="legacy"] { background: repeating-linear-gradient(135deg, var(--set-2) 0 1px, var(--plot-grid) 1px 3px); }
  .pending .day { opacity: .55; }
  .day.current { border-color: var(--hairline); }
  .day:hover, .day:focus-visible, .day[aria-pressed="true"] { outline: 2px solid var(--focus); outline-offset: 1px; z-index: 1; }
  .hint { position: fixed; z-index: 20; box-sizing: border-box; pointer-events: none; display: grid; gap: 3px; width: max-content; max-width: min(224px, calc(100vw - 16px)); max-height:calc(100vh - 16px); overflow:hidden; padding: 7px 9px; border-radius: var(--radius-sm); border: 1px solid var(--hairline); background: var(--plot-bg); color: var(--text); box-shadow: var(--glass-shadow); font-size:var(--font-label); overflow-wrap: anywhere; }
  .hint span { color: var(--text-muted); }
  .day-detail { grid-column: 1 / -1; min-width: 0; padding: 8px 0 2px; border-top: 1px solid var(--hairline); gap: 6px; }
  .detail-title { justify-content: space-between; flex-wrap: wrap; }
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
  .event-link { width: 100%; text-align: left; display: flex; flex-wrap: wrap; gap: 4px 10px; }
  .event-link span { color: var(--text-muted); }
  @media(max-width:700px){.heatmap{grid-column:1}}
</style>
