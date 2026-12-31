// Patterns, as Photoshop's Pattern Fill and Pattern Overlay draw them and
// Illustrator's swatches repeat: one seamless tile, built here from a
// coverage function over the unit square (supersampled, so edges are
// smooth), that the canvas then repeats, turned and scaled. Pure, so the
// tiles are tested without a canvas.

import type { Pixels } from '../color/palette';

export const PATTERNS = [
  'checker',
  'stripes',
  'dots',
  'grid',
  'diagonal',
  'crosshatch',
  'bricks',
  'waves',
  'zigzag',
  'triangles',
] as const;

export type PatternName = (typeof PATTERNS)[number];

/** Fractional part, also of negative numbers. */
const frac = (value: number) => value - Math.floor(value);

/**
 * How much of a point (u, v in 0–1) of one repeat the pattern's color
 * covers: 1 or 0, smoothed by sampling. Each one meets itself at the
 * tile's edges.
 */
const COVERAGE: Record<PatternName, (u: number, v: number) => boolean> = {
  checker: (u, v) => u < 0.5 !== v < 0.5,
  stripes: (_u, v) => v < 0.5,
  dots: (u, v) => (u - 0.5) ** 2 + (v - 0.5) ** 2 < 0.3 ** 2,
  grid: (u, v) => u < 0.1 || v < 0.1,
  diagonal: (u, v) => frac(u + v) < 0.5,
  crosshatch: (u, v) =>
    Math.abs(frac(u + v) - 0.5) < 0.08 || Math.abs(frac(u - v) - 0.5) < 0.08,
  // Rows of bricks half a brick apart, the mortar in the color.
  bricks: (u, v) =>
    v % 0.5 < 0.06 || (v < 0.5 ? u < 0.06 : Math.abs(u - 0.5) < 0.03),
  waves: (u, v) => Math.abs(v - 0.5 - 0.22 * Math.sin(2 * Math.PI * u)) < 0.1,
  zigzag: (u, v) =>
    Math.abs(v - 0.5 - 0.22 * (4 * Math.abs(u - 0.5) - 1)) < 0.1,
  triangles: (u, v) => v > Math.abs(2 * u - 1),
};

/** Samples a side per pixel: 16 a pixel, smooth enough at any size. */
const SAMPLES = 4;

type Rgba = [number, number, number, number];

/** A `#rrggbb` color or `transparent`, as 0–255 channels and alpha. */
export function rgbaOf(color: string): Rgba {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return [0, 0, 0, 0];
  const value = Number.parseInt(color.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255, 255];
}

/**
 * One repeat of a pattern, `side` pixels square (at least 2): `color`
 * where the pattern is, `background` elsewhere (either may be
 * `transparent`), mixed at the edges as the canvas mixes colors.
 */
export function patternTile(
  name: PatternName,
  side: number,
  color: string,
  background: string,
): Pixels {
  const size = Math.max(2, Math.round(side));
  const covers = COVERAGE[name] ?? COVERAGE.checker;
  const fg = rgbaOf(color);
  const bg = rgbaOf(background);
  const data = new Uint8ClampedArray(size * size * 4);
  const step = 1 / (size * SAMPLES);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        const v = (y * SAMPLES + sy + 0.5) * step;
        for (let sx = 0; sx < SAMPLES; sx++) {
          if (covers((x * SAMPLES + sx + 0.5) * step, v)) hits++;
        }
      }
      const c = hits / (SAMPLES * SAMPLES);
      // Premultiplied mix, so a see-through side adds no color.
      const a = fg[3] * c + bg[3] * (1 - c);
      const at = (y * size + x) * 4;
      if (a > 0) {
        for (let k = 0; k < 3; k++) {
          data[at + k] = (fg[k] * fg[3] * c + bg[k] * bg[3] * (1 - c)) / a;
        }
      }
      data[at + 3] = a;
    }
  }
  return { width: size, height: size, data };
}
