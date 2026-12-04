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
