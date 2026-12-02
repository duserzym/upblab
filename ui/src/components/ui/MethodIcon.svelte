<script lang="ts">
  // Approved V2 geometry from visual-language-2026-12-02/round2.html.
  let { kind, size = 24, variant = 'tile', label }: {
    kind: 'la' | 'tims' | 'images' | 'log' | 'compile' | 'run';
    size?: 16 | 18 | 24 | 40;
    /** Navigation uses line; coloured tiles identify methods in content. */
    variant?: 'tile' | 'line';
    /** Omit beside visible text; supply an accessible name when used alone. */
    label?: string;
  } = $props();
  const id = $props.id();
  const mergeBadge = { cx: 18.5, cy: 18.5, r: 4.5 };
  const compact = $derived(size <= 18);
</script>

<span class="method-icon" class:small={compact} class:line={variant === 'line'} data-method-icon={kind} data-variant={variant} data-drawing={compact ? 'small' : 'regular'}
  style="--icon-size:{size}px;--mi:var(--method-{kind});--mf:var(--method-{kind}-fill);--ms:var(--method-{kind}-soft);--mt:var(--method-{kind}-top)"
  role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : 'true'}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
    {#if kind === 'la'}
      {#if compact}
        <path class="body" d="m2.75 16.75 4-4.5h10.5l4 4.5-4 4.5H6.75Z"/><path class="beam" d="M14 5.25h5L16.5 15.3Z"/><rect class="key" x="13.5" y="2.5" width="6" height="2.25" rx=".6"/><circle class="pit" cx="8" cy="16.75" r="1.85"/><circle class="pit" cx="16.5" cy="16.75" r="1.85"/>
      {:else}
        <path class="body" d="m2.75 16.75 4-4.5h10.5l4 4.5-4 4.5H6.75Z"/><path class="beam" d="M14 5.25h5L16.5 15.3Z"/><rect class="key" x="13.5" y="2.5" width="6" height="2.25" rx=".6"/><circle class="pit" cx="7" cy="16.75" r="1.55"/><circle class="pit" cx="11.75" cy="16.75" r="1.55"/><circle class="pit" cx="16.5" cy="16.75" r="1.55"/>
      {/if}
    {:else if kind === 'tims'}
      {#if compact}
        <rect class="body filament-base" x="4.5" y="16.25" width="15" height="2" rx=".8"/><path class="posts" d="M6 8.75V17.25M18 8.75V17.25"/><path class="ribbon" d="m6 8.05 6 2 6-2v1.4l-6 2-6-2Z"/><circle class="load" cx="12" cy="10.75" r="1.6"/>
      {:else}
        <rect class="body filament-base" x="4.5" y="16.25" width="15" height="2" rx=".8"/><path class="posts" d="M6 8.75V17.25M18 8.75V17.25"/><path class="ribbon" d="m6 8.05 6 2 6-2v1.4l-6 2-6-2Z"/><circle class="weld" cx="6" cy="8.75" r=".6"/><circle class="weld" cx="18" cy="8.75" r=".6"/><circle class="load-halo" cx="12" cy="10.75" r="3.1"/><circle class="load" cx="12" cy="10.75" r="1.45"/>
      {/if}
    {:else if kind === 'images'}
      {#if compact}
        <rect class="body" x="3" y="3" width="18" height="18" rx="2"/><path class="cut" d="m12 6 5 3.5v6L12 19l-5-3.5v-6Z"/>
      {:else}
        <rect class="body" x="3" y="3" width="18" height="18" rx="2"/><path class="cut" d="m12 5 6 4v7l-6 4-6-4V9Z"/><path class="detail" d="m12 7 4 3v5l-4 3-4-3v-5Z"/><path class="key" d="m12 10 2 1.5v2L12 15l-2-1.5v-2Z"/>
      {/if}
    {:else if kind === 'log'}
      {#if compact}
        <path class="body" d="M5 3h10l4 4v14H5Z"/><path class="cut" d="M15 3v5h4M8 12h8m-8 4h8"/>
      {:else}
        <path class="body" d="M5 3h10l4 4v14H5Z"/><path class="cut" d="M15 3v5h4M11 12h5m-5 4h5"/><path class="detail" d="M8 12h1m-1 4h1"/><path class="key" d="m7 4 2-1 3 5-1 1Z"/><path class="detail" d="m10 10 2-2 2 2"/>
      {/if}
    {:else if kind === 'compile'}
      {#if variant === 'line'}
        <defs><mask id={`${id}-merge`} maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28">
          <rect x="-2" y="-2" width="28" height="28" fill="white" />
          <circle {...mergeBadge} fill="black" stroke="black" stroke-width="1.6" />
        </mask></defs>
      {/if}
      <g mask={variant === 'line' ? `url(#${id}-merge)` : undefined}>
        <path class="detail" d="M3 13V4h12M5.5 15V6.5h12"/><rect class="body" x="8" y="9" width="12" height="11" rx="1.5"/>
        {#if !compact}<path class="cut" d="M10.5 12h7m-7 3h4"/>{/if}
      </g>
      <circle class="merge-badge" {...mergeBadge}/><path class="cut" d="M16.5 18.5h4m-2-2v4"/>
    {:else if kind === 'run'}
      <path class="detail" d="M4 6h16M4 12h16M4 18h16"/><path class="body" d="M7 3h2v6H7Zm8 6h2v6h-2Zm-6 6h2v6H9Z"/>
    {/if}
  </svg>
</span>

<style>
  .method-icon { display:inline-flex; width:var(--icon-size); height:var(--icon-size); flex:none; align-items:center; justify-content:center; border-radius:25%; color:var(--mi); vertical-align:middle; background:linear-gradient(145deg,var(--mt),var(--ms)); box-shadow:inset 0 1px 0 var(--method-highlight),0 2px 4px var(--method-shadow); --line:1.5; --edge:.85; --fine:.75; --cut:1; }
  .small { --line:1.75; --edge:1; --fine:1; --cut:1.25; }
  svg { width:100%; height:100%; display:block; stroke-linecap:round; stroke-linejoin:round; overflow:visible; }
  .body { fill:var(--mi); stroke:var(--mi); stroke-width:var(--edge); }
  .detail { stroke:var(--mi); fill:none; stroke-width:var(--line); }
  .key { fill:var(--mi); stroke:var(--mi); stroke-width:.67; }
  .cut { stroke:var(--ms); stroke-width:var(--cut); fill:none; }
  .beam { fill:var(--mi); fill-opacity:.17; stroke:var(--mi); stroke-width:var(--edge); }
  .pit { fill:var(--ms); stroke:var(--ms); stroke-width:var(--edge); }
  .filament-base { stroke-width:var(--fine); }
  .posts { fill:none; stroke:var(--mi); stroke-width:var(--fine); }
  .ribbon,.weld { fill:var(--mi); stroke:none; }
  .load-halo { fill:var(--mi); fill-opacity:.18; stroke:none; filter:blur(.65px); }
  .load { fill:var(--mt); stroke:var(--mi); stroke-width:var(--fine); }
  :global([data-theme='dark']) .load { fill:var(--text); }
  @media (prefers-color-scheme:dark) { :global(:root:not([data-theme='light'])) .load { fill:var(--text); } }
  .merge-badge { fill:var(--mi); stroke:var(--ms); stroke-width:var(--cut); }
  /* Reuse the silhouettes without any coloured tile or filled artwork. The
     compile mask keeps the deck contours out of the unfilled merge badge. */
  .method-icon.line { color:inherit; background:none; box-shadow:none; border-radius:0; }
  .method-icon.line svg :is(.body,.detail,.key,.cut,.beam,.pit,.posts,.ribbon,.weld,.load-halo,.load,.merge-badge) { fill:none; stroke:currentColor; stroke-width:1.6; fill-opacity:1; filter:none; }
  .line .weld,.line .load-halo { display:none; }
</style>
