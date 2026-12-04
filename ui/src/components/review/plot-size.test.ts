import { afterEach, expect, it, vi } from 'vitest';
import { observePlotMinimum, observePlotSize, readPlotSize } from './plot-size';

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
  let rect = { width: 400, height: 300 };
  const host = { getBoundingClientRect: () => rect } as Element, stop = observePlotSize(host, resize);
  expect(observe).toHaveBeenCalledWith(host);
  // The mounted size is available before the first observer delivery.
  expect(resize).toHaveBeenLastCalledWith(400,300);
  const layout = (width: number, height: number) => {
    rect = { width, height };
    deliver([{ contentRect: rect } as ResizeObserverEntry], {} as ResizeObserver);
  };
  layout(1418.5,640.25);
  expect(resize).toHaveBeenLastCalledWith(1418,640);
  expect(vi.getTimerCount()).toBe(0);
  layout(0,0);
  expect(resize).toHaveBeenLastCalledWith(1,1);
  stop();
  expect(disconnect).toHaveBeenCalledOnce();
});

it('keeps the latest live size when observer entries arrive out of order', () => {
  let deliver!: ResizeObserverCallback;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { deliver = callback; }
    observe() {}
    disconnect() {}
  });
  let rect = { width: 1490, height: 830 };
  const host = { getBoundingClientRect: () => rect } as Element;
  const resize = vi.fn();
  const stop = observePlotSize(host, resize);
  const entry = (width: number, height: number) =>
    [{ contentRect: { width, height } } as ResizeObserverEntry];
  const wide = entry(1490, 830), tall = entry(778, 1042);

  // A parent observer has already laid out the tall panel before our delivery.
  rect = { width: 778, height: 1042 };
  deliver(wide, {} as ResizeObserver);
  expect(resize).toHaveBeenLastCalledWith(778, 1042);
  deliver(tall, {} as ResizeObserver);
  expect(resize).toHaveBeenCalledTimes(2);

  // Shrink back. A late tall entry must never restore its extra 212 px.
  rect = { width: 1490, height: 830 };
  deliver(wide, {} as ResizeObserver);
  deliver(tall, {} as ResizeObserver);
  expect(resize.mock.calls).toEqual([[1490, 830], [778, 1042], [1490, 830]]);

  // A render-time read also sees layout newer than the most recent delivery.
  rect = { width: 900.75, height: 500.5 };
  expect(readPlotSize(host)).toEqual({ width: 900, height: 500 });
  stop();
});

it('ignores a retired observer callback after a replacement has measured the host', () => {
  const callbacks: ResizeObserverCallback[] = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
    observe() {}
    disconnect() {}
  });
  let rect = { width: 778, height: 1042 };
  const host = { getBoundingClientRect: () => rect } as Element, resize = vi.fn();
  const stop = observePlotSize(host, resize);
  stop();
  rect = { width: 1490, height: 830 };
  const stopReplacement = observePlotSize(host, resize);
  rect = { width: 600, height: 400 };
  callbacks[0]([], {} as ResizeObserver);
  expect(resize.mock.calls).toEqual([[778, 1042], [1490, 830]]);
  callbacks[1]([], {} as ResizeObserver);
  expect(resize).toHaveBeenLastCalledWith(600, 400);
  stopReplacement();
});

it('reserves 300 px plus live controls once and settles after the dock grows', () => {
  let deliver!: ResizeObserverCallback;
  let frame!: FrameRequestCallback;
  const request = vi.fn((callback: FrameRequestCallback) => { frame = callback; return 1; });
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame',request);
  vi.stubGlobal('cancelAnimationFrame',cancel);
  const observe = vi.fn(), disconnect = vi.fn(), change = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { deliver = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  let tileHeight = 390, chartHeight = 268, width = 600;
  const tile = {getBoundingClientRect: () => ({width, height:tileHeight})} as Element;
  const chart = {getBoundingClientRect: () => ({width, height:chartHeight})} as Element;
  const stop = observePlotMinimum(tile,chart,300,change);
  expect(change.mock.calls).toEqual([[422]]);
  expect(observe.mock.calls).toEqual([[tile],[chart]]);
  const layout = (panel: number, plot: number) => {
    tileHeight = panel; chartHeight = plot;
    deliver([], {} as ResizeObserver);
    frame(0);
  };
  layout(422,300);
  layout(800,678); // Maximising does not increase the reserved minimum.
  expect(change.mock.calls).toEqual([[422]]);
  layout(422,242); // A bounded Grain legend takes another 54 + 4 px gap.
  expect(change).toHaveBeenLastCalledWith(480);
  layout(480,300);
  expect(change).toHaveBeenCalledTimes(2);
  layout(480,358); // Hiding the legend gives the space back.
  expect(change).toHaveBeenLastCalledWith(422);
  width = 0;
  layout(0,0); // Hidden views must not replace their useful minimum.
  expect(change).toHaveBeenCalledTimes(3);
  width = 700;
  layout(422.5,300); // Round up so fractional controls cannot steal a pixel.
  expect(change).toHaveBeenLastCalledWith(423);
  deliver([], {} as ResizeObserver);
  const requests = request.mock.calls.length;
  deliver([], {} as ResizeObserver);
  expect(request).toHaveBeenCalledTimes(requests); // Coalesce the burst.
  expect(change).toHaveBeenCalledTimes(4); // Never change geometry in delivery.
  tileHeight = 600; chartHeight = 400;
  frame(0); // Read the newer live size, not the earlier observer's geometry.
  expect(change).toHaveBeenLastCalledWith(500);
  deliver([], {} as ResizeObserver);
  stop();
  layout(800,300);
  expect(change).toHaveBeenCalledTimes(5);
  expect(cancel).toHaveBeenCalledWith(1);
  expect(disconnect).toHaveBeenCalledOnce();
});
