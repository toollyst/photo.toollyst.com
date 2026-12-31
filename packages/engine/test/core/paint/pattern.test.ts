import { describe, expect, it } from 'vitest';

import {
  PATTERNS,
  type PatternName,
  patternColors,
  patternCounts,
  patternTile,
  rgbaOf,
} from '../../../src/core/paint/pattern';

const frac = (value: number) => value - Math.floor(value);

/** Whether a pattern covers a point: each sample asked on its own, what counting them line by line must give. */
const COVERAGE: Record<PatternName, (u: number, v: number) => boolean> = {
  checker: (u, v) => u < 0.5 !== v < 0.5,
  stripes: (_u, v) => v < 0.5,
  dots: (u, v) => (u - 0.5) ** 2 + (v - 0.5) ** 2 < 0.3 ** 2,
  grid: (u, v) => u < 0.1 || v < 0.1,
  diagonal: (u, v) => frac(u + v) < 0.5,
  crosshatch: (u, v) =>
    Math.abs(frac(u + v) - 0.5) < 0.08 || Math.abs(frac(u - v) - 0.5) < 0.08,
  bricks: (u, v) =>
    v % 0.5 < 0.06 || (v < 0.5 ? u < 0.06 : Math.abs(u - 0.5) < 0.03),
  waves: (u, v) => Math.abs(v - 0.5 - 0.22 * Math.sin(2 * Math.PI * u)) < 0.1,
  zigzag: (u, v) =>
    Math.abs(v - 0.5 - 0.22 * (4 * Math.abs(u - 0.5) - 1)) < 0.1,
  triangles: (u, v) => v > Math.abs(2 * u - 1),
};

/** The samples covered in each pixel, each of the 16 asked. */
function asked(name: PatternName, size: number): Uint8Array {
  const covers = COVERAGE[name];
  const counts = new Uint8Array(size * size);
  const step = 1 / (size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < 4; sy++) {
        const v = (y * 4 + sy + 0.5) * step;
        for (let sx = 0; sx < 4; sx++) {
          if (covers((x * 4 + sx + 0.5) * step, v)) hits++;
        }
      }
      counts[y * size + x] = hits;
    }
  }
  return counts;
}

/** A pixel's color by the samples covered, mixed as it was pixel by pixel. */
function mixed(color: string, background: string, hits: number) {
  const fg = rgbaOf(color);
  const bg = rgbaOf(background);
  const c = hits / 16;
  const out = new Uint8ClampedArray(4);
  const a = fg[3] * c + bg[3] * (1 - c);
  if (a > 0) {
    for (let k = 0; k < 3; k++) {
      out[k] = (fg[k] * fg[3] * c + bg[k] * bg[3] * (1 - c)) / a;
    }
  }
  out[3] = a;
  return [...out];
}

/** How many pixels of two tiles' counts differ. */
const apart = (a: Uint8Array, b: Uint8Array) =>
  a.reduce((sum, count, i) => sum + (count === b[i] ? 0 : 1), 0);

const at = (tile: ReturnType<typeof patternTile>, x: number, y: number) =>
  Array.from(
    tile.data.subarray((y * tile.width + x) * 4, (y * tile.width + x) * 4 + 4),
  );

describe('patternTile', () => {
  it('draws the color where the pattern is and the background elsewhere', () => {
    const checker = patternTile('checker', 8, '#ff0000', '#0000ff');
    expect(checker.width).toBe(8);
    expect(at(checker, 1, 1)).toEqual([0, 0, 255, 255]);
    expect(at(checker, 6, 1)).toEqual([255, 0, 0, 255]);
    expect(at(checker, 6, 6)).toEqual([0, 0, 255, 255]);
    const dots = patternTile('dots', 20, '#000000', 'transparent');
    expect(at(dots, 10, 10)).toEqual([0, 0, 0, 255]);
    expect(at(dots, 0, 0)[3]).toBe(0);
  });

  it('smooths edges, never tinting with a see-through side', () => {
    const dots = patternTile('dots', 40, '#ff8000', 'transparent');
    const edge = Array.from({ length: 40 * 40 }, (_, i) =>
      at(dots, i % 40, Math.floor(i / 40)),
    ).find(([, , , a]) => a > 0 && a < 255);
    expect(edge?.slice(0, 3)).toEqual([255, 128, 0]);
  });

  it('draws both colors, the same every time, for every pattern', () => {
    for (const name of PATTERNS) {
      const tile = patternTile(name, 64, '#ffffff', '#000000');
      const reds = new Set<number>();
      for (let i = 0; i < tile.data.length; i += 4) reds.add(tile.data[i]);
      expect(reds.has(0) && reds.has(255), name).toBe(true);
      expect(patternTile(name, 64, '#ffffff', '#000000').data).toEqual(
        tile.data,
      );
    }
  });
});

describe('patternCounts', () => {
  it.each(PATTERNS)('counts the samples each asked alone gives: %s', (name) => {
    for (const side of [2, 3, 5, 7, 33, 64, 100, 400, 1365]) {
      const { size, counts } = patternCounts(name, side);
      expect(size).toBe(side);
      expect(apart(counts, asked(name, side)), `${side} px`).toBe(0);
    }
  });

  // A 24 MP photo's shorter side, the largest repeat there.
  it.each(['waves', 'crosshatch', 'dots'] as const)(
    'counts them the same on a tile of 4,000 px: %s',
    (name) => {
      const { counts } = patternCounts(name, 4000);
      expect(apart(counts, asked(name, 4000))).toBe(0);
    },
  );

  it('rounds a side to whole pixels, two at the least', () => {
    expect(patternCounts('dots', 0.3).size).toBe(2);
    expect(patternCounts('dots', 24.5).size).toBe(25);
  });
});

describe('patternColors', () => {
  it.each([
    ['#1d3f7a', '#f1e2c3'],
    ['#1d3f7a', 'transparent'],
    ['transparent', '#f1e2c3'],
  ])('is the mix each count was: %s on %s', (color, background) => {
    const colors = patternColors(color, background);
    expect(colors).toHaveLength(17 * 4);
    for (let hits = 0; hits <= 16; hits++) {
      expect([...colors.slice(hits * 4, hits * 4 + 4)]).toEqual(
        mixed(color, background, hits),
      );
    }
    // A tile's pixels are those.
    const { counts } = patternCounts('waves', 40);
    const { data } = patternTile('waves', 40, color, background);
    for (let i = 0; i < counts.length; i++) {
      expect([...data.slice(i * 4, i * 4 + 4)]).toEqual(
        mixed(color, background, counts[i]),
      );
    }
  });
});
