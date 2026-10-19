import { describe, expect, it } from 'vitest';

import { focusArea } from '../../src/selection/focus';
import {
  border,
  contract,
  expand,
  similar,
  smooth,
} from '../../src/selection/modify';
import { quickSelect } from '../../src/selection/quick';
import { colorRange } from '../../src/selection/range';
import { refineEdge } from '../../src/selection/refine';
import type { Alpha } from '../../src/style/alpha';

const S = 40;

/** A square selected from `from` to `to` (pixels), in an S × S picture. */
function square(from: number, to: number): Alpha {
  const data = new Uint8ClampedArray(S * S);
  for (let y = from; y < to; y++) {
    for (let x = from; x < to; x++) data[y * S + x] = 255;
  }
  return { data, width: S, height: S };
}

/** An S × S picture, its color from x and y. */
function picture(color: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++)
      data.set([...color(x, y), 255], (y * S + x) * 4);
  }
  return data;
}

const at = (alpha: Alpha | Uint8ClampedArray, x: number, y: number) =>
  ('data' in alpha ? alpha.data : alpha)[y * S + x];

describe('select › modify', () => {
  it('expands, contracts and borders by pixels', () => {
    const box = square(10, 30);
    expect(at(expand(box, 3), 8, 20)).toBe(255);
    expect(at(expand(box, 3), 5, 20)).toBe(0);
    expect(at(contract(box, 3), 11, 20)).toBe(0);
    expect(at(contract(box, 3), 14, 20)).toBe(255);
    const band = border(box, 6);
    expect(at(band, 10, 20)).toBeGreaterThan(150);
    expect(at(band, 20, 20)).toBe(0);
    expect(at(band, 2, 20)).toBe(0);
  });

  it('smooth clears specks and keeps the shape', () => {
    const box = square(10, 30);
    box.data[2 * S + 2] = 255;
    box.data[20 * S + 20] = 0;
    const out = smooth(box, 4);
    expect(at(out, 2, 2)).toBe(0);
    expect(at(out, 20, 20)).toBe(255);
    expect(at(out, 15, 15)).toBe(255);
  });

  it('grow takes joined pixels of the same colors, similar all of them', () => {
    // Red on the left half and in a far corner; blue between.
    const pixels = picture((x, y) =>
      x < 15 || (x > 35 && y > 35) ? [200, 30, 30] : [30, 30, 200],
    );
    const seed = square(2, 6);
    const grown = similar(seed, pixels, 16, true);
    expect(at(grown, 14, 30)).toBe(255);
    expect(at(grown, 20, 20)).toBe(0);
    expect(at(grown, 38, 38)).toBe(0);
    expect(at(similar(seed, pixels, 16, false), 38, 38)).toBe(255);
  });
});

describe('color range', () => {
  const pixels = picture((x) =>
    x < 10
      ? [220, 40, 40]
      : x < 20
        ? [40, 200, 60]
        : x < 30
          ? [230, 230, 230]
          : [20, 20, 20],
  );
  const range = (over: object) =>
    colorRange(pixels, S, S, {
      select: 'sampled',
      colors: [],
      fuzziness: 40,
      low: 0,
      high: 100,
      ...over,
    });

  it('selects sampled colors, softly by fuzziness', () => {
    const out = range({ colors: ['#dc2828'] });
    expect(at(out, 3, 3)).toBe(255);
    expect(at(out, 13, 3)).toBe(0);
  });

  it('selects a family of colors and bands of tone', () => {
    expect(at(range({ select: 'greens' }), 13, 3)).toBe(255);
    expect(at(range({ select: 'greens' }), 3, 3)).toBe(0);
    expect(at(range({ select: 'highlights' }), 23, 3)).toBe(255);
    expect(at(range({ select: 'highlights' }), 33, 3)).toBe(0);
    expect(at(range({ select: 'shadows' }), 33, 3)).toBe(255);
    expect(at(range({ select: 'luminance', low: 80, high: 100 }), 23, 3)).toBe(
      255,
    );
  });

  it('selects skin and not a sky', () => {
    const tones = picture((x) => (x < 20 ? [224, 172, 140] : [90, 150, 230]));
    const out = colorRange(tones, S, S, {
      select: 'skin',
      colors: [],
      fuzziness: 40,
      low: 0,
      high: 100,
    });
    expect(at(out, 5, 5)).toBeGreaterThan(200);
    expect(at(out, 30, 5)).toBe(0);
  });
});

describe('focus area, quick selection, refine edge', () => {
  it('focus area selects the sharp half', () => {
    // Fine checks on the left, a smooth ramp on the right.
    const pixels = picture((x, y) =>
      x < 20
        ? (x + y) % 2
          ? [230, 230, 230]
          : [30, 30, 30]
        : [100 + x, 100 + x, 100 + x],
    );
    const out = focusArea(pixels, S, S, 50);
    expect(at(out, 6, 20)).toBe(255);
    expect(at(out, 34, 20)).toBe(0);
  });

  it('quick selection runs to the edge of what was brushed', () => {
    // A noisy light disc on a dark ground.
    const pixels = picture((x, y) => {
      const n = ((x * 7 + y * 13) % 5) * 4;
      return Math.hypot(x - 20, y - 20) < 12
        ? [200 + n, 190 + n, 180 + n]
        : [40 + n, 50 + n, 60 + n];
    });
    const out = quickSelect(pixels, S, S, [
      { points: [0.45, 0.5, 0.55, 0.5], size: 5 },
    ]);
    expect(at(out, 20, 10)).toBe(255);
    expect(at(out, 29, 20)).toBe(255);
    expect(at(out, 2, 2)).toBe(0);
    expect(at(out, 20, 35)).toBe(0);
  });

  it('refine edge moves a rough edge onto the picture’s', () => {
    // The picture's edge is at x = 20; the selection's at x = 17.
    const pixels = picture((x) => (x < 20 ? [230, 230, 230] : [20, 20, 20]));
    const rough: Alpha = {
      data: Uint8ClampedArray.from({ length: S * S }, (_, p) =>
        p % S < 17 ? 255 : 0,
      ),
      width: S,
      height: S,
    };
    const out = refineEdge(rough, pixels, {
      radius: 6,
      smooth: 0,
      contrast: 0,
      shift: 0,
    });
    expect(at(out, 18, 20)).toBeGreaterThan(200);
    expect(at(out, 22, 20)).toBeLessThan(60);
    expect(at(out, 5, 20)).toBe(255);
  });
});
