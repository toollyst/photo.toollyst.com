import { describe, expect, it } from 'vitest';

import {
  apertureBlur,
  BOKEH_STYLES,
  type Iris,
  irisTable,
  SIX_BLADES,
} from '../../src/filters/aperture';
import { lensBlur } from '../../src/filters/blurs';
import type { Planes } from '../../src/filters/planes';
import { lensBefore } from './aperture-before';

/*
 * An iris of a few pixels (E-20): as wide as it is tall, growing evenly
 * from nothing, its highlights with it, and the same on a preview as at
 * full size. From 4 px on, what it was before, bit for bit.
 */

const iris = (more: Partial<Iris>): Iris => ({ ...SIX_BLADES, ...more });
const HEXAGON = SIX_BLADES;
const CIRCLE = iris({ blades: 0 });

/** Black, one bright point in the middle. */
function point(size: number, bright = 1000): Planes {
  const data = new Float32Array(size * size * 4);
  for (let p = 0; p < size * size; p++) data[p * 4 + 3] = 255;
  const c = size >> 1;
  data.set([bright, bright, bright], (c * size + c) * 4);
  return { width: size, height: size, data };
}

/** How far a point's light spreads across and down: standard deviations, in pixels. */
function spread(radius: number, of: Iris) {
  const { width, height, data } = apertureBlur(point(31), radius, of);
  let light = 0;
  const sums = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = data[(y * width + x) * 4];
      light += v;
      [x, y, x * x, y * y].forEach((by, k) => {
        sums[k] += v * by;
      });
    }
  }
  const [mx, my, xx, yy] = sums.map((sum) => sum / light);
  // A point that stays one is 0 across, but for the sums' rounding.
  const deviation = (square: number, mean: number) =>
    Math.sqrt(Math.max(0, square - mean * mean));
  return { across: deviation(xx, mx), down: deviation(yy, my), light };
}

/** `from` to `to` by tenths. */
const tenths = (from: number, to: number) =>
  Array.from(
    { length: Math.round((to - from) * 10) + 1 },
    (_, k) => Math.round(from * 10 + k) / 10,
  );

describe('an iris of a few pixels', () => {
  it('spreads as far across as down', () => {
    const apart = (of: Iris) =>
      tenths(1, 3.9).map((radius) => {
        const { across, down } = spread(radius, of);
        return Math.abs(across - down) / Math.max(across, down);
      });
    expect(Math.max(...apart(CIRCLE))).toBeLessThan(0.01);
    // A hexagon's own area is 6.0–7.6% apart in these.
    expect(Math.max(...apart(HEXAGON))).toBeLessThan(0.08);
  });

  it('spreads farther the larger it is, and keeps all of the light', () => {
    for (const blades of [0, 3, 5, 6, 8]) {
      for (const bokeh of BOKEH_STYLES) {
        const wide = tenths(0.5, 3.9).map((radius) =>
          spread(radius, iris({ blades, bokeh })),
        );
        wide.forEach(({ across, down, light }, k) => {
          const name = `${blades} blades, ${bokeh}, ${(k + 5) / 10} px`;
          // The cat's eye of a point beside the middle differs from its own.
          if (bokeh !== 'cat-eye') expect(light, name).toBeCloseTo(1000, 1);
          if (!k) return;
          expect(across, name).toBeGreaterThan(wide[k - 1].across - 1e-4);
          expect(down, name).toBeGreaterThan(wide[k - 1].down - 1e-4);
        });
      }
    }
  });

  it('is one pixel under half a pixel round, whatever its shape', () => {
    for (const bokeh of BOKEH_STYLES) {
      const { across, down } = spread(0.49, iris({ blades: 0, bokeh }));
      expect(across).toBeLessThan(1e-3);
      expect(down).toBeLessThan(1e-3);
    }
  });

  it('meets the larger ones at 4 px', () => {
    for (const of of [HEXAGON, CIRCLE]) {
      const under = spread(3.999, of);
      const at = spread(4, of);
      expect(Math.abs(under.across / at.across - 1)).toBeLessThan(0.1);
      expect(Math.abs(under.down / at.down - 1)).toBeLessThan(0.1);
    }
  });
});

/** Gray, with a square of it brighter than the highlights' level. */
function square(size: number, bright = 240, scale = 1): Planes {
  const side = Math.round(size * scale);
  const data = new Float32Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const inside = [x, y].every(
        (at) => at >= side * 0.25 && at < side * 0.75,
      );
      const v = inside ? bright : 20;
      data.set([v, v, v, 255], (y * side + x) * 4);
    }
  }
  return { width: side, height: side, data };
}

/** How many times brighter the square's middle is than it was. */
function bloom(planes: Planes, radius: number, scale?: number) {
  const out = lensBlur(planes, radius, 100, 230, HEXAGON, scale);
  const c = ((planes.height >> 1) * planes.width + (planes.width >> 1)) * 4;
  return out.data[c] / planes.data[c];
}

describe('highlights through an iris of a few pixels', () => {
  it('bloom little by little from half a pixel to one', () => {
    const planes = square(60);
    const total = ({ data }: Planes) =>
      data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0);
    const without = total(planes);
    const added = Array.from({ length: 17 }, (_, k) => (40 + k * 5) / 100).map(
      (radius) => total(lensBlur(planes, radius, 100, 230, HEXAGON)) - without,
    );
    const all = added[added.length - 1];
    expect(all).toBeGreaterThan(without);
    expect(added[0]).toBe(0);
    added.slice(1).forEach((light, k) => {
      expect(Math.abs(light - added[k]) / all).toBeLessThan(0.2);
    });
  });

  it('bloom on a preview as at full size', () => {
    const scale = 0.34;
    for (const radius of [0.7, 1, 2]) {
      expect(
        bloom(square(200, 240, scale), radius * scale, scale),
        `${radius} px`,
      ).toBeCloseTo(bloom(square(200), radius), 4);
    }
    // All of it at a pixel and more, part of it under one.
    expect(bloom(square(200), 2)).toBeGreaterThan(5);
    expect(bloom(square(200), 0.7)).toBeLessThan(bloom(square(200), 1));
  });
});

describe('an iris of 4 px and more', () => {
  it('is what it was, bit for bit', () => {
    const size = { width: 301, height: 157 };
    const data = Float32Array.from(
      { length: size.width * size.height * 4 },
      (_, i) =>
        i % 4 === 3 ? 255 : (Math.imul(i, 0x9e3779b1) >>> 0) / 2 ** 24,
    );
    data.set([90_000, 40_000, 800], (70 * size.width + 60) * 4);
    const planes = { ...size, data };
    const before = Float32Array.from(data);
    for (const radius of [4, 8, 8.01, 20, 144]) {
      for (const bokeh of BOKEH_STYLES) {
        const of = iris({ blades: 5, curvature: 20, rotation: 33, bokeh });
        const made = lensBlur(planes, radius, 40, 200, of);
        const was = lensBefore(planes, radius, 40, 200, of);
        const bits = (each: Planes) => new Uint32Array(each.data.buffer);
        const wanted = bits(was);
        expect(
          bits(made).findIndex((bit, i) => bit !== wanted[i]),
          `${bokeh}, ${radius} px`,
        ).toBe(-1);
      }
    }
    expect(data).toEqual(before);
  });
});

describe('an iris as a shader takes it', () => {
  it('spreads a point as the CPU does', () => {
    for (const bokeh of ['plain', 'bubble', 'ring'] as const) {
      for (const radius of [0.3, 0.7, 2.3, 3.99, 4, 7.7, 8]) {
        const of = iris({ blades: 5, rotation: 12, bokeh });
        const out = apertureBlur(point(31), radius, of);
        const runs = irisTable(of, radius);
        const made = new Float64Array(31 * 31);
        for (let i = 0; i < runs.length; i += 4) {
          const [dy, from, to, share] = runs.subarray(i, i + 4);
          expect(Math.max(-from, to, Math.abs(dy))).toBeLessThanOrEqual(8);
          // A pixel reads the point from the other side of it.
          for (let dx = from; dx <= to; dx++) {
            made[(15 - dy) * 31 + 15 - dx] += share * 1000;
          }
        }
        let apart = 0;
        made.forEach((v, p) => {
          apart = Math.max(apart, Math.abs(v - out.data[p * 4]));
        });
        expect(apart, `${bokeh}, ${radius} px`).toBeLessThan(1e-3);
      }
    }
  });
});
