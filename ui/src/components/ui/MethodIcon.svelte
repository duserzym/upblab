<script lang="ts">
  // Set C Scientific Diagram for methods; V2 geometry for log, compile and run.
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
      <path class="diagram" d="M2.5 15h6.25c.45 2.4 1.55 3.6 3.25 3.6s2.8-1.2 3.25-3.6h6.25v5.5h-19Z" fill="var(--mi)" fill-opacity="0.15" stroke="none"/>
      <path class="diagram" d="M2.5 15h6.25c.45 2.4 1.55 3.6 3.25 3.6s2.8-1.2 3.25-3.6h6.25" stroke="var(--mi)" stroke-width="1.5"/>
      <path class="diagram" d="M2.5 20.5h19" stroke="var(--mi)" stroke-width="1.3" stroke-opacity="0.55"/>
      <path class="diagram" d="M3.75 3h4.5L11.75 15.2Z" fill="var(--mi)" fill-opacity="0.26" stroke="none"/>
      <path class="diagram" d="M3.5 3h5M6 3l5.75 12.2" stroke="var(--mi)" stroke-width="1.5"/>
      <path class="diagram" d="M13.5 12.5c1.5-2.8 3.2-5 6.25-7.5M16.5 4.75h3.5v3.5" stroke="var(--mi)" stroke-width="1.5"/>
      <circle class="diagram" cx="15" cy="8.5" r="1.05" fill="var(--mi)" stroke="none"/>
      <circle class="diagram" cx="18.25" cy="11.25" r="1.05" fill="var(--mi)" stroke="none"/>
    {:else if kind === 'tims'}
      <path class="diagram" d="M10.25 14.5 11 3.5h2l.75 11Z" fill="var(--mi)" fill-opacity="0.24" stroke="none"/>
      <path class="diagram" d="M12 13V3M9.5 5.5 12 3l2.5 2.5" stroke="var(--mi)" stroke-width="1.5"/>
      <path class="diagram" d="M3 8.25h5.5M15.5 8.25H21" stroke="var(--mi)" stroke-width="1.6"/>
      <path class="diagram" d="M5 13.5v7.25M19 13.5v7.25M3.5 20.75h17" stroke="var(--mi)" stroke-width="1.5"/>
      <path class="diagram" d="M5 14.75Q12 19.25 19 14.75" stroke="var(--mi)" stroke-width="1.5"/>
      <circle class="diagram" cx="12" cy="15.25" r="2.1" fill="var(--mi)" stroke="none"/>
    {:else if kind === 'images'}
      <path class="diagram" d="M12 2.75 17.25 7v7.5L12 18.75 6.75 14.5V7Z" fill="var(--mi)" fill-opacity="0.14" stroke="var(--mi)" stroke-width="1.5"/>
      <path class="diagram" d="M12 6.25 14.6 8.4v4.7L12 15.25 9.4 13.1V8.4Z" stroke="var(--mi)" stroke-width="1.25"/>
      <circle class="diagram" cx="12" cy="10.75" r="1.25" fill="var(--mi)" stroke="none"/>
      <path class="diagram" d="M3 6.25V3h3.25M17.75 3H21v3.25M3 17.75V21h3.25M15 21h6M15 19.25V21M21 19.25V21" stroke="var(--mi)" stroke-width="1.4"/>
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
  .merge-badge { fill:var(--mi); stroke:var(--ms); stroke-width:var(--cut); }
  /* Reuse the silhouettes without any coloured tile or filled artwork. The
     compile mask keeps the deck contours out of the unfilled merge badge. */
  .method-icon.line { color:inherit; background:none; box-shadow:none; border-radius:0; }
  .method-icon.line svg :is(.body,.detail,.key,.cut,.diagram,.merge-badge) { fill:none; stroke:currentColor; stroke-width:1.6; fill-opacity:1; filter:none; }
</style>
