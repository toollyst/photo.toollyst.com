import { describe, expect, it } from 'vitest';

import {
  isPlainWarp,
  perspectiveWarpMap,
  warpPlanes,
} from '../../src/filters/perspective-warp';

const W = 200;
const H = 100;
const quad = (...points: number[]) => ({ erase: false, size: 1, points });

/** Where the result's pixel (x, y) reads the picture. */
const readAt = (map: Float32Array, x: number, y: number) => {
  const i = (y * W + x) * 2;
  return [map[i], map[i + 1]];
};

describe('Perspective Warp', () => {
  it('moves nothing until a corner moves', () => {
    const layout = [quad(0.1, 0.1, 0.5, 0.1, 0.5, 0.9, 0.1, 0.9)];
    const planes = warpPlanes(layout, [], W, H);
    expect(isPlainWarp(planes)).toBe(true);
    expect(perspectiveWarpMap(planes, W, H)).toBeNull();
    // A stroke of fewer than four corners is no plane.
    expect(warpPlanes([quad(0.1, 0.1, 0.2, 0.2)], [], W, H)).toEqual([]);
  });

  it('reads each plane’s part where its corners went, and the rest by the nearest plane', () => {
    const layout = [
      quad(0.1, 0.1, 0.5, 0.1, 0.5, 0.9, 0.1, 0.9),
      quad(0.5, 0.1, 0.9, 0.1, 0.9, 0.9, 0.5, 0.9),
    ];
    // The left wall's far edge squeezed down the middle: a turned wall.
    const warped = [
      quad(0.1, 0.1, 0.5, 0.3, 0.5, 0.7, 0.1, 0.9),
      layout[1],
    ];
    const map = perspectiveWarpMap(warpPlanes(layout, warped, W, H), W, H);
    if (!map) throw new Error('no map');
    // The right wall stays where it was.
    const [rx, ry] = readAt(map, 140, 50);
    expect(rx).toBeCloseTo(140.5, 3);
    expect(ry).toBeCloseTo(50.5, 3);
    // Near the moved corner the left wall reads its old corner.
    const [cx, cy] = readAt(map, 99, 30);
    expect(cx).toBeGreaterThan(95);
    expect(cy).toBeLessThan(18);
    // Its left edge did not move.
    const [lx, ly] = readAt(map, 20, 50);
    expect(lx).toBeCloseTo(20.5, 0);
    expect(ly).toBeCloseTo(50.5, 0);
    // Above the squeezed wall, past every plane, the left wall's perspective goes on.
    const [, above] = readAt(map, 60, 12);
    expect(above).toBeLessThan(10);
  });
});
