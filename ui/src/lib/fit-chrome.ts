/** Measure the actual single-row content, including staff scope and long names.
 * CSS defines successive priorities: version, text widths, icon tabs, scope
 * overflow, navigation overflow. Reset and settle synchronously before paint;
 * no saved state or viewport breakpoint can strand a control after a resize.
 */
export function fitChrome(node: HTMLElement) {
  let frame = 0, stopped = false;
  const fit = () => {
    frame = 0;
    if (!node.clientWidth) return;
    const scope = node.querySelector<HTMLElement>('.shell-scope');
    // A resize closes top-layer menus before their anchors move.
    node.querySelectorAll<HTMLElement>(':popover-open').forEach(p => p.hidePopover());
    scope?.removeAttribute('popover');
    let level = 0;
    for (; level < 5; level++) {
      node.dataset.fit = String(level);
      if (node.scrollWidth <= node.clientWidth) break;
    }
    node.dataset.fit = String(level);
    if (level >= 4) scope?.setAttribute('popover', 'auto');
  };
  const schedule = () => { if (!frame && !stopped) frame = requestAnimationFrame(fit); };
  const size = new ResizeObserver(schedule);
  size.observe(node);
  // Account/scope/permission and tab changes can alter intrinsic widths even
  // without a window resize. Ignore our own data-fit/popover/style mutations.
  const content = new MutationObserver(records => {
    if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest('[popover]'))) schedule();
  });
  content.observe(node, {subtree:true, childList:true, characterData:true});
  void document.fonts.ready.then(schedule);
  fit();
  return {destroy() { stopped=true; cancelAnimationFrame(frame); size.disconnect(); content.disconnect(); }};
}

/** Content headers may use another line when their actual controls need it.
 * Only width changes retrigger measurement: wrapping changes height, and must
 * not create a ResizeObserver loop. The shell bar itself never uses this.
 */
export function fitHeader(node: HTMLElement) {
  let frame = 0, width = -1, stopped = false;
  const fit = () => {
    frame = 0;
    if (!node.clientWidth) return;
    node.dataset.wrapped = 'false';
    node.dataset.wrapped = String(node.scrollWidth > node.clientWidth);
  };
  const schedule = () => { if (!frame && !stopped) frame = requestAnimationFrame(fit); };
  const size = new ResizeObserver(entries => {
    const next = entries[0].contentRect.width;
    if (next !== width) { width=next; schedule(); }
  });
  size.observe(node);
  const content = new MutationObserver(schedule);
  content.observe(node, {subtree:true,childList:true,characterData:true});
  void document.fonts.ready.then(schedule);
  fit();
  return {destroy() { stopped=true; cancelAnimationFrame(frame); size.disconnect(); content.disconnect(); }};
}
