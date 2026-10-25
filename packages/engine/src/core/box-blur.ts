/*
 * A Gaussian-like blur as three box blurs, on interleaved bytes: RGBA
 * pixels (the blur layer, masks) or one channel (a layer style's alpha), or
 * on floats where the precision matters (the skin's low band, the guided
 * filter's means). Plain arithmetic, no canvas.
 */

/** Widths of three box blurs that together approximate a Gaussian with `sigma`. */
export function boxSizesFor(sigma: number): number[] {
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let lower = Math.floor(ideal);
  if (lower % 2 === 0) lower--;
  const upper = lower + 2;
  const m = Math.round(
    (12 * sigma * sigma - 3 * lower * lower - 12 * lower - 9) /
      (-4 * lower - 4),
  );
  return [0, 1, 2].map((i) => (i < m ? lower : upper));
}

type Values = Uint8ClampedArray | Float32Array;

/**
 * The vertical pass (`boxPass`) for rows `from` to `to` of a `width` ×
 * `height` picture, a row at a time: `source` holds its rows from
 * `sourceTop` (the rows round them, as far as the picture goes), `target`
 * those rows. Each column's running sum is kept in `sums`, begun at row 0,
 * so the rows can come a band at a time, top to bottom, each the same as
 * the whole picture's.
 */
export function boxDown(
  source: Values,
  sourceTop: number,
  target: Values,
  width: number,
  height: number,
  radius: number,
  channels: number,
  sums: Float64Array,
  from: number,
  to: number,
) {
  const span = width * channels;
  const scale = 1 / (radius * 2 + 1);
  const row = (y: number) => (y - sourceTop) * span;
  if (from === 0) {
    const first = row(0);
    for (let at = 0; at < span; at++) {
      sums[at] = source[first + at] * (radius + 1);
    }
    for (let i = 1; i <= radius; i++) {
      const next = row(Math.min(i, height - 1));
      for (let at = 0; at < span; at++) sums[at] += source[next + at];
    }
  }
  for (let i = from; i < to; i++) {
    const out = (i - from) * span;
    const add = row(Math.min(i + radius + 1, height - 1));
    const drop = row(Math.max(i - radius, 0));
    for (let at = 0; at < span; at++) {
      target[out + at] = sums[at] * scale;
      sums[at] += source[add + at] - source[drop + at];
    }
  }
}

/** The rows `boxDown` reads for rows `from` to `to` of a `height`-tall picture. */
export const boxDownFrom = (
  radius: number,
  height: number,
  from: number,
  to: number,
): [number, number] => [
  Math.max(0, from - radius),
  Math.min(height - 1, to + radius),
];

/** One horizontal or vertical box blur pass, edges clamped. */
function boxPass(
  from: Values,
  to: Values,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
  channels: number,
) {
  if (!horizontal) {
    const sums = new Float64Array(width * channels);
    boxDown(from, 0, to, width, height, radius, channels, sums, 0, height);
    return;
  }
  const scale = 1 / (radius * 2 + 1);
  for (let line = 0; line < height; line++) {
    const start = line * width * channels;
    for (let channel = 0; channel < channels; channel++) {
      const base = start + channel;
      let sum = from[base] * (radius + 1);
      for (let i = 1; i <= radius; i++) {
        sum += from[base + Math.min(i, width - 1) * channels];
      }
      for (let i = 0; i < width; i++) {
        to[base + i * channels] = sum * scale;
        const add = Math.min(i + radius + 1, width - 1);
        const drop = Math.max(i - radius, 0);
        sum += from[base + add * channels] - from[base + drop * channels];
      }
    }
  }
}

/** The horizontal pass (`boxPass`) on `rows` whole rows of a `width` wide picture. */
export function boxAcross(
  from: Values,
  to: Values,
  width: number,
  rows: number,
  radius: number,
  channels: number,
) {
  boxPass(from, to, width, rows, radius, true, channels);
}

/** The radii of the box blurs `boxBlur` blurs with, across then down each. */
export const boxRadii = (sigma: number) =>
  sigma < 0.3
    ? []
    : boxSizesFor(sigma).map((size) => Math.max(0, (size - 1) / 2));

/**
 * Blurs `data` (`channels` bytes a pixel, `width` × `height`) in place,
 * like a Gaussian with `sigma` pixels. Below 0.3 it is left as it is.
 */
export function boxBlur(
  data: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  sigma: number,
  channels = 4,
): void {
  if (sigma < 0.3) return;
  const buffer =
    data instanceof Float32Array
      ? new Float32Array(data.length)
      : new Uint8ClampedArray(data.length);
  for (const r of boxRadii(sigma)) {
    boxPass(data, buffer, width, height, r, true, channels);
    boxPass(buffer, data, width, height, r, false, channels);
  }
}

/**
 * Each value becomes the mean of the box `radius` pixels round it (edges
 * clamped), on `data` with `channels` floats a pixel, in place.
 */
export function boxMean(
  data: Float32Array,
  width: number,
  height: number,
  radius: number,
  channels = 1,
): void {
  if (radius < 1) return;
  const buffer = new Float32Array(data.length);
  boxPass(data, buffer, width, height, radius, true, channels);
  boxPass(buffer, data, width, height, radius, false, channels);
}
