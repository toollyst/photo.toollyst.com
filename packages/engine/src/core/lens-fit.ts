import { solve } from '../stack/homography';
import { curveFunction } from './color/curve';
import { type LensShot, turned } from './lens-database';
import { LENS_TERMS, type LensProfile } from './lens-profile';

/*
 * A lens profile drawn through what was measured of a lens at a number of
 * radii: the tables a camera writes into its RAW files, and the warps of a
 * DNG. Every radius is in the picture's half diagonals from the lens's
 * middle, as a profile's are. Pure.
 */

/** Values at radii, nearest the middle first. */
export type AtRadii = readonly (readonly [radius: number, value: number])[];

/** What was measured of a lens; what wasn't is left as it is. */
export type LensMeasured = {
  name: string;
  /** A radius in the corrected picture, and the one in the photo it is read from. */
  bend?: AtRadii;
  /** A radius in the photo, and the red's (the blue's) there against the green's. */
  red?: AtRadii;
  blue?: AtRadii;
  /** A radius in the photo, and how much of the light came there. */
  light?: AtRadii;
  middle?: [number, number];
  lean?: [number, number];
};

/** `lens` as it is on a picture whose half diagonal is `times` what its radii are counted in, turned upright. */
export function measuredOn(
  lens: LensMeasured,
  times: number,
  turn: LensShot['turn'] = 0,
): LensMeasured {
  const radii = (table: AtRadii) =>
    table.map(([radius, value]) => [radius * times, value] as const);
  const { name, bend, red, blue, light, middle, lean } = lens;
  const way = ([x, y]: readonly [number, number], by: number) =>
    turned([x * by, y * by], turn);
  return {
    name,
    ...(bend
      ? { bend: bend.map(([r, photo]) => [r * times, photo * times] as const) }
      : {}),
    ...(red ? { red: radii(red) } : {}),
    ...(blue ? { blue: radii(blue) } : {}),
    ...(light ? { light: radii(light) } : {}),
    ...(middle ? { middle: way(middle, times) } : {}),
    ...(lean ? { lean: way(lean, 1 / times) } : {}),
  };
}

/** How far a profile is from what it was drawn through, at the most: half diagonals, and of the light. */
export type LensMissed = { bend: number; fringes: number; light: number };

/** As far out as a profile is asked about: a corner, and a little past it where a lens pinched. */
const OUT = 1.06;
/** Places between the middle and there that a table is read at. */
const STEPS = 96;

/**
 * A table read evenly as far out as a picture goes, smooth between its
 * places and straight on past them.
 */
export function everyRadius(table: AtRadii): AtRadii {
  const values = table.map(([, value]) => value);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const smooth = curveFunction(
    table.flatMap(([radius, value]) => [radius, (value - low) / span]),
  );
  const [first, second] = table;
  const [before, last] = table.slice(-2);
  const past = (from: typeof first, to: typeof first, radius: number) =>
    to[1] + ((to[1] - from[1]) / (to[0] - from[0] || 1)) * (radius - to[0]);
  return Array.from({ length: STEPS }, (_, i) => {
    const radius = (OUT * (i + 1)) / STEPS;
    return [
      radius,
      radius > last[0]
        ? past(before, last, radius)
        : radius < first[0]
          ? past(second, first, radius)
          : low + span * smooth(radius),
    ] as const;
  });
}

/** The numbers that come nearest to `values` as a sum of `terms`, and how far off the farthest is. */
function nearest(
  rows: readonly number[][],
  values: readonly number[],
): { numbers: number[]; off: number } | null {
  const n = rows[0]?.length ?? 0;
  if (rows.length < n || !n) return null;
  const left = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const right = new Array<number>(n).fill(0);
  rows.forEach((row, k) => {
    for (let i = 0; i < n; i++) {
      right[i] += row[i] * values[k];
      for (let j = 0; j < n; j++) left[i][j] += row[i] * row[j];
    }
  });
  const numbers = solve(left, right);
  if (!numbers?.every(Number.isFinite)) return null;
  let off = 0;
  rows.forEach((row, k) => {
    const made = row.reduce((sum, term, i) => sum + term * numbers[i], 0);
    off = Math.max(off, Math.abs(made - values[k]));
  });
  return { numbers, off };
}

const powers = (radius: number, from: number, many: number, step = 1) =>
  Array.from({ length: many }, (_, i) => radius ** (from + i * step));

/** A color's radius against the green's: v + c·ρ + b·ρ² + …, and how far off it puts the color. */
function fringe(table: AtRadii | undefined) {
  if (!table) return { numbers: [1, 0, 0], off: 0 };
  return nearest(
    table.map(([r]) => powers(r, 1, LENS_TERMS.fringes)),
    table.map(([r, times]) => r * times),
  );
}

/**
 * The profile nearest to what was measured; null when no profile is near.
 * A warp that makes the whole picture larger or smaller besides is taken
 * without that: the picture's middle stays the size it is.
 */
export function fitLens(
  lens: LensMeasured,
): { profile: LensProfile; missed: LensMissed } | null {
  const { bend, light } = lens;
  const bent = bend
    ? nearest(
        bend.map(([r]) => powers(r, 1, LENS_TERMS.distortion + 1)),
        bend.map(([, photo]) => photo),
      )
    : { numbers: [1, 0, 0, 0, 0], off: 0 };
  const red = fringe(lens.red);
  const blue = fringe(lens.blue);
  const shade = light
    ? nearest(
        light.map(([r]) => powers(r, 2, LENS_TERMS.vignetting, 2)),
        light.map(([, share]) => share - 1),
      )
    : { numbers: [0, 0, 0], off: 0 };
  if (!bent || !red || !blue || !shade || bent.numbers[0] <= 0.2) return null;
  const [size, ...terms] = bent.numbers;
  const lean = lens.lean?.map((n) => n / size ** 2) as
    | [number, number]
    | undefined;
  return {
    profile: {
      name: lens.name,
      distortion: terms.map((term, i) => term / size ** (i + 2)),
      red: red.numbers,
      blue: blue.numbers,
      vignetting: shade.numbers,
      ...(lens.middle?.some(Boolean) ? { middle: lens.middle } : {}),
      ...(lean?.some(Boolean) ? { lean } : {}),
    },
    missed: {
      bend: bent.off,
      fringes: Math.max(red.off, blue.off),
      light: shade.off,
    },
  };
}
