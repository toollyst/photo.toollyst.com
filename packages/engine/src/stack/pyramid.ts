/*
 * Image pyramids for merging photos (exposure fusion, focus stacking) and
 * for aligning them coarse to fine: each level half the size of the one
 * before, blurred with the 1-4-6-4-1 kernel; a Laplacian level is what a
 * level has that the next, enlarged, does not. Pure, on interleaved floats
 * with `channels` values a pixel.
 */

export type Layer = {
  width: number;
  height: number;
  channels: number;
  data: Float32Array;
};

const KERNEL = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];

/** The size a level halves to. */
export const halfOf = (side: number) => Math.max(1, Math.ceil(side / 2));

/**
 * Rows `from` to `to` of `image` (`width` × `height`, `channels` a pixel)
 * halved (`reduce`) into `out` (those rows of the half), from `data`'s
 * rows from `top` (the rows round them, as far as the picture goes).
 */
export function reduceRows(
  data: Float32Array,
  top: number,
  width: number,
  height: number,
  channels: number,
  from: number,
  to: number,
  out: Float32Array,
) {
  const w2 = halfOf(width);
  // The rows read: two each way of every other one.
  const r0 = Math.min(height - 1, Math.max(0, from * 2 - 2));
  const r1 = Math.min(height - 1, Math.max(0, (to - 1) * 2 + 2));
  if (channels === 1) {
    reduceGray(data, top, width, height, from, to, r0, r1, out);
    return;
  }
  // Across: blur each row, keep even columns.
  const across = new Float32Array(w2 * (r1 - r0 + 1) * channels);
  for (let y = r0; y <= r1; y++) {
    const row = (y - top) * width;
    for (let x2 = 0; x2 < w2; x2++) {
      const x = x2 * 2;
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = -2; k <= 2; k++) {
          const xx = Math.min(width - 1, Math.max(0, x + k));
          sum += data[(row + xx) * channels + c] * KERNEL[k + 2];
        }
        across[((y - r0) * w2 + x2) * channels + c] = sum;
      }
    }
  }
  for (let y2 = from; y2 < to; y2++) {
    const y = y2 * 2;
    for (let x2 = 0; x2 < w2; x2++) {
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = -2; k <= 2; k++) {
          const yy = Math.min(height - 1, Math.max(0, y + k));
          sum += across[((yy - r0) * w2 + x2) * channels + c] * KERNEL[k + 2];
        }
        out[((y2 - from) * w2 + x2) * channels + c] = sum;
      }
    }
  }
}

const [K0, K1, K2, K3, K4] = KERNEL;

/**
 * `reduceRows` of one value a pixel, rows `r0`–`r1` read: the same sums
 * in the same order, a pixel's five taps written out (the alignment's
 * pyramids, many photos at once).
 */
function reduceGray(
  data: Float32Array,
  top: number,
  width: number,
  height: number,
  from: number,
  to: number,
  r0: number,
  r1: number,
  out: Float32Array,
) {
  const w2 = halfOf(width);
  const last = width - 1;
  const across = new Float32Array(w2 * (r1 - r0 + 1));
  for (let y = r0; y <= r1; y++) {
    const row = (y - top) * width;
    const at = (y - r0) * w2;
    for (let x2 = 0; x2 < w2; x2++) {
      const x = x2 * 2;
      let sum = 0;
      sum += data[row + Math.max(0, x - 2)] * K0;
      sum += data[row + Math.max(0, x - 1)] * K1;
      sum += data[row + Math.min(last, x)] * K2;
      sum += data[row + Math.min(last, x + 1)] * K3;
      sum += data[row + Math.min(last, x + 2)] * K4;
      across[at + x2] = sum;
    }
  }
  const bottom = height - 1;
  for (let y2 = from; y2 < to; y2++) {
    const y = y2 * 2;
    const a = (Math.max(0, y - 2) - r0) * w2;
    const b = (Math.max(0, y - 1) - r0) * w2;
    const c = (Math.min(bottom, y) - r0) * w2;
    const d = (Math.min(bottom, y + 1) - r0) * w2;
    const e = (Math.min(bottom, y + 2) - r0) * w2;
    const at = (y2 - from) * w2;
    for (let x2 = 0; x2 < w2; x2++) {
      let sum = 0;
      sum += across[a + x2] * K0;
      sum += across[b + x2] * K1;
      sum += across[c + x2] * K2;
      sum += across[d + x2] * K3;
      sum += across[e + x2] * K4;
      out[at + x2] = sum;
    }
  }
}

/** Half the size: blurred, then every other pixel. */
export function reduce(image: Layer): Layer {
  const { width, height, channels, data } = image;
  const w2 = halfOf(width);
  const h2 = halfOf(height);
  const out = new Float32Array(w2 * h2 * channels);
  reduceRows(data, 0, width, height, channels, 0, h2, out);
  return { width: w2, height: h2, channels, data: out };
}

/** The rows of `image` (`height` tall) that rows `from` to `to` of it enlarged to `tall` read (`expandRows`). */
export function expandedFrom(
  height: number,
  tall: number,
  from: number,
  to: number,
): [number, number] {
  const sy = height / tall;
  const at = (y: number) =>
    Math.floor(Math.min(height - 1, Math.max(0, (y + 0.5) * sy - 0.5)));
  return [at(from), Math.min(height - 1, at(to - 1) + 1)];
}

/**
 * Rows `from` to `to` of `image` (`width` × `height`, `channels` a
 * pixel) enlarged to `wide` × `tall`, bilinear, into `out` (those rows),
 * from `data`'s rows from `top` (`expandedFrom` says which).
 */
export function expandRows(
  data: Float32Array,
  top: number,
  width: number,
  height: number,
  channels: number,
  wide: number,
  tall: number,
  from: number,
  to: number,
  out: Float32Array,
) {
  const sx = width / wide;
  const sy = height / tall;
  for (let y = from; y < to; y++) {
    const fy = Math.min(height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(height - 1, y0 + 1);
    const ty = fy - y0;
    const row0 = (y0 - top) * width;
    const row1 = (y1 - top) * width;
    for (let x = 0; x < wide; x++) {
      const fx = Math.min(width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(width - 1, x0 + 1);
      const tx = fx - x0;
      for (let c = 0; c < channels; c++) {
        const a = data[(row0 + x0) * channels + c];
        const b = data[(row0 + x1) * channels + c];
        const d = data[(row1 + x0) * channels + c];
        const e = data[(row1 + x1) * channels + c];
        const upper = a + (b - a) * tx;
        out[((y - from) * wide + x) * channels + c] =
          upper + (d + (e - d) * tx - upper) * ty;
      }
    }
  }
}

/** Back up to `width` × `height`, bilinear. */
export function expand(image: Layer, width: number, height: number): Layer {
  const { channels } = image;
  const out = new Float32Array(width * height * channels);
  expandRows(
    image.data,
    0,
    image.width,
    image.height,
    channels,
    width,
    height,
    0,
    height,
    out,
  );
  return { width, height, channels, data: out };
}

/** Levels down to about `smallest` pixels on the short side (at most `most`). */
export function levelsFor(
  width: number,
  height: number,
  smallest = 8,
  most = 10,
) {
  let levels = 1;
  let side = Math.min(width, height);
  while (side / 2 >= smallest && levels < most) {
    side /= 2;
    levels++;
  }
  return levels;
}

export function gaussianPyramid(image: Layer, levels: number): Layer[] {
  const out = [image];
  for (let i = 1; i < levels; i++) out.push(reduce(out[i - 1]));
  return out;
}

export function laplacianPyramid(image: Layer, levels: number): Layer[] {
  const gauss = gaussianPyramid(image, levels);
  return gauss.map((level, i) => {
    if (i === levels - 1) return level;
    const up = expand(gauss[i + 1], level.width, level.height);
    const data = new Float32Array(level.data.length);
    for (let k = 0; k < data.length; k++) data[k] = level.data[k] - up.data[k];
    return { ...level, data };
  });
}

/** The picture a Laplacian pyramid holds. */
export function collapse(pyramid: Layer[]): Layer {
  let image = pyramid[pyramid.length - 1];
  for (let i = pyramid.length - 2; i >= 0; i--) {
    const level = pyramid[i];
    const up = expand(image, level.width, level.height);
    const data = new Float32Array(level.data.length);
    for (let k = 0; k < data.length; k++) data[k] = level.data[k] + up.data[k];
    image = { ...level, data };
  }
  return image;
}
