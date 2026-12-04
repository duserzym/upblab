/** The canvas host has no padding/border. Read its live box, not a saved
 * observer entry: another observer may already have resized its parent. */
export function readPlotSize(host: Element) {
  const { width, height } = host.getBoundingClientRect();
  return { width: Math.max(1, Math.floor(width)), height: Math.max(1, Math.floor(height)) };
}

/** Deliver synchronously, with no queued size that could overwrite a newer
 * layout. Late callbacks from a disconnected observer cannot write at all. */
export function observePlotSize(host: Element, resize: (width: number, height: number) => void) {
  let active = true;
  let previous: ReturnType<typeof readPlotSize> | undefined;
  const measure = () => {
    if (!active) return;
    const next = readPlotSize(host);
    if (previous?.width === next.width && previous.height === next.height) return;
    previous = next;
    resize(next.width, next.height);
  };
  const observer = new ResizeObserver(measure);
  measure();
  observer.observe(host);
  return () => { active = false; observer.disconnect(); };
}

/** Reserve the chart's usable height in the dock geometry, including the live
 * header, toolbars and legend exactly once. The chart itself remains shrinkable
 * so a transient resize can never force it beyond its tile. */
export function observePlotMinimum(tile: Element, chart: Element, chartMinimum: number, change: (height: number) => void) {
  let active = true, previous = 0, frame = 0;
  const measure = () => {
    if (!active) return;
    const panel = tile.getBoundingClientRect(), plot = chart.getBoundingClientRect();
    if (!panel.width || !plot.width) return; // Hidden views and collapsed rails.
    const next = Math.ceil(panel.height - plot.height + chartMinimum);
    if (next === previous) return;
    previous = next;
    change(next);
  };
  // Changing a tile's geometry inside its observer delivery would cause an
  // undelivered-notification loop. Read live geometry in the next frame instead
  // of queuing a size that may already be stale then.
  const observer = new ResizeObserver(() => {
    if (active && !frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
  });
  measure();
  observer.observe(tile);
  observer.observe(chart);
  return () => { active = false; cancelAnimationFrame(frame); observer.disconnect(); };
}
