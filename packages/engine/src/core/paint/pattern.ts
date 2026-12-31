// Patterns, as Photoshop's Pattern Fill and Pattern Overlay draw them and
// Illustrator's swatches repeat: one seamless tile, built here from a
// coverage function over the unit square (supersampled, so edges are
// smooth), that is then repeated, turned and scaled. A tile is how many of
// each pixel's samples the pattern covers, a byte each (`patternCounts`),
// and the color of each count (`patternColors`). Pure, so the tiles are
// tested without a canvas.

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

/** A built-in pattern as it is painted: how wide a repeat is, in pixels, and its two colors (`patternTile`'s). */
export type BuiltInTile = {
  name: PatternName;
  side: number;
  color: string;
  background: string;
};

/** Fractional part, also of negative numbers. */
const frac = (value: number) => value - Math.floor(value);

type Drawn = {
  /**
   * Whether the pattern's color covers a point (u, v in 0–1) of one
   * repeat. It meets itself at the tile's edges.
   */
  covers(u: number, v: number): boolean;
  /** Which way its lines are looked along: the way few edges cross them. */
  along: 'u' | 'v';
  /**
   * On the line at `at` across that way, the middles of what is covered
   * and of what is clear: between two of them, and before the first and
   * past the last, it changes once at the most.
   */
  middles?(at: number): number[];
};

/** Where a line crosses the diagonals u + v and u − v each half a repeat apart. */
const crossings = (v: number) => [-0.5 + v, 0.5 - v, 0.5 + v, 1.5 - v];

/** The middle of a wave or a zigzag's band. */
const wave = (u: number) => 0.22 * Math.sin(2 * Math.PI * u);
const zigzag = (u: number) => 0.22 * (4 * Math.abs(u - 0.5) - 1);

const DRAWN: Record<PatternName, Drawn> = {
  checker: { covers: (u, v) => u < 0.5 !== v < 0.5, along: 'u' },
  stripes: { covers: (_u, v) => v < 0.5, along: 'u' },
  dots: {
    covers: (u, v) => (u - 0.5) ** 2 + (v - 0.5) ** 2 < 0.3 ** 2,
    along: 'u',
    middles: () => [0.5],
  },
  grid: { covers: (u, v) => u < 0.1 || v < 0.1, along: 'u' },
  diagonal: {
    covers: (u, v) => frac(u + v) < 0.5,
    along: 'u',
    middles: (v) => [0.25 - v, 0.75 - v, 1.25 - v, 1.75 - v],
  },
  crosshatch: {
    covers: (u, v) =>
      Math.abs(frac(u + v) - 0.5) < 0.08 || Math.abs(frac(u - v) - 0.5) < 0.08,
    along: 'u',
    middles: (v) => {
      const bands = crossings(v).sort((a, b) => a - b);
      return bands.flatMap((band, i) =>
        i ? [(bands[i - 1] + band) / 2, band] : [band],
      );
    },
  },
  // Rows of bricks half a brick apart, the mortar in the color.
  bricks: {
    covers: (u, v) =>
      v % 0.5 < 0.06 || (v < 0.5 ? u < 0.06 : Math.abs(u - 0.5) < 0.03),
    along: 'u',
    middles: () => [0.5],
  },
  waves: {
    covers: (u, v) => Math.abs(v - 0.5 - wave(u)) < 0.1,
    along: 'v',
    middles: (u) => [0.5 + wave(u)],
  },
  zigzag: {
    covers: (u, v) => Math.abs(v - 0.5 - zigzag(u)) < 0.1,
    along: 'v',
    middles: (u) => [0.5 + zigzag(u)],
  },
  triangles: { covers: (u, v) => v > Math.abs(2 * u - 1), along: 'v' },
};

/** Samples a side per pixel: 16 a pixel, smooth enough at any size. */
const SAMPLES = 4;

/** How many pixels a tile painted `side` pixels a repeat is each way. */
export const patternSize = (side: number) => Math.max(2, Math.round(side));

/**
 * How many of each pixel's 16 samples a pattern covers, in one repeat
 * `side` pixels square (at least 2). Line by line of samples: where a line
 * goes from clear to covered and back is found by halving, by the very
 * comparisons a sample asked alone gives, and what lies between is
 * counted at once.
 */
export function patternCounts(
  name: PatternName,
  side: number,
): { size: number; counts: Uint8Array } {
  const size = patternSize(side);
  const { covers, along, middles } = DRAWN[name] ?? DRAWN.checker;
  const samples = size * SAMPLES;
  const step = 1 / samples;
  const counts = new Uint8Array(size * size);
  /** How much a pixel's samples covered change from the pixel before it. */
  const changes = new Int8Array(size + 1);
  for (let row = 0; row < size; row++) {
    changes.fill(0);
    for (let line = row * SAMPLES; line < (row + 1) * SAMPLES; line++) {
      const across = (line + 0.5) * step;
      const covered =
        along === 'u'
          ? (sample: number) => covers((sample + 0.5) * step, across)
          : (sample: number) => covers(across, (sample + 0.5) * step);
      let from = 0;
      let was = false;
      const edge = (sample: number) => {
        // Clear to covered adds from here on, covered to clear takes it away.
        const pixel = sample >> 2;
        const part = sample & 3;
        const way = was ? -1 : 1;
        changes[pixel] += way * (SAMPLES - part);
        if (part) changes[pixel + 1] += way * part;
        was = !was;
      };
      if (covered(0)) edge(0);
      const reach = (to: number) => {
        if (to <= from) return;
        if (covered(to) !== was) {
          // The first sample past `from` that is not as it was.
          let low = from + 1;
          let high = to;
          while (low < high) {
            const half = (low + high) >> 1;
            if (covered(half) !== was) high = half;
            else low = half + 1;
          }
          edge(low);
        }
        from = to;
      };
      for (const middle of middles?.(across) ?? []) {
        // And the samples beside it: what it is the middle of may be one sample wide.
        const at = Math.floor(middle * samples);
        for (let to = at - 1; to <= at + 1; to++) {
          reach(Math.min(samples - 1, to));
        }
      }
      reach(samples - 1);
    }
    let count = 0;
    const at = row * size;
    for (let pixel = 0; pixel < size; pixel++) {
      count += changes[pixel];
      counts[at + pixel] = count;
    }
  }
  return { size, counts: along === 'u' ? counts : turned(counts, size) };
}

/** A square's rows as its columns, a block at a time (a column read alone misses the cache at every pixel). */
function turned(from: Uint8Array, size: number): Uint8Array {
  const BLOCK = 64;
  const to = new Uint8Array(from.length);
  for (let top = 0; top < size; top += BLOCK) {
    const bottom = Math.min(size, top + BLOCK);
    for (let left = 0; left < size; left += BLOCK) {
      const right = Math.min(size, left + BLOCK);
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          to[x * size + y] = from[y * size + x];
        }
      }
    }
  }
  return to;
}

type Rgba = [number, number, number, number];

/** A `#rrggbb` color or `transparent`, as 0–255 channels and alpha. */
export function rgbaOf(color: string): Rgba {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return [0, 0, 0, 0];
  const value = Number.parseInt(color.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255, 255];
}

/**
 * The straight RGBA bytes a pixel is by how many of its samples are
 * covered, 0 to 16: `color` where the pattern is, `background` elsewhere
 * (either may be `transparent`), mixed as the canvas mixes colors.
 */
export function patternColors(
  color: string,
  background: string,
): Uint8ClampedArray<ArrayBuffer> {
  const fg = rgbaOf(color);
  const bg = rgbaOf(background);
  const most = SAMPLES * SAMPLES;
  const colors = new Uint8ClampedArray((most + 1) * 4);
  for (let count = 0; count <= most; count++) {
    const c = count / most;
    // Premultiplied mix, so a see-through side adds no color.
    const a = fg[3] * c + bg[3] * (1 - c);
    const at = count * 4;
    if (a > 0) {
      for (let k = 0; k < 3; k++) {
        colors[at + k] = (fg[k] * fg[3] * c + bg[k] * bg[3] * (1 - c)) / a;
      }
    }
    colors[at + 3] = a;
  }
  return colors;
}

/**
 * One repeat of a pattern, `side` pixels square (at least 2), in its
 * colors (`patternColors`): for what reads a tile's pixels on the CPU.
 */
export function patternTile(
  name: PatternName,
  side: number,
  color: string,
  background: string,
): Pixels {
  const { size, counts } = patternCounts(name, side);
  const colors = new Uint32Array(patternColors(color, background).buffer);
  const pixels = new Uint32Array(counts.length);
  for (let i = 0; i < counts.length; i++) pixels[i] = colors[counts[i]];
  return {
    width: size,
    height: size,
    data: new Uint8ClampedArray(pixels.buffer),
  };
}
