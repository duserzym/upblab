/** Layout owners write their descendants' geometry outside ResizeObserver's
 * delivery. Otherwise a parent resize can invalidate a shallower observed box
 * during the same delivery (notably flex/scrollbar changes in WebKit).
 * Plot canvases still resize synchronously once their fixed host has settled.
 */
export function observeLayoutSize(node: HTMLElement, apply: (width: number, height: number) => void) {
  let frame = 0, pending = [node.clientWidth, node.clientHeight], previous: number[] = [];
  const flush = () => {
    frame = 0;
    if (pending[0] === previous[0] && pending[1] === previous[1]) return;
    previous = pending;
    apply(pending[0], pending[1]);
  };
  flush();
  const observer = new ResizeObserver(([entry]) => {
    pending = [Math.max(0, Math.floor(entry.contentRect.width)), Math.max(0, Math.floor(entry.contentRect.height))];
    if (!frame) frame = requestAnimationFrame(flush);
  });
  observer.observe(node);
  return () => { observer.disconnect(); cancelAnimationFrame(frame); };
}
