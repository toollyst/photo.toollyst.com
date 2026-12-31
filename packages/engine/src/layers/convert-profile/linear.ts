import type { Intent } from '../../color/icc';
import {
  RGB_SPACES,
  type RgbSpaceId,
  rgbProfile,
  srgbProfile,
} from '../../color/profiles';
import {
  D50,
  diagonal,
  inverse,
  type Mat3,
  multiply,
  toLinear,
  toSrgb,
} from '../../core/color/color-space';

/*
 * Convert to Profile between RGB spaces made of primaries and a tone
 * curve (`color/profiles.ts`), worked out without tables: sRGB's curve
 * undone, one 3 × 3 matrix on the light (sRGB's primaries to the PCS,
 * absolute colorimetric's white scaling, back through the space's
 * primaries), and the space's curve. Every space here has a D50 white
 * and a black of 0, so the intents and black point compensation give the
 * same matrix, as `colorTransform` works it out; unlike it, nothing is
 * clipped to 0–1, so colors outside the space keep going. The GPU engine
 * converts so; the 8-bit one bakes `colorTransform` into a table. Pure.
 */

export type RgbConversion = {
  /** Linear sRGB to the space's linear light. */
  matrix: Mat3;
  /** The space's curve: a gamma, or null for sRGB's. */
  gamma: number | null;
};

/** The profile's primaries as columns: its PCS for each pure light. */
function primaries(space: RgbSpaceId, intent: Intent): Mat3 {
  const toPcs = rgbProfile(space).toPcs(
    intent === 'absolute' ? 'relative' : intent,
  );
  const [r, g, b] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((light) => toPcs(light));
  return [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]];
}

export function rgbConversion(
  space: RgbSpaceId,
  intent: Intent,
): RgbConversion {
  const from = srgbProfile().spec.white;
  const to = RGB_SPACES[space].white;
  // Absolute colorimetric keeps the source's white (`colorTransform`).
  const white =
    intent === 'absolute'
      ? diagonal(from.map((w, i) => (w / D50[i]) * (D50[i] / to[i])))
      : diagonal([1, 1, 1]);
  const matrix = multiply(
    inverse(primaries(space, intent)),
    multiply(white, primaries('srgb', intent)),
  );
  const curve = RGB_SPACES[space].shaper?.curves[0];
  return { matrix, gamma: curve?.kind === 'gamma' ? 1 / curve.gamma : null };
}

/** sRGB's curve both ways and a gamma, odd round 0 (as the GPU's `linear_of`). */
const odd = (f: (v: number) => number) => (v: number) =>
  Math.sign(v) * f(Math.abs(v));
const linearOf = odd(toLinear);
const encodedOf = odd(toSrgb);

/** An sRGB color (0–1, any value) as the space's numbers. */
export function convertRgb(
  { matrix: m, gamma }: RgbConversion,
  [r, g, b]: readonly number[],
): number[] {
  const light = [linearOf(r), linearOf(g), linearOf(b)];
  return [0, 1, 2].map((row) => {
    const v =
      m[row * 3] * light[0] +
      m[row * 3 + 1] * light[1] +
      m[row * 3 + 2] * light[2];
    return gamma === null ? encodedOf(v) : Math.sign(v) * Math.abs(v) ** gamma;
  });
}
