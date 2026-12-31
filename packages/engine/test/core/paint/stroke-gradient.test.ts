import { describe, expect, it } from 'vitest';

import { strokeBands } from '../../../src/core/paint/stroke-gradient';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';

const area = (points: readonly PathXY[]) =>
  Math.abs(
    points.reduce((sum, a, i) => {
      const b = points[(i + 1) % points.length];
      return sum + a.x * b.y - b.x * a.y;
    }, 0) / 2,
  );

const bandArea = (path: PathData) =>
  path.reduce((sum, subpath) => sum + area(subpath.points), 0);

const middle = (path: PathData) => {
  const points = path.flatMap((subpath) => subpath.points);
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  };
};

const LINE: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
  },
];

const SQUARE: PathData = [
  {
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ],
  },
];

describe('a gradient along a stroke', () => {
  it('runs its bands from the line’s start to its end', () => {
    const bands = strokeBands(LINE, 10, 'along');
    expect(bands.length).toBeGreaterThan(40);
    const xs = bands.map((band) => middle(band.path).x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(bands[0].at).toBeLessThan(0.01);
    expect(xs[0]).toBeLessThan(2);
    expect(bands.at(-1)?.at).toBeGreaterThan(0.98);
    expect(xs.at(-1)).toBeGreaterThan(98);
  });

  it('caps its ends in the end colors, and narrows with the width profile', () => {
    const capped = strokeBands(LINE, 10, 'along', () => 1, 'round');
    expect(
      Math.min(
        ...capped[0].path.flatMap((subpath) => subpath.points.map((p) => p.x)),
      ),
    ).toBeCloseTo(-5, 1);
    // Thin at both ends: the middle band is the widest.
    const lens = strokeBands(LINE, 10, 'along', (t) => Math.sin(Math.PI * t));
    const widths = lens.map((band) => bandArea(band.path));
    const widest = widths.indexOf(Math.max(...widths));
    expect(Math.abs(lens[widest].at - 0.5)).toBeLessThan(0.05);
  });
});

describe('a gradient across a stroke', () => {
  it('runs from its left edge, as the line runs, to its right', () => {
    const bands = strokeBands(LINE, 12, 'across');
    const ys = bands.map((band) => middle(band.path).y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(ys[0]).toBeLessThan(-5);
    expect(ys.at(-1)).toBeGreaterThan(5);
    // Every band the same strip of it, the whole stroke between them.
    const total = bands.reduce((sum, band) => sum + bandArea(band.path), 0);
    expect(total).toBeCloseTo(1200, 3);
  });

  it('goes round a closed outline’s corners', () => {
    const bands = strokeBands(SQUARE, 10, 'across');
    const total = bands.reduce((sum, band) => sum + bandArea(band.path), 0);
    // Four sides 100 × 10 and a quarter disc of radius 5 at each corner.
    expect(total).toBeCloseTo(4000 + Math.PI * 25, -1);
  });

  it('cuts round ends into the bands too', () => {
    const bands = strokeBands(LINE, 10, 'across', () => 1, 'round');
    const total = bands.reduce((sum, band) => sum + bandArea(band.path), 0);
    expect(total).toBeCloseTo(1000 + Math.PI * 25, -1);
  });
});
