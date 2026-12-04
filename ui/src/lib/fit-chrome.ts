/** Measure the actual single-row content, including staff scope and long names.
 * CSS tightens spacing, then yields brand/scope before tab labels and
 * navigation overflow. Reset and settle synchronously before paint;
 * no saved state or viewport breakpoint can strand a control after a resize.
 */
export function fitChrome(node: HTMLElement) {
  let frame = 0, stopped = false, observedWidth = -1;
  const fit = () => {
    frame = 0;
    if (!node.clientWidth) return;
    const scope = node.querySelector<HTMLElement>('.shell-scope');
    // Content updates (download status, notes, account names) must never
    // dismiss a menu. Popover components reposition their own anchors.
    if(scope?.matches(':popover-open'))return;
    scope?.classList.add('scope-measuring');
    let level = 0;
    for (; level < 5; level++) {
      node.dataset.fit = String(level);
      // scrollWidth rounds to integer pixels. Check the persistent right-hand
      // controls too, so a fractional overflow never clips Settings.
      const right=node.querySelector<HTMLElement>('.bar-right');
      if (node.scrollWidth <= node.clientWidth && (!right || right.getBoundingClientRect().right <= node.getBoundingClientRect().right - .5)) break;
    }
    node.dataset.fit = String(level);
    if (level >= 3) {
      if (scope?.getAttribute('popover') !== 'auto') scope?.setAttribute('popover', 'auto');
    } else if (scope?.hasAttribute('popover')) scope.removeAttribute('popover');
    scope?.classList.remove('scope-measuring');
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
