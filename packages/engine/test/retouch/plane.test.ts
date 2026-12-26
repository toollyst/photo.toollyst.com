import { describe, expect, it } from 'vitest';

import type { Stroke } from '../../src/core/types';
import { areaIn, middleOf } from '../../src/retouch/patch-area';
import {
  FLAT_PLANE,
  isFlatPlane,
  movedAlpha,
  type PlaneEdges,
  planeFromCorners,
  planeMover,
  planeSources,
  readAt,
  sourcesBox,
} from '../../src/retouch/plane';

const W = 200;
const H = 100;

/** A stroke at (x, y) copying from (fx, fy), in 0–1. */
const stroke = (x: number, y: number, fx: number, fy: number): Stroke => ({
  erase: false,
  size: 10,
  points: [x, y],
  from: { x: fx, y: fy },
});

/** A floor going away: wide at the bottom, narrow at the top. */
const FLOOR: PlaneEdges = {
  top: { x1: 0.4, y1: 0, x2: 0.6, y2: 0 },
  bottom: { x1: 0, y1: 1, x2: 1, y2: 1 },
};

const at = (sources: Float64Array, i: number) => [
  sources[i * 2],
  sources[i * 2 + 1],
];

describe('Vanishing Point planes', () => {
  it('knows the picture itself from a plane drawn on it', () => {
    expect(isFlatPlane(FLAT_PLANE)).toBe(true);
    expect(isFlatPlane(FLOOR)).toBe(false);
  });

  it('knows the picture itself once the photo was cropped or turned', () => {
    // What is left of it on a picture cropped to 0.65–0.95 by 0.25–0.75.
    const cropped: PlaneEdges = {
      top: { x1: -2.166667, y1: -0.5, x2: 1.166667, y2: -0.5 },
      bottom: { x1: -2.166667, y1: 1.5, x2: 1.166667, y2: 1.5 },
    };
    expect(isFlatPlane(cropped)).toBe(true);
    // A quarter turn, and a tilt.
    expect(
      isFlatPlane({
        top: { x1: 1, y1: 0, x2: 1, y2: 1 },
        bottom: { x1: 0, y1: 0, x2: 0, y2: 1 },
      }),
    ).toBe(true);
    expect(
      isFlatPlane({
        top: { x1: 0.1, y1: -0.05, x2: 1.05, y2: 0.1 },
        bottom: { x1: -0.05, y1: 0.9, x2: 0.9, y2: 1.05 },
      }),
    ).toBe(true);
  });

  it('copies along the picture itself as a plain shift', () => {
    const box = { x: 100, y: 50, width: 3, height: 1 };
    const sources = planeSources(
      stroke(0.5, 0.5, 0.25, 0.3),
      FLAT_PLANE,
      box,
      W,
      H,
    );
    expect(sources).not.toBeNull();
    const [x, y] = at(sources as Float64Array, 1);
    expect(x).toBeCloseTo(101.5 - 50);
    expect(y).toBeCloseTo(50.5 - 20);
  });

  it('brings a copy from far away in smaller there, so it lands bigger', () => {
    // Brushing near the bottom from a source higher up the floor: pixels
    // 10 apart where it lands read from pixels closer together.
    const box = { x: 90, y: 85, width: 11, height: 1 };
    const sources = planeSources(
      stroke(0.475, 0.855, 0.475, 0.3),
      FLOOR,
      box,
      W,
      H,
    ) as Float64Array;
    const [x0, y0] = at(sources, 0);
    const [x1, y1] = at(sources, 10);
    expect(Math.abs(y1 - y0)).toBeLessThan(1e-6);
    expect(x1 - x0).toBeGreaterThan(2);
    expect(x1 - x0).toBeLessThan(8);
    // The source point itself is read where the stroke starts.
    const first = planeSources(
      stroke(0.475, 0.855, 0.475, 0.3),
      FLOOR,
      { x: 95, y: 85, width: 1, height: 1 },
      W,
      H,
    ) as Float64Array;
    expect(first[0]).toBeCloseTo(0.475 * W, 0);
    expect(first[1]).toBeCloseTo(0.3 * H, 0);
  });

  it('keeps a copy along the floor’s lines: across stays across', () => {
    // Moving straight up the floor's middle keeps to the middle.
    const sources = planeSources(
      stroke(0.5, 0.9, 0.5, 0.4),
      FLOOR,
      { x: 99, y: 89, width: 2, height: 2 },
      W,
      H,
    ) as Float64Array;
    const [x, y] = at(sources, 0);
    expect(x).toBeLessThan(100);
    expect(y).toBeLessThan(45);
  });

  it('has nothing to copy without a source or with a flat plane', () => {
    const box = { x: 0, y: 0, width: 1, height: 1 };
    expect(
      planeSources({ erase: false, size: 5, points: [0, 0] }, FLOOR, box, W, H),
    ).toBeNull();
    const line = { x1: 0, y1: 0.5, x2: 1, y2: 0.5 };
    expect(
      planeSources(
        stroke(0.5, 0.5, 0.2, 0.5),
        { top: line, bottom: line },
        box,
        W,
        H,
      ),
    ).toBeNull();
  });

  it('reads between pixels by their share, and clear past the edges', () => {
    // Two pixels, red and blue, opaque.
    const picture = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
    };
    const from = { x: 10, y: 10, width: 2, height: 1 };
    const sources = new Float64Array([10.5, 10.5, 11, 10.5, 30, 30]);
    const out = readAt(picture, from, sources, { width: 3, height: 1 });
    expect([...out.data.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...out.data.slice(4, 8)]).toEqual([128, 0, 128, 255]);
    expect(out.data[11]).toBe(0);
    expect(sourcesBox(sources, W, H)).toEqual({
      x: 9,
      y: 9,
      width: 22,
      height: 22,
    });
  });
});

describe('planes from corners', () => {
  it('takes four corners clockwise from the top left', () => {
    expect(planeFromCorners([0.4, 0, 0.6, 0, 1, 1, 0, 1])).toEqual(FLOOR);
  });

  it('refuses corners that cross or fold', () => {
    expect(planeFromCorners([0, 0, 1, 1, 1, 0, 0, 1])).toBeNull();
    expect(planeFromCorners([0, 0, 1, 0])).toBeNull();
  });
});

describe('an area moved along a plane', () => {
  /** A square of alpha 255, `side` px, its top left at (x, y), on W × H. */
  const square = (x: number, y: number, side: number) => {
    const alpha = new Uint8Array(W * H);
    for (let j = y; j < y + side; j++)
      alpha.fill(255, j * W + x, j * W + x + side);
    return alpha;
  };
  const count = (alpha: Uint8Array) =>
    alpha.reduce((sum, a) => sum + (a > 127 ? 1 : 0), 0);

  const middle = (alpha: Uint8Array) => {
    const area = areaIn(alpha, W, H);
    return area && middleOf(area);
  };

  it('finds its middle', () => {
    expect(middle(square(10, 20, 10))).toEqual([15, 25]);
    expect(middle(new Uint8Array(W * H))).toBeNull();
  });

  it('moves as it is on the picture itself, and grows coming nearer on a floor', () => {
    const area = square(95, 25, 10);
    const flat = planeMover(FLAT_PLANE, [100, 30], [100, 80], W, H);
    const shifted = movedAlpha(area, W, H, flat as NonNullable<typeof flat>);
    expect(middle(shifted)?.[1]).toBeCloseTo(80, 0);
    expect(count(shifted)).toBe(100);
    const floor = planeMover(FLOOR, [100, 30], [100, 80], W, H);
    const nearer = movedAlpha(area, W, H, floor as NonNullable<typeof floor>);
    // About twice as wide where the floor is, and deeper too.
    expect(count(nearer)).toBeGreaterThan(300);
  });
});
