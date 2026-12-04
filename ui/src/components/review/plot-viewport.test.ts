import { describe, expect, it } from 'vitest';
import { aspectBounds, clusterBounds, contains, panBounds, zoomBounds } from './plot-viewport';
import type { Point } from '../../lib/concordia';

describe('Concordia navigation', () => {
  const bounds = { x: [0, 10], y: [0, 20] } as const;
  const initial = { x: [...bounds.x] as [number, number], y: [...bounds.y] as [number, number] };

  it('keeps the value under the pointer fixed while zooming', () => {
    expect(zoomBounds(initial, 0.5, [0.2, 0.75])).toEqual({ x: [1, 6], y: [7.5, 17.5] });
  });

  it('zooms one axis while keeping the other range fixed', () => {
    expect(zoomBounds(initial, 0.5, [0.2, 0.75], 'x')).toEqual({ x: [1, 6], y: [0, 20] });
    expect(zoomBounds(initial, 0.5, [0.2, 0.75], 'y')).toEqual({ x: [0, 10], y: [7.5, 17.5] });
  });

  it('pans with the drag, accounting for the upward data y axis', () => {
    expect(panBounds(initial, 0.2, 0.25)).toEqual({ x: [-2, 8], y: [5, 25] });
  });

  it('pans a fitted high-precision TIMS view without clamping or losing the shift in JSON', () => {
    const fitted = { x: [0.7189992,0.7190108], y: [0.08909976,0.08910324] } satisfies import('./plot-viewport').Bounds;
    const panned = panBounds(fitted,0.05,0.05);
    expect(panned.x[0]).toBeCloseTo(0.71899862,12);
    expect(panned.y[0]).toBeCloseTo(0.089099934,12);
    for (const axis of ['x','y'] as const)
      expect(panned[axis][1]-panned[axis][0]).toBeCloseTo(fitted[axis][1]-fitted[axis][0],12);
    expect(JSON.stringify(panned)).not.toBe(JSON.stringify(fitted));
  });

  it('fits the cluster despite an extreme stored ratio', () => {
    const cluster = Array.from({ length: 10 }, (_, i): Point => [1 + i * 0.1, 0.2 + i * 0.02]);
    const view = clusterBounds([...cluster, [-11000, -80]])!;
    expect(contains(view, cluster[5])).toBe(true);
    expect(contains(view, [-11000, -80])).toBe(false);
    expect(clusterBounds(cluster.slice(0, 2))).toBeNull();
  });
});

it('aspect locking expands wide and tall views without cropping stored marks', () => {
  const bounds = {x:[1,5] as [number,number], y:[10,12] as [number,number]};
  for (const [width,height] of [[1200,300],[300,1200],[600,600]]) {
    const result = aspectBounds(bounds,width,height,2);
    expect((result.x[1]-result.x[0])/(result.y[1]-result.y[0])*height/width).toBeCloseTo(2,10);
    expect(result.x[0]).toBeLessThanOrEqual(1);expect(result.x[1]).toBeGreaterThanOrEqual(5);
    expect(result.y[0]).toBeLessThanOrEqual(10);expect(result.y[1]).toBeGreaterThanOrEqual(12);
    expect(result.x[0]+result.x[1]).toBe(6);expect(result.y[0]+result.y[1]).toBe(22);
  }
  expect(aspectBounds(bounds,0,100,2)).toBe(bounds);
});
