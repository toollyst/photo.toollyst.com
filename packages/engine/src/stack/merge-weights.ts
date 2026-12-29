/*
 * What a pixel of a shot counts when shots are merged (`fusion.ts`, and
 * the GPU engine's `layers/stack/merge-gpu.ts`). Pure.
 */

const well = (v: number) => Math.exp(-((v - 0.5) ** 2) / (2 * 0.2 * 0.2));

/** How well exposed a color is, 0–1: nearest to half in each of its parts. */
export const wellExposed = (r: number, g: number, b: number) =>
  well(r) * well(g) * well(b);

/** The same of each byte alone: a color's is its three's product. */
export const WELL = Float64Array.from({ length: 256 }, (_, v) => well(v / 255));

/**
 * A pixel's weight in exposure fusion (where its picture covers): how much
 * detail it shows (`contrast`), how colorful and how well exposed
 * (`exposed`).
 */
export function exposureWeight(
  r: number,
  g: number,
  b: number,
  contrast: number,
  exposed: number,
): number {
  const mean = (r + g + b) / 3;
  const saturation = Math.sqrt(
    ((r - mean) ** 2 + (g - mean) ** 2 + (b - mean) ** 2) / 3,
  );
  return (contrast + 1e-3) * (saturation + 1e-3) * exposed + 1e-12;
}

/** A pixel's weight in focus stacking (where its picture covers), from its smoothed sharpness: the sharpest wins nearly alone. */
export const focusWeight = (sharp: number) => {
  const twice = (sharp * 100 + 1e-4) ** 2;
  const four = twice * twice;
  return four * four;
};

/**
 * How far apart the pixels of the broader detail a shot's sharpness is
 * also judged by are, each with those round it: the finest detail of a
 * soft or grainy shot is its grain, the same in every shot.
 */
export const FOCUS_STEP = 4;

/** The smoothing focus stacking gives a picture's sharpness: a share of its short side. */
export const focusRadius = (width: number, height: number) =>
  Math.max(1, Math.min(width, height) / 300);
