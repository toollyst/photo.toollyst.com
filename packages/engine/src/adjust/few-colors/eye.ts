import { oklabOf } from '../../core/color/color-space';

/*
 * Colors as the eye tells them apart, for a picture in few of them: which of
 * a table is nearest, and how light each is. Pure.
 */

export type Rgb = readonly [number, number, number];

export const LINEAR = Float64Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Light back to 0–255. */
export const coded = (c: number) =>
  Math.round(
    255 *
      Math.min(
        1,
        Math.max(
          0,
          c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055,
        ),
      ),
  );

/** So much more a difference of hue counts than the same of light: a leaf keeps its green before a wall its shades. */
export const CHROMA = 2.5;

/** A 0–255 color by eye, into `out` at `at`. */
export const LAB = [0, 0, 0];

export function seen(
  r: number,
  g: number,
  b: number,
  out: Float64Array,
  at: number,
) {
  oklabOf(LINEAR[r], LINEAR[g], LINEAR[b], LAB);
  out[at] = LAB[0];
  out[at + 1] = LAB[1] * CHROMA;
  out[at + 2] = LAB[2] * CHROMA;
}

export const SEE_THROUGH = 128;

export const lightOf = ([r, g, b]: Rgb) => {
  const lab = new Float64Array(3);
  seen(r, g, b, lab, 0);
  return lab[0];
};

/** The nearest of `centers` to a color, or −1 when one of `fixed` is nearer. */
export function nearestIn(
  lab: Float64Array,
  at: number,
  fixed: Float64Array,
  centers: Float64Array,
): number {
  let best = Number.POSITIVE_INFINITY;
  let near = -1;
  const [l, a, b] = [lab[at], lab[at + 1], lab[at + 2]];
  for (let j = 0; j < centers.length; j += 3) {
    const d =
      (centers[j] - l) ** 2 +
      (centers[j + 1] - a) ** 2 +
      (centers[j + 2] - b) ** 2;
    if (d < best) {
      best = d;
      near = j / 3;
    }
  }
  for (let j = 0; j < fixed.length; j += 3) {
    const d =
      (fixed[j] - l) ** 2 + (fixed[j + 1] - a) ** 2 + (fixed[j + 2] - b) ** 2;
    if (d <= best) {
      best = d;
      near = -1;
    }
  }
  return near;
}
