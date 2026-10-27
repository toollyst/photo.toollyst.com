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
 * The vertical pass (`boxPass`) for columns `columnFrom` to `columnTo`,
 * all their rows: each column's arithmetic is that of the whole picture's
 * (its running sum begun at row 0), so columns can be blurred apart, in
 * any pieces, and come out the same to the bit.
 */
export function boxDownColumns(
  source: Values,
  target: Values,
  width: number,
  height: number,
  radius: number,
  channels: number,
  columnFrom: number,
  columnTo: number,
) {
  const span = width * channels;
  const start = columnFrom * channels;
  const end = columnTo * channels;
  const sums = new Float64Array(end - start);
  const scale = 1 / (radius * 2 + 1);
  for (let at = start; at < end; at++) {
    sums[at - start] = source[at] * (radius + 1);
  }
  // Past the last row, the window holds the last row again and again.
  const inside = Math.min(radius, height - 1);
  for (let i = 1; i <= inside; i++) {
    const next = i * span;
    for (let at = start; at < end; at++) sums[at - start] += source[next + at];
  }
  if (radius > inside) {
    const last = (height - 1) * span;
    const times = radius - inside;
    for (let at = start; at < end; at++) {
      sums[at - start] += source[last + at] * times;
    }
  }
  for (let i = 0; i < height; i++) {
    const out = i * span;
    const add = Math.min(i + radius + 1, height - 1) * span;
    const drop = Math.max(i - radius, 0) * span;
    for (let at = start; at < end; at++) {
      target[out + at] = sums[at - start] * scale;
      sums[at - start] += source[add + at] - source[drop + at];
    }
  }
}

/**
 * The horizontal pass (`boxPass`) for rows `rowFrom` to `rowTo`: each row
 * on its own, so rows can be blurred apart and come out the same.
 */
export function boxAcross(
  from: Values,
  to: Values,
  width: number,
  radius: number,
  channels: number,
  rowFrom: number,
  rowTo: number,
) {
  const scale = 1 / (radius * 2 + 1);
  for (let line = rowFrom; line < rowTo; line++) {
    const start = line * width * channels;
    for (let channel = 0; channel < channels; channel++) {
      const base = start + channel;
      let sum = from[base] * (radius + 1);
      const inside = Math.min(radius, width - 1);
      for (let i = 1; i <= inside; i++) sum += from[base + i * channels];
      // Past the line's end, its last value (as `boxDownColumns`).
      sum += from[base + (width - 1) * channels] * (radius - inside);
      for (let i = 0; i < width; i++) {
        to[base + i * channels] = sum * scale;
        const add = Math.min(i + radius + 1, width - 1);
        const drop = Math.max(i - radius, 0);
        sum += from[base + add * channels] - from[base + drop * channels];
      }
    }
  }
}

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
  if (horizontal) boxAcross(from, to, width, radius, channels, 0, height);
  else boxDownColumns(from, to, width, height, radius, channels, 0, width);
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
