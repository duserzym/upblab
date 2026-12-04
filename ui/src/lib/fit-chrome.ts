/** Measure the actual single-row content, including staff scope and long names.
 * CSS tightens spacing, then yields brand/scope before tab labels and
 * navigation overflow. Probe an inert, hidden copy and publish only the final
 * layout: live tabs must never disappear from accessibility during measurement.
 */
export function fitChrome(node: HTMLElement) {
  let frame = 0, stopped = false, observedWidth = -1, stage = -1;
  const expansionMargin = 16;
  const fit = () => {
    frame = 0;
    if (!node.clientWidth || !node.parentElement) return;
    const scope = node.querySelector<HTMLElement>('.shell-scope');
    // Content updates (download status, notes, account names) must never
    // dismiss a menu. Popover components reposition their own anchors.
    if(scope?.matches(':popover-open'))return;
    const bounds = node.getBoundingClientRect();
    const probe = node.cloneNode(true) as HTMLElement;
    probe.inert = true;
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;box-sizing:border-box;left:${bounds.left}px;top:0;width:${bounds.width}px;margin:0;`;
    // Do not duplicate document IDs or inherit the live scope's closed-popover
    // state. Only the copy is reset to its inline form for the wider stages.
    probe.removeAttribute('id');
    for (const child of probe.querySelectorAll('[id]')) child.removeAttribute('id');
    probe.querySelector('.shell-scope')?.removeAttribute('popover');
    let level = 0;
    node.parentElement.appendChild(probe);
    try {
      for (; level < 5; level++) {
        probe.dataset.fit = String(level);
        // First fit and expansion need breathing room. Retain the published
        // stage while it still fits at the real width; after a collapse a few
        // pixels of font/scrollbar noise cannot bring the inline scope back.
        const reserve = stage < 0 || level < stage ? expansionMargin : 0;
        probe.style.width = `${Math.max(1, bounds.width - reserve)}px`;
        // scrollWidth rounds to integer pixels. Check the persistent right-hand
        // controls too, so a fractional overflow never clips Settings.
        const right = probe.querySelector<HTMLElement>('.bar-right');
        if (probe.scrollWidth <= probe.clientWidth && (!right || right.getBoundingClientRect().right <= probe.getBoundingClientRect().right - .5)) break;
      }
    } finally {
      probe.remove();
    }
    if (node.dataset.fit !== String(level)) node.dataset.fit = String(level);
    stage = level;
    if (level >= 3) {
      if (scope?.getAttribute('popover') !== 'auto') scope?.setAttribute('popover', 'auto');
    } else if (scope?.hasAttribute('popover')) scope.removeAttribute('popover');
  };
  const schedule = () => { if (!frame && !stopped) frame = requestAnimationFrame(fit); };
  const size = new ResizeObserver(() => {
    // Integer geometry ignores subpixel font/scrollbar noise and height-only
    // notifications. One scheduled frame covers a burst of real width changes.
    const width=Math.round(node.clientWidth);
    if(width!==observedWidth){observedWidth=width;schedule();}
  });
  size.observe(node);
  // Account/scope/permission and tab changes can alter intrinsic widths even
  // without a window resize. Ignore our own data-fit/popover/style mutations.
  const content = new MutationObserver(records => {
    if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest('[popover],.updates-popover'))) schedule();
  });
  content.observe(node, {subtree:true, childList:true, characterData:true});
  const closed=(event:Event)=>{if(event.target instanceof Element&&event.target.matches('.shell-scope')&&(event as ToggleEvent).newState==='closed')schedule();};
  node.addEventListener('toggle',closed,true);
  void document.fonts.ready.then(schedule);
  fit();
  return {destroy() { stopped=true; cancelAnimationFrame(frame); size.disconnect(); content.disconnect(); node.removeEventListener('toggle',closed,true); }};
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
