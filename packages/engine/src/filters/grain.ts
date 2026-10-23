import { seededRandom } from '../render/random';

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
};

/** How many grains across a clump is. */
const CLUMP = 3;

/** A coarse noise over `width` × `height` grains, read between its points. */
function coarseNoise(width: number, height: number, seed: number) {
  const w = Math.ceil(width / CLUMP) + 2;
  const h = Math.ceil(height / CLUMP) + 2;
  const next = seededRandom(seed);
  const points = Float32Array.from({ length: w * h }, () => next());
  return (x: number, y: number) => {
    const fx = x / CLUMP;
    const fy = y / CLUMP;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const at = y0 * w + x0;
    return (
      points[at] * (1 - tx) * (1 - ty) +
      points[at + 1] * tx * (1 - ty) +
      points[at + w] * (1 - tx) * ty +
      points[at + w + 1] * tx * ty
    );
  };
}

/** RGBA noise bytes, `width` × `height` grains, gray round 128. */
export function grainNoise(
  width: number,
  height: number,
  noise: GrainNoise,
): Uint8ClampedArray {
  return Uint8ClampedArray.from(
    grainLevels(width, height, noise),
    (v) => v * 255,
  );
}

/** The noise as RGBA floats, 0–1, gray round 0.5, opaque. */
export function grainLevels(
  width: number,
  height: number,
  { color, roughness, seed }: GrainNoise,
): Float32Array {
  const data = new Float32Array(width * height * 4);
  const next = seededRandom(seed);
  const rough = Math.min(1, Math.max(0, roughness / 100));
  const clumps = rough > 0 ? coarseNoise(width, height, seed + 7919) : null;
  const strength = rough > 0 ? coarseNoise(width, height, seed + 104729) : null;
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    const gray = next();
    const values = color ? [next(), next(), next()] : [gray, gray, gray];
    if (clumps && strength) {
      const x = p % width;
      const y = (p - x) / width;
      const clump = clumps(x, y) - 0.5;
      const swing = 1 + 0.8 * rough * (2 * strength(x, y) - 1);
      for (let c = 0; c < 3; c++) {
        values[c] =
          0.5 +
          ((values[c] - 0.5) * (1 - 0.4 * rough) + clump * 1.2 * rough) * swing;
      }
    }
    // A grain is a level of a picture: rough grain clumps up to black
    // and white, no further.
    data[i] = Math.min(1, Math.max(0, values[0]));
    data[i + 1] = Math.min(1, Math.max(0, values[1]));
    data[i + 2] = Math.min(1, Math.max(0, values[2]));
    data[i + 3] = 1;
  }
  return data;
}
