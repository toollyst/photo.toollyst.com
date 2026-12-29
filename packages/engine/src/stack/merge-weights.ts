/*
 * What a pixel of a shot counts when shots are merged (`fusion.ts`, and
 * the GPU engine's `layers/stack/merge-gpu.ts`). Pure.
 */

const well = (v: number) => Math.exp(-((v - 0.5) ** 2) / (2 * 0.2 * 0.2));

/**
 * A pixel's weight in exposure fusion (where its picture covers): how much
 * detail it shows (`contrast`), how colorful and how well exposed.
 */
export function exposureWeight(
  r: number,
  g: number,
  b: number,
  contrast: number,
): number {
  const mean = (r + g + b) / 3;
  const saturation = Math.sqrt(
    ((r - mean) ** 2 + (g - mean) ** 2 + (b - mean) ** 2) / 3,
  );
  return (
    (contrast + 1e-3) * (saturation + 1e-3) * well(r) * well(g) * well(b) +
    1e-12
  );
}

/** A pixel's weight in focus stacking (where its picture covers), from its smoothed sharpness. */
export const focusWeight = (sharp: number) => (sharp * 100 + 1e-6) ** 4;

/** The smoothing focus stacking gives a picture's sharpness: a share of its short side. */
export const focusRadius = (width: number, height: number) =>
  Math.max(1, Math.min(width, height) / 300);
