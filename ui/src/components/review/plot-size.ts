/** ResizeObserver already batches layout measurements before paint. Keep the
 * canvas and its hit surface in step with the panel, including on maximize. */
export function observePlotSize(host: Element, resize: (width: number, height: number) => void) {
  const observer = new ResizeObserver(([entry]) => {
    resize(Math.max(1, Math.floor(entry.contentRect.width)), Math.max(1, Math.floor(entry.contentRect.height)));
  });
  observer.observe(host);
  return () => observer.disconnect();
}
