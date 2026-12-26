import { randomAt } from '../render/random';
import type { PixelBox } from '../retouch/pixels';

/*
 * Film grain's noise, one value a grain. Even grain is plain seeded noise.
 * Roughness, as Lightroom's, makes it uneven: some of each grain's value
 * comes from a coarser noise three grains wide (grains clump), and its
 * strength rises and falls over another (patches of heavier grain). The
 * same seed always gives the same grain. Pure.
 */

export type GrainNoise = {
  /** Off: one value for the three channels, like black and white film. */
  color: boolean;
  /** 0–100: 0 is even grain. */
  roughness: number;
  seed: number;
  /**
   * How much of each grain, and of a clump of them, is left (0–1; all when
   * left out): on a smaller copy they are drawn wider than they are, where
   * the photo's own would be averaged away (`grainOnCopy`).
   */
  left?: { grain: number; clump: number };
};

/** A copy is seen on a screen about half its size: finer than so many of its pixels, noise is averaged there. */
const SEEN = 2;
/** A grain is drawn blended with its neighbours, softer than one a pixel wide: by about this much. */
const BLENDED = 0.9;

/**
 * How wide a grain of `size` is drawn on a copy `scale` times the photo, and
 * how much of it is left there: at least a pixel (or as fine as asked), as
 * finer ones would only cost time, and weaker by as much as it is wider, so
 * it spreads on the screen as the photo's own does.
 */
export function grainOnCopy(
  size: number,
  scale: number,
): { size: number; left: NonNullable<GrainNoise['left']> } {
  const own = size * scale;
  const drawn = Math.max(Math.min(1, size), own);
  if (drawn === own) return { size: own, left: { grain: 1, clump: 1 } };
  const share = (wide: number) =>
    Math.min(SEEN, own * wide) / Math.min(SEEN, drawn * wide);
  return {
    size: drawn,
    left: { grain: share(1) * BLENDED, clump: share(CLUMP) },
  };
}

/** How many grains across a clump is. */
const CLUMP = 3;

/**
 * A coarse noise over `width` × `height` grains, read between its points,
 * where `part` of them lies.
 */
function coarseNoise(width: number, seed: number, part: PixelBox) {
  const w = Math.ceil(width / CLUMP) + 2;
  const left = Math.floor(part.x / CLUMP);
  const top = Math.floor(part.y / CLUMP);
  const across = Math.floor((part.x + part.width - 1) / CLUMP) + 2 - left;
  const down = Math.floor((part.y + part.height - 1) / CLUMP) + 2 - top;
  const points = new Float32Array(across * down);
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      points[y * across + x] = randomAt(seed, (top + y) * w + left + x);
    }
  }
  return (x: number, y: number) => {
    const fx = x / CLUMP;
    const fy = y / CLUMP;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const at = (y0 - top) * across + x0 - left;
    return (
      points[at] * (1 - tx) * (1 - ty) +
      points[at + 1] * tx * (1 - ty) +
      points[at + across] * (1 - tx) * ty +
      points[at + across + 1] * tx * ty
    );
  };
}

/**
 * RGBA noise bytes, `width` × `height` grains, gray round 128; only `part`
 * of them (whole grains) when given, each the same as in the whole.
 */
export function grainNoise(
  width: number,
  height: number,
  noise: GrainNoise,
  part?: PixelBox,
): Uint8ClampedArray {
  const levels = grainLevels(width, height, noise, part);
  // Not `from`, which takes ten times as long as all else here.
  const bytes = new Uint8ClampedArray(levels.length);
  for (let i = 0; i < levels.length; i++) bytes[i] = levels[i] * 255;
  return bytes;
}

/** The noise as RGBA floats, 0–1, gray round 0.5, opaque. */
export function grainLevels(
  width: number,
  height: number,
  { color, roughness, seed, left = { grain: 1, clump: 1 } }: GrainNoise,
  part: PixelBox = { x: 0, y: 0, width, height },
): Float32Array {
  const data = new Float32Array(part.width * part.height * 4);
  const rough = Math.min(1, Math.max(0, roughness / 100));
  const clumps = rough > 0 ? coarseNoise(width, seed + 7919, part) : null;
  const strength = rough > 0 ? coarseNoise(width, seed + 104729, part) : null;
  // Each grain takes its own numbers of the seed's run, in their order.
  const each = color ? 4 : 1;
  for (let row = 0; row < part.height; row++) {
    for (let column = 0; column < part.width; column++) {
      const i = (row * part.width + column) * 4;
      const x = part.x + column;
      const y = part.y + row;
      const n = (y * width + x) * each;
      const gray = randomAt(seed, n);
      const values = color
        ? [randomAt(seed, n + 1), randomAt(seed, n + 2), randomAt(seed, n + 3)]
        : [gray, gray, gray];
      if (clumps && strength) {
        const clump = clumps(x, y) - 0.5;
        const swing = 1 + 0.8 * rough * (2 * strength(x, y) - 1);
        for (let c = 0; c < 3; c++) {
          values[c] =
            0.5 +
            ((values[c] - 0.5) * (1 - 0.4 * rough) * left.grain +
              clump * 1.2 * rough * left.clump) *
              swing;
        }
      } else if (left.grain < 1) {
        for (let c = 0; c < 3; c++) {
          values[c] = 0.5 + (values[c] - 0.5) * left.grain;
        }
      }
      // A grain is a level of a picture: rough grain clumps up to black
      // and white, no further.
      data[i] = Math.min(1, Math.max(0, values[0]));
      data[i + 1] = Math.min(1, Math.max(0, values[1]));
      data[i + 2] = Math.min(1, Math.max(0, values[2]));
      data[i + 3] = 1;
    }
  }
  return data;
}
