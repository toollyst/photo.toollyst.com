import { describe, expect, it } from 'vitest';

import type { Stroke } from '../../src/core/types';
import {
  isPlainWideAngle,
  remapPixels,
  type WideAngleSettings,
  wideAngleMap,
} from '../../src/filters/wide-angle';

const W = 200;
const H = 100;

const PLAIN: WideAngleSettings = {
  correction: 'perspective',
  focal: 15,
  scale: 100,
  lines: [],
  horizontals: [],
  verticals: [],
};

const traced = (...points: number[]): Stroke => ({
  erase: false,
  size: 1,
  points,
});

/** Where the result's pixel (x, y) reads the picture. */
const readAt = (map: Float32Array, x: number, y: number) => {
  const i = (Math.floor(y) * W + Math.floor(x)) * 2;
  return [map[i], map[i + 1]];
};

describe('Adaptive Wide Angle', () => {
  it('changes nothing with no lens to undo and no lines', () => {
    expect(isPlainWideAngle(PLAIN)).toBe(true);
    const map = wideAngleMap(PLAIN, W, H);
    expect(readAt(map, 30, 70)).toEqual([30.5, 70.5]);
  });

  it('undoes a fisheye: the middle and the short sides’ middles stay, a straight row comes from a curve', () => {
    const map = wideAngleMap({ ...PLAIN, correction: 'fisheye' }, W, H);
    const [mx, my] = readAt(map, 100, 50);
    expect(mx).toBeCloseTo(100.5, 0);
    expect(my).toBeCloseTo(50.5, 0);
    const [, top] = readAt(map, 100, 0);
    expect(top).toBeCloseTo(0.5, 0);
    // Three pixels of one straight row read from points off one line:
    // the lens bent it, bowing away from the middle.
    const row = [20, 100, 180].map((x) => readAt(map, x, 15));
    const between = (row[0][1] + row[2][1]) / 2;
    expect(Math.abs(row[1][1] - between)).toBeGreaterThan(1);
    // Toward the edge it reads nearer the middle than it shows.
    expect(row[0][0]).toBeGreaterThan(20.5);
  });

  it('makes a traced line level where it was', () => {
    // A slanted horizon from (40, 40) to (160, 60).
    const map = wideAngleMap(
      { ...PLAIN, horizontals: [traced(0.2, 0.4, 0.8, 0.6)] },
      W,
      H,
    );
    // Its middle row, 50, now shows it all along: at x 60 the line was at 43.3.
    for (const [x, y] of [
      [60, 43.3],
      [100, 50],
      [140, 56.7],
    ]) {
      const [sx, sy] = readAt(map, x, 50);
      expect(Math.abs(sx - (x + 0.5))).toBeLessThan(2);
      expect(Math.abs(sy - y)).toBeLessThan(2);
    }
  });

  it('makes a traced line upright, and a bent one straight', () => {
    const upright = wideAngleMap(
      { ...PLAIN, verticals: [traced(0.45, 0.1, 0.55, 0.9)] },
      W,
      H,
    );
    // The middle column now shows the slanted line from top to bottom.
    const [top] = readAt(upright, 100, 20);
    const [bottom] = readAt(upright, 100, 80);
    expect(top).toBeLessThan(97);
    expect(bottom).toBeGreaterThan(104);

    const straight = wideAngleMap(
      { ...PLAIN, lines: [traced(0.2, 0.5, 0.5, 0.3, 0.8, 0.5)] },
      W,
      H,
    );
    // The bend's top comes down toward the line through all of it.
    const [, peak] = readAt(straight, 100, 42);
    expect(peak).toBeLessThan(40);
  });

  it('reads between pixels, and is clear past the picture', () => {
    const source = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
    };
    const out = new Uint8ClampedArray(12);
    remapPixels(
      source,
      new Float32Array([0.5, 0.5, 1, 0.5, Number.NaN, Number.NaN]),
      out,
    );
    expect([...out]).toEqual([255, 0, 0, 255, 128, 0, 128, 255, 0, 0, 0, 0]);
  });
});
