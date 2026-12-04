import { afterEach, expect, it, vi } from 'vitest';
import { observeLayoutSize } from './layout-size';

afterEach(() => vi.unstubAllGlobals());
it('coalesces layout writes outside observer delivery and cancels a pending resize on removal', () => {
  let deliver!: ResizeObserverCallback;
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { deliver = callback; }
    observe() {}
    disconnect = disconnect;
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++id, callback); return id; });
  vi.stubGlobal('cancelAnimationFrame', (key: number) => frames.delete(key));
  const apply = vi.fn(), stop = observeLayoutSize({ clientWidth: 300, clientHeight: 200 } as HTMLElement, apply);
  expect(apply).toHaveBeenLastCalledWith(300, 200);
  const layout = (width: number, height: number) => deliver(
    [{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver);
  const paint = () => { const work = [...frames.values()]; frames.clear(); work.forEach(callback => callback(0)); };
  layout(700, 500); layout(800.5, 600.25);
  expect(apply).toHaveBeenCalledTimes(1);
  expect(frames.size).toBe(1);
  paint();
  expect(apply).toHaveBeenLastCalledWith(800, 600);
  layout(800, 600); paint();
  expect(apply).toHaveBeenCalledTimes(2);
  layout(0, 0); paint();
  expect(apply).toHaveBeenLastCalledWith(0, 0);
  layout(1000, 700); stop(); paint();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(apply).toHaveBeenCalledTimes(3);
});
