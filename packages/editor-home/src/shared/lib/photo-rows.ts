/*
 * Photos in rows that fill the width: each row as high as its photos make
 * it, every photo whole at its own shape, read left to right. So an order
 * reads as one, a range is a run of neighbours, and the arrows go where
 * they point. Numbers only: thousands are laid out in a few milliseconds.
 */

/** The narrowest and the widest shape a card takes, over its height: a strip or a panorama still reads as one. */
const NARROWEST = 0.45;
const WIDEST = 3.2;

export type PhotoRows = {
  /** Where each row starts, among the photos; one more than there are rows. */
  starts: number[];
  /** Where each row is, from the top; one more, the height of them all. */
  tops: number[];
  heights: number[];
  /** Where each photo is from the left, and how wide. */
  lefts: number[];
  widths: number[];
};

const shapeOf = (aspect: number) =>
  aspect > 0 && Number.isFinite(aspect)
    ? Math.min(WIDEST, Math.max(NARROWEST, aspect))
    : 1;

/**
 * Photos of these shapes (width over height) in rows of `width`, about
 * `height` high, `gap` apart both ways.
 */
export function photoRows(
  aspects: readonly number[],
  { width, height, gap }: { width: number; height: number; gap: number },
): PhotoRows {
  const rows: PhotoRows = {
    starts: [0],
    tops: [0],
    heights: [],
    lefts: [],
    widths: [],
  };
  if (width <= 0 || !aspects.length) return rows;
  let start = 0;
  let sum = 0;
  let top = 0;
  /** Ends a row before `end`: as high as fills the width, or as asked. */
  const close = (end: number, fills: boolean) => {
    const across = width - gap * (end - start - 1);
    const high = fills ? across / sum : Math.min(height, across / sum);
    let left = 0;
    for (let i = start; i < end; i++) {
      const wide = shapeOf(aspects[i]) * high;
      rows.lefts.push(left);
      rows.widths.push(wide);
      left += wide + gap;
    }
    rows.heights.push(high);
    top += high + gap;
    rows.tops.push(top);
    rows.starts.push(end);
    start = end;
    sum = 0;
  };
  for (let i = 0; i < aspects.length; i++) {
    const shape = shapeOf(aspects[i]);
    const without = i > start ? (width - gap * (i - start - 1)) / sum : 0;
    const within = (width - gap * (i - start)) / (sum + shape);
    // Full with this one: it stays in the row nearer the height asked for.
    if (within <= height) {
      if (without && without / height < height / within) {
        close(i, true);
        sum = shape;
        // Wide enough to fill a row by itself.
        if (width / shape <= height) close(i + 1, true);
      } else {
        sum += shape;
        close(i + 1, true);
      }
    } else sum += shape;
  }
  // The last row isn't stretched: a few photos stay the size of the rest.
  if (start < aspects.length) close(aspects.length, false);
  // Nothing below the last row.
  rows.tops[rows.tops.length - 1] -= gap;
  return rows;
}

/** The row that has the photo at `index`. */
export const rowOf = ({ starts }: PhotoRows, index: number) =>
  lastAtMost(starts, index, starts.length - 2);

/** The last of `values` (rising) at most `value`, among the first `last` + 1. */
function lastAtMost(values: readonly number[], value: number, last: number) {
  let low = 0;
  let high = Math.max(0, last);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (values[middle] <= value) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The rows any of which is between two heights: the first, and one past the last. */
export function rowsBetween(
  { tops, heights }: PhotoRows,
  from: number,
  to: number,
): [number, number] {
  if (!heights.length) return [0, 0];
  const first = lastAtMost(tops, from, heights.length - 1);
  const last = lastAtMost(tops, to, heights.length - 1);
  return [first, last + 1];
}

/**
 * The photo an arrow goes to from the one at `index`: the next in the
 * order, or the one over or under its middle. The same one at an end.
 */
export function stepTo(
  rows: PhotoRows,
  index: number,
  way: 'left' | 'right' | 'up' | 'down',
): number {
  const count = rows.lefts.length;
  if (way === 'left') return Math.max(0, index - 1);
  if (way === 'right') return Math.min(count - 1, index + 1);
  const row = rowOf(rows, index) + (way === 'up' ? -1 : 1);
  if (row < 0 || row >= rows.heights.length) return index;
  const middle = rows.lefts[index] + rows.widths[index] / 2;
  let nearest = rows.starts[row];
  let least = Number.POSITIVE_INFINITY;
  for (let i = rows.starts[row]; i < rows.starts[row + 1]; i++) {
    const away = Math.abs(rows.lefts[i] + rows.widths[i] / 2 - middle);
    if (away < least) {
      least = away;
      nearest = i;
    }
  }
  return nearest;
}
