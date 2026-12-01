import { afterEach, expect, it, vi } from 'vitest';
import { observePlotSize } from './plot-size';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it('updates the hit-surface size on the delivered layout, without a debounce after maximize', () => {
  vi.useFakeTimers();
  let deliver!: ResizeObserverCallback;
  const observe = vi.fn(), disconnect = vi.fn(), resize = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { deliver = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  const host = {} as Element, stop = observePlotSize(host, resize);
  expect(observe).toHaveBeenCalledWith(host);
  const layout = (width: number, height: number) => deliver(
    [{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver);
  layout(400,300);
  expect(resize).toHaveBeenLastCalledWith(400,300);
  layout(1418.5,640.25);
  expect(resize).toHaveBeenLastCalledWith(1418,640);
  expect(vi.getTimerCount()).toBe(0);
  layout(0,0);
  expect(resize).toHaveBeenLastCalledWith(1,1);
  stop();
  expect(disconnect).toHaveBeenCalledOnce();
});
