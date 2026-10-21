import { describe, expect, it } from 'vitest';

import {
  apertureBlur,
  type Iris,
  irisEdge,
  irisRows,
  SIX_BLADES,
} from '../../src/filters/aperture';
import type { Planes } from '../../src/filters/planes';

/** Black, one bright point at (`x`, `y`). */
function point(size: number, x: number, y: number, bright = 1000): Planes {
  const data = new Float32Array(size * size * 4);
  for (let p = 0; p < size * size; p++) data[p * 4 + 3] = 255;
  data.set([bright, bright, bright], (y * size + x) * 4);
  return { width: size, height: size, data };
}

const red = (planes: Planes, x: number, y: number) =>
  planes.data[(y * planes.width + x) * 4];

const total = (planes: Planes) => {
  let sum = 0;
  for (let i = 0; i < planes.data.length; i += 4) sum += planes.data[i];
  return sum;
};

const iris = (more: Partial<Iris>): Iris => ({ ...SIX_BLADES, ...more });

describe('aperture blur', () => {
  it('has corners at its blades and flat sides between, curving out to a circle', () => {
    const triangle = iris({ blades: 3 });
    expect(irisEdge(triangle, 0)).toBeCloseTo(1);
    // Halfway between two corners: the side's middle, cos 60° in.
    expect(irisEdge(triangle, Math.PI / 3)).toBeCloseTo(0.5);
    expect(irisEdge(iris({ blades: 3, curvature: 100 }), Math.PI / 3)).toBe(1);
    expect(irisEdge(iris({ blades: 0 }), 1.234)).toBe(1);
    // Turned: the corner moves with it.
    expect(
      irisEdge(iris({ blades: 3, rotation: 60 }), Math.PI / 3),
    ).toBeCloseTo(1);
  });

  it('spreads a point into the iris’s shape, its light kept', () => {
    const size = 61;
    const c = 30;
    const square = apertureBlur(point(size, c, c), 8, iris({ blades: 4 }));
    // A square standing on a corner (a corner at 0°): far along the axes,
    // short along the diagonals.
    expect(red(square, c + 7, c)).toBeGreaterThan(0);
    expect(red(square, c + 5, c - 5)).toBe(0);
    // A triangle with a corner to the right and a flat side to the left.
    const triangle = apertureBlur(point(size, c, c), 8, iris({ blades: 3 }));
    expect(red(triangle, c + 7, c)).toBeGreaterThan(0);
    expect(red(triangle, c - 6, c)).toBe(0);
    const round = apertureBlur(point(size, c, c), 8, iris({ blades: 0 }));
    expect(red(round, c + 5, c - 5)).toBeGreaterThan(0);
    expect(red(round, c + 10, c)).toBe(0);
    // Even inside.
    expect(red(round, c + 3, c)).toBeCloseTo(red(round, c - 5, c + 2), 3);
    expect(total(round)).toBeCloseTo(1000, 0);
    expect(total(square)).toBeCloseTo(1000, 0);
  });

  it('bubbles brighter at the rim and rings hollow', () => {
    const size = 61;
    const c = 30;
    const at = (bokeh: Iris['bokeh']) => {
      const out = apertureBlur(
        point(size, c, c),
        8,
        iris({ blades: 0, bokeh }),
      );
      return { middle: red(out, c, c), rim: red(out, c + 7, c) };
    };
    const plain = at('plain');
    const bubble = at('bubble');
    const ring = at('ring');
    expect(plain.rim).toBeCloseTo(plain.middle, 3);
    expect(bubble.rim).toBeGreaterThan(bubble.middle * 1.8);
    expect(ring.rim).toBeGreaterThan(ring.middle * 5);
  });

  it('squeezes the cat’s eye at the edges, not in the middle', () => {
    const size = 81;
    const middle = apertureBlur(
      point(size, 40, 40),
      10,
      iris({ blades: 0, bokeh: 'cat-eye' }),
    );
    // In the middle it is round.
    expect(red(middle, 48, 40)).toBeGreaterThan(0);
    expect(red(middle, 40, 48)).toBeGreaterThan(0);
    // Out at the right of a wide picture: narrow across (toward the
    // middle), long up and down.
    const wide = { width: 201, height: 41 };
    const data = new Float32Array(wide.width * wide.height * 4);
    for (let p = 0; p < wide.width * wide.height; p++) data[p * 4 + 3] = 255;
    data.set([1000, 1000, 1000], (20 * wide.width + 190) * 4);
    const out = apertureBlur(
      { ...wide, data },
      10,
      iris({ blades: 0, bokeh: 'cat-eye' }),
    );
    // The lit part's width and height.
    const xs = new Set<number>();
    const ys = new Set<number>();
    for (let y = 0; y < wide.height; y++) {
      for (let x = 160; x < wide.width; x++) {
        if (red(out, x, y) > 0.5) {
          xs.add(x);
          ys.add(y);
        }
      }
    }
    const across = xs.size;
    const down = ys.size;
    expect(down).toBeGreaterThan(across + 4);
  });

  it('a wide blur on a shrunk copy looks as the full one does', () => {
    const size = 120;
    const c = 60;
    const wide = apertureBlur(point(size, c, c, 4000), 40, iris({ blades: 0 }));
    // A disc 40 round: lit well inside, dark well outside, light kept.
    expect(red(wide, c + 30, c)).toBeGreaterThan(0.3);
    // Its edge as soft as the shrunk copy's pixels.
    expect(red(wide, c + 50, c)).toBeLessThan(0.01);
    expect(total(wide)).toBeCloseTo(4000, -1);
  });

  it('has a row for each pixel it covers, as wide as it is there', () => {
    const rows = irisRows(iris({ blades: 0 }), 5);
    expect(rows.length).toBeGreaterThanOrEqual(9);
    const middle = rows.find((row) => row.dy === 0);
    expect(middle?.a).toBeCloseTo(-5, 1);
    expect(middle?.b).toBeCloseTo(5, 1);
  });
});
