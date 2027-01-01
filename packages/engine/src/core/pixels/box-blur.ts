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
    // Past the last row, the window holds the last row again and again:
    // added once for each, so a radius past the picture costs no more.
    const inside = Math.min(radius, height - 1);
    for (let i = 1; i <= inside; i++) {
      const next = row(i);
      for (let at = 0; at < span; at++) sums[at] += source[next + at];
    }
    if (radius > inside) {
      const last = row(height - 1);
      const times = radius - inside;
      for (let at = 0; at < span; at++) sums[at] += source[last + at] * times;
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
      const inside = Math.min(radius, width - 1);
      for (let i = 1; i <= inside; i++) sum += from[base + i * channels];
      // Past the line's end, its last value (as `boxDown`).
      sum += from[base + (width - 1) * channels] * (radius - inside);
      const last = base + (width - 1) * channels;
      // Where the window is past neither end, nothing is asked of them.
      const middle = Math.min(width, radius);
      const end = Math.max(middle, width - radius - 1);
      const ahead = (radius + 1) * channels;
      const behind = radius * channels;
      let at = base;
      for (let i = 0; i < middle; i++, at += channels) {
        to[at] = sum * scale;
        sum += from[Math.min(at + ahead, last)] - from[base];
      }
      for (let i = middle; i < end; i++, at += channels) {
        to[at] = sum * scale;
        sum += from[at + ahead] - from[at - behind];
      }
      for (let i = end; i < width; i++, at += channels) {
        to[at] = sum * scale;
        sum += from[last] - from[at - behind];
      }
    }
  }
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

/** The rows and columns of RGBA pixels that hold anything but clear ones; null when none does. */
function drawnIn(data: Uint8ClampedArray, width: number, height: number) {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height);
  let top = 0;
  while (top < pixels.length && !pixels[top]) top++;
  if (top === pixels.length) return null;
  let end = pixels.length - 1;
  while (!pixels[end]) end--;
  const from = Math.floor(top / width);
  const to = Math.floor(end / width) + 1;
  let left = width;
  let right = 0;
  for (let y = from; y < to; y++) {
    const row = y * width;
    let x = 0;
    while (x < left && !pixels[row + x]) x++;
    left = x;
    x = width;
    while (x > right && !pixels[row + x - 1]) x--;
    right = x;
  }
  return { left, top: from, right, bottom: to };
}

/**
 * `boxBlur` of RGBA pixels most of which are clear (a mask of a small part
 * of a large photo): the same, worked out only as far round what is drawn
 * as the blur carries it. Returns the box it changed; null when nothing is
 * drawn.
 */
export function boxBlurDrawn(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
): { x: number; y: number; width: number; height: number } | null {
  const drawn = drawnIn(data, width, height);
  if (!drawn) return null;
  // As far as the three carry, and a clear pixel for what lies past the box.
  const by = boxRadii(sigma).reduce((sum, radius) => sum + radius, 0) + 1;
  const x = Math.max(0, drawn.left - by);
  const y = Math.max(0, drawn.top - by);
  const wide = Math.min(width, drawn.right + by) - x;
  const high = Math.min(height, drawn.bottom + by) - y;
  const box = { x, y, width: wide, height: high };
  if (wide === width) {
    boxBlur(
      data.subarray(y * width * 4, (y + high) * width * 4),
      width,
      high,
      sigma,
    );
    return box;
  }
  const part = new Uint8ClampedArray(wide * high * 4);
  for (let row = 0; row < high; row++) {
    const at = ((y + row) * width + x) * 4;
    part.set(data.subarray(at, at + wide * 4), row * wide * 4);
  }
  boxBlur(part, wide, high, sigma);
  for (let row = 0; row < high; row++) {
    data.set(
      part.subarray(row * wide * 4, (row + 1) * wide * 4),
      ((y + row) * width + x) * 4,
    );
  }
  return box;
}
