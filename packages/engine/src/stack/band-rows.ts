import type { Taps } from '../core/resample-filter';
import { apply, type Warp } from './align';
import { expandedFrom } from './pyramid';

/*
 * What the GPU engine's merge (`layers/stack/gpu.ts`, its passes in
 * `render/gpu/bands.ts`) is told row by row, and the rows of its inputs
 * a band of output rows reads. A warp is worked out per row here, in
 * doubles, exactly as `warpRows` decides it: where each row is covered
 * (the pixels whose place in the moving picture is inside it, the same
 * test on the same numbers) and where the row starts, split into whole
 * pixels and a fraction, so the GPU's floats need only carry what is
 * left along the row (a fraction plus a small slope times x) and land
 * within a millionth of a pixel of the doubles. The rows a band reads
 * hold a row more each way than the doubles say, so a float that rounds
 * across a row never reads past them. Pure.
 */

/** Floats a row of a warp table holds: covered from, to; whole x, y; fraction x, y; slope x, y. */
export const ROW_FLOATS = 8;

/** Rows `top` to `bottom` (inclusive) of an input. */
export type RowSpan = [number, number];

/**
 * The rows of a shot of another size (`source` rows tall) that its rows
 * `span` sized read, by its taps down (`filterTaps`), each held to the
 * shot as sizing holds it.
 */
export function sizedRows(down: Taps, source: number, span: RowSpan): RowSpan {
  const last = source - 1;
  let first = last;
  let end = 0;
  for (let y = span[0]; y <= span[1]; y++) {
    const start = down.start[y];
    first = Math.min(first, Math.max(0, Math.min(last, start)));
    end = Math.max(end, Math.max(0, Math.min(last, start + down.count - 1)));
  }
  return [first, end];
}

/** The most bytes a pile of the whole picture on the GPU holds at once (`render/gpu/bands.ts`): it is made a band at a time. */
export const PILE_BYTES = 1 << 28;

/**
 * The first `x` of `0`–`count` where `test` holds; `test` must be false
 * then true along x (`count` when it never holds).
 */
function firstWhere(count: number, test: (x: number) => boolean): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (test(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/**
 * The x of `0`–`width` where `value(x)` (rounded arithmetic that only
 * goes one way along x: up when `rising`, else down) is within `least`–
 * `most`: from, to.
 */
function within(
  width: number,
  value: (x: number) => number,
  rising: boolean,
  least: number,
  most: number,
): [number, number] {
  return rising
    ? [
        firstWhere(width, (x) => value(x) >= least),
        firstWhere(width, (x) => value(x) > most),
      ]
    : [
        firstWhere(width, (x) => value(x) <= most),
        firstWhere(width, (x) => value(x) < least),
      ];
}

/**
 * Each row of a `width` × `height` picture warped by `warp` (null: as it
 * is, covered everywhere), `ROW_FLOATS` a row from `at` in `out`: the x
 * it covers from and to (`warpRows`'s test: the place inside the
 * picture), the place of its pixel 0 as whole pixels and a fraction, and
 * how far the place moves along the row past one pixel a pixel (x) and
 * down (y). The place of pixel x is then (whole x + x + (fraction x +
 * slope x · x), whole y + (fraction y + slope y · x)).
 */
export function warpTable(
  warp: Warp | null,
  width: number,
  height: number,
  out = new Float32Array(height * ROW_FLOATS),
  at = 0,
): Float32Array {
  for (let y = 0; y < height; y++) {
    const o = at + y * ROW_FLOATS;
    if (!warp) {
      out.set([0, width, 0, y, 0, 0, 0, 0], o);
      continue;
    }
    // `apply`'s sums are rounded, and rounding keeps their order along
    // x, so each test holds over one run of x.
    const across = within(
      width,
      (x) => apply(warp, x, y)[0],
      warp[0] >= 0,
      0,
      width - 1,
    );
    const down = within(
      width,
      (x) => apply(warp, x, y)[1],
      warp[1] >= 0,
      0,
      height - 1,
    );
    const from = Math.max(across[0], down[0]);
    const to = Math.min(across[1], down[1]);
    const startX = warp[2] * y + warp[4];
    const startY = warp[3] * y + warp[5];
    const wholeX = Math.floor(startX);
    const wholeY = Math.floor(startY);
    out.set(
      [
        from < to ? from : 0,
        from < to ? to : 0,
        wholeX,
        wholeY,
        startX - wholeX,
        startY - wholeY,
        warp[0] - 1,
        warp[1],
      ],
      o,
    );
  }
  return out;
}

/**
 * The rows of the moving picture (`height` tall) that rows `from` to `to`
 * of it warped read, by `table`'s rows from `at`: the rows round every
 * covered pixel's place, a row more each way for the GPU's rounding
 * (`[0, 0]` when none is covered).
 */
export function warpRead(
  table: Float32Array,
  at: number,
  height: number,
  from: number,
  to: number,
): RowSpan {
  let least = Number.POSITIVE_INFINITY;
  let most = Number.NEGATIVE_INFINITY;
  for (let y = from; y < to; y++) {
    const o = at + y * ROW_FLOATS;
    const start = table[o];
    const end = table[o + 1];
    if (start >= end) continue;
    // The place moves one way along the row: its ends say how far.
    for (const x of [start, end - 1]) {
      const row = table[o + 3] + Math.floor(table[o + 5] + table[o + 7] * x);
      least = Math.min(least, row);
      most = Math.max(most, row);
    }
  }
  if (least > most) return [0, 0];
  return [
    Math.max(0, Math.min(height - 1, least - 1)),
    Math.max(0, Math.min(height - 1, most + 2)),
  ];
}

/** Rows `from` to `to` of a `height`-tall input read as they are. */
export const sameRows = (from: number, to: number): RowSpan => [from, to - 1];

/** Rows `from` to `to` of a `height`-tall input and `reach` round them, as far as it goes. */
export const rowsAround = (
  height: number,
  reach: number,
  from: number,
  to: number,
): RowSpan => [Math.max(0, from - reach), Math.min(height - 1, to - 1 + reach)];

/** The rows of a level `height` tall that rows `from` to `to` of it halved read (`reduceRows`'s). */
export const halvedRows = (
  height: number,
  from: number,
  to: number,
): RowSpan => [
  Math.min(height - 1, Math.max(0, from * 2 - 2)),
  Math.min(height - 1, Math.max(0, (to - 1) * 2 + 2)),
];

/**
 * The rows of a level `height` tall that rows `from` to `to` of it
 * enlarged to `tall` read (`expandedFrom`'s), a row more each way for the
 * GPU's rounding.
 */
export function enlargedRows(
  height: number,
  tall: number,
  from: number,
  to: number,
): RowSpan {
  const [top, bottom] = expandedFrom(height, tall, from, to);
  return [Math.max(0, top - 1), Math.min(height - 1, bottom + 1)];
}
