/*
 * Where Nikon's numbered focus points are. A camera that focuses through its
 * viewfinder, or on its sensor by phase, writes which of its points it used
 * and not where they are, so their places are kept here for the cameras
 * whose layout is known. Measured by the Focus-Points project
 * (github.com/musselwhizzle/Focus-Points, Apache License 2.0).
 */

export type NikonPoint = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type Layout = {
  /** How far right of the middle the columns after the middle one are; the ones before mirror them. */
  columns: readonly number[];
  /** How far above the middle the rows are, the nearest first, in the columns near the middle and in those past them. */
  rows: readonly [near: readonly number[], far: readonly number[]];
  /** How many columns each way from the middle count as near it. */
  near: number;
  /** How many columns each way have the outermost row too. */
  full: number;
  /** A point's size. */
  size: readonly [width: number, height: number];
};

/** Points by how many there are: the columns in the order they are numbered, counted from the middle one. */
const ORDER: Record<number, readonly number[]> = {
  39: [0, 1, -1, 2, 3, 4, 5, -2, -3, -4, -5],
  51: [0, 1, -1, 2, 3, 4, 5, -2, -3, -4, -5],
  81: [0, 1, -1, 2, -2, 3, -3, 4, -4],
  105: [0, 1, 2, -1, -2, 3, 4, 5, 6, 7, -3, -4, -5, -6, -7],
  153: [0, 1, 2, -1, -2, 3, 4, 5, 6, 7, 8, -3, -4, -5, -6, -7, -8],
};

const of51 = (
  columns: readonly number[],
  rows: Layout['rows'],
  size: Layout['size'],
): Layout => ({ columns, rows, size, near: 1, full: 4 });
const of39 = (
  columns: readonly number[],
  rows: Layout['rows'],
  size: Layout['size'],
): Layout => ({ columns, rows, size, near: 1, full: 1 });
const of153 = (
  columns: readonly number[],
  rows: Layout['rows'],
  size: Layout['size'],
): Layout => ({ columns, rows, size, near: 5, full: 8 });

const STEP = 0.0885;
/** All mirrorless with 81 points, and the D780 off its viewfinder, fill the frame alike. */
const GRID: Layout = {
  columns: [STEP, 2 * STEP, 3 * STEP, 4 * STEP],
  rows: [
    [STEP, 2 * STEP, 3 * STEP, 4 * STEP],
    [STEP, 2 * STEP, 3 * STEP, 4 * STEP],
  ],
  near: 4,
  full: 4,
  size: [0.088, 0.088],
};

const LAYOUTS: readonly [model: RegExp, points: number, layout: Layout][] = [
  [
    /\bD300S?$/i,
    51,
    of51(
      [0.072, 0.15, 0.215, 0.281, 0.346],
      [
        [0.102, 0.204],
        [0.085, 0.171],
      ],
      [0.057, 0.066],
    ),
  ],
  [
    /\b(D3|D3S|D3X|D700)$/i,
    51,
    of51(
      [0.052, 0.108, 0.155, 0.202, 0.249],
      [
        [0.076, 0.152],
        [0.063, 0.127],
      ],
      [0.041, 0.049],
    ),
  ],
  [
    /\b(D4|D4S|D800|D800E|D810|D810A)$/i,
    51,
    of51(
      [0.054, 0.108, 0.155, 0.202, 0.249],
      [
        [0.075, 0.151],
        [0.065, 0.13],
      ],
      [0.041, 0.049],
    ),
  ],
  [
    /\bD7100$/i,
    51,
    of51(
      [0.07, 0.15, 0.215, 0.28, 0.345],
      [
        [0.104, 0.2],
        [0.086, 0.172],
      ],
      [0.055, 0.07],
    ),
  ],
  [
    /\bD7200$/i,
    51,
    of51(
      [0.081, 0.165, 0.237, 0.308, 0.38],
      [
        [0.119, 0.229],
        [0.1, 0.2],
      ],
      [0.062, 0.078],
    ),
  ],
  [
    /\b(D750|D780)$/i,
    51,
    of51(
      [0.047, 0.099, 0.141, 0.184, 0.226],
      [
        [0.067, 0.129],
        [0.055, 0.11],
      ],
      [0.031, 0.037],
    ),
  ],
  [
    /\bD7500$/i,
    51,
    of51(
      [0.069, 0.151, 0.215, 0.279, 0.343],
      [
        [0.095, 0.197],
        [0.086, 0.171],
      ],
      [0.052, 0.064],
    ),
  ],
  [
    /\b(D600|D610|DF)$/i,
    39,
    of39(
      [0.04, 0.08, 0.12, 0.16, 0.199],
      [
        [0.063, 0.125],
        [0.076, 0.125],
      ],
      [0.027, 0.04],
    ),
  ],
  [
    /\b(D7000|D5[2-6]00)$/i,
    39,
    of39(
      [0.06, 0.121, 0.182, 0.242, 0.303],
      [
        [0.097, 0.194],
        [0.116, 0.194],
      ],
      [0.042, 0.063],
    ),
  ],
  [
    /\bD5$/i,
    153,
    of153(
      [0.026, 0.053, 0.113, 0.139, 0.166, 0.226, 0.252, 0.278],
      [
        [0.038, 0.077, 0.115, 0.154],
        [0.036, 0.071, 0.107, 0.143],
      ],
      [0.019, 0.026],
    ),
  ],
  [
    /\bD500$/i,
    153,
    of153(
      [0.04, 0.079, 0.173, 0.212, 0.252, 0.347, 0.385, 0.424],
      [
        [0.057, 0.115, 0.172, 0.229],
        [0.053, 0.105, 0.158, 0.21],
      ],
      [0.031, 0.043],
    ),
  ],
  [
    /\bD850$/i,
    153,
    of153(
      [0.026, 0.052, 0.113, 0.139, 0.165, 0.226, 0.251, 0.277],
      [
        [0.037, 0.075, 0.112, 0.15],
        [0.035, 0.069, 0.104, 0.139],
      ],
      [0.019, 0.026],
    ),
  ],
  [
    /\bD6$/i,
    105,
    {
      columns: [0.035, 0.071, 0.131, 0.168, 0.204, 0.24, 0.276],
      rows: [
        [0.053, 0.106, 0.158],
        [0.053, 0.106, 0.158],
      ],
      near: 7,
      full: 7,
      size: [0.025, 0.037],
    },
  ],
];

const cache = new Map<string, readonly NikonPoint[] | null>();

/** The points of a camera by their numbers, from 1 at the start; null when its layout isn't known. */
export function nikonPoints(
  model: string,
  count: number,
): readonly NikonPoint[] | null {
  const key = `${model}|${count}`;
  let points = cache.get(key);
  if (points === undefined) {
    const layout =
      count === 81
        ? GRID
        : LAYOUTS.find(([is, has]) => has === count && is.test(model))?.[2];
    points = layout ? numbered(count, layout) : null;
    cache.set(key, points);
  }
  return points;
}

/** Column after column: its middle one, those over it going up, those under it going down. */
function numbered(count: number, layout: Layout): NikonPoint[] {
  const [width, height] = layout.size;
  return ORDER[count].flatMap((column) => {
    const past = Math.abs(column);
    const x = 0.5 + Math.sign(column) * (past ? layout.columns[past - 1] : 0);
    const all = layout.rows[past <= layout.near ? 0 : 1];
    const rows = past <= layout.full ? all : all.slice(0, -1);
    return [0, ...rows.map((up) => -up), ...rows].map((down) => ({
      x,
      y: 0.5 + down,
      width,
      height,
    }));
  });
}
