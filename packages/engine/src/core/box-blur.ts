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

/** One horizontal or vertical box blur pass, edges clamped. */
function boxPass(
  from: Uint8ClampedArray | Float32Array,
  to: Uint8ClampedArray | Float32Array,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
  channels: number,
) {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const stride = horizontal ? channels : width * channels;
  const scale = 1 / (radius * 2 + 1);
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * width * channels : line * channels;
    for (let channel = 0; channel < channels; channel++) {
      const base = start + channel;
      let sum = from[base] * (radius + 1);
      for (let i = 1; i <= radius; i++) {
        sum += from[base + Math.min(i, length - 1) * stride];
      }
      for (let i = 0; i < length; i++) {
        to[base + i * stride] = sum * scale;
        const add = Math.min(i + radius + 1, length - 1);
        const drop = Math.max(i - radius, 0);
        sum += from[base + add * stride] - from[base + drop * stride];
      }
    }
  }
}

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
  for (const size of boxSizesFor(sigma)) {
    const r = Math.max(0, (size - 1) / 2);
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
