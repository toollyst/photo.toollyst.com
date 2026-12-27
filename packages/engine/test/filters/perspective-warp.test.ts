import { describe, expect, it } from 'vitest';

import {
  insideQuad,
  isPlainWarp,
  joinedPlanes,
  perspectiveWarpMap,
  planesField,
  quadRowCounts,
  warpPlanes,
} from '../../src/filters/perspective-warp';
import { readCells } from '../../src/warp/field';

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
    const warped = [quad(0.1, 0.1, 0.5, 0.3, 0.5, 0.7, 0.1, 0.9), layout[1]];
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

describe('Perspective Warp’s planes, row by row', () => {
  it('say which pixels a plane holds from whole-number counts, as the map does', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let wrong = 0;
    for (let n = 0; n < 200; n++) {
      const corners = Array.from({ length: 8 }, () => random() * 1.4 - 0.2);
      // Now and then an edge along a row, or through pixels' centers.
      if (n % 5 === 0) corners[3] = corners[1];
      if (n % 7 === 0) {
        corners[0] = 50.5 / W;
        corners[2] = 50.5 / W;
      }
      const [{ to }] = warpPlanes([quad(...corners)], [], W, H);
      for (let y = 0; y < H; y++) {
        const counts = quadRowCounts(to, y, W);
        for (let x = 0; x < W; x++) {
          const crossed = counts.filter((count) => x < count).length;
          if ((crossed % 2 === 1) !== insideQuad(to, x + 0.5, y + 0.5)) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
  });
});

describe('planes that meet as one surface', () => {
  const [w, h] = [6000, 4000];
  // Two walls of a building seen from below: their uprights lean in.
  const walls = [
    quad(0.22, 0.3, 0.5, 0.15, 0.5, 0.85, 0.15, 0.7),
    quad(0.5, 0.15, 0.8, 0.32, 0.88, 0.68, 0.5, 0.85),
  ];
  const upright = [
    quad(0.18, 0.3, 0.42, 0.12, 0.42, 0.88, 0.18, 0.7),
    quad(0.42, 0.12, 0.84, 0.32, 0.84, 0.68, 0.42, 0.88),
  ];
  const planes = warpPlanes(walls, upright, w, h);
  const surface = joinedPlanes(planes);
  if (!surface) throw new Error('no surface');

  it('reads the same on both sides of the edge they share', () => {
    let most = 0;
    for (let i = 0; i <= 100; i++) {
      const y = (0.12 + 0.0076 * i) * h;
      const [a, b] = [0, 1].map((wall) => surface.at(0.42 * w, y, wall));
      most = Math.max(most, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    expect(most).toBeLessThan(0.01);
  });

  it('takes each corner to its place, and stays so near its own perspective', () => {
    const corners = [
      [0.18, 0.3, 0.22, 0.3],
      [0.42, 0.12, 0.5, 0.15],
      [0.84, 0.68, 0.88, 0.68],
    ];
    for (const [tx, ty, fx, fy] of corners) {
      const [x, y] = surface.at(tx * w + 1e-6, ty * h, tx < 0.5 ? 0 : 1);
      expect(x).toBeCloseTo(fx * w, 1);
      expect(y).toBeCloseTo(fy * h, 1);
    }
  });

  it('goes on past their edges without a tear', () => {
    let most = 0;
    // Just in and just out of every outer edge.
    for (const [k, plane] of upright.entries()) {
      const p = plane.points;
      for (const edge of k ? [0, 1, 2] : [0, 2, 3]) {
        const [a, b] = [edge * 2, ((edge + 1) % 4) * 2];
        for (let i = 1; i < 40; i++) {
          const t = i / 40;
          const x = (p[a] + (p[b] - p[a]) * t) * w;
          const y = (p[a + 1] + (p[b + 1] - p[a + 1]) * t) * h;
          const [inside, out] = [k, -1].map((wall) => surface.at(x, y, wall));
          most = Math.max(
            most,
            Math.hypot(inside[0] - out[0], inside[1] - out[1]),
          );
        }
      }
    }
    expect(most).toBeLessThan(0.5);
  });

  it('is a field with every place where it says', () => {
    const field = planesField(planes, w, h);
    if (!field) throw new Error('no field');
    for (const [x, y] of [
      [0.3, 0.5],
      [0.6, 0.4],
      [0.05, 0.05],
      [0.95, 0.9],
      [0.5, 0.02],
    ]) {
      const [sx, sy] = surface.at(x * w, y * h);
      const dx = readCells(
        field.dx,
        field.width,
        field.height,
        x * field.width,
        y * field.height,
      );
      const dy = readCells(
        field.dy,
        field.width,
        field.height,
        x * field.width,
        y * field.height,
      );
      const off = Math.hypot(
        x * w + (dx * w) / field.width - sx,
        y * h + (dy * h) / field.height - sy,
      );
      expect(off).toBeLessThan(0.5);
    }
    expect(planesField(warpPlanes(walls, walls, w, h), w, h)).toBeNull();
  });
});
