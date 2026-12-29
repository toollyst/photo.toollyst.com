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
  const span = w2 * channels;
  const [k0, k1, k2] = KERNEL;
  // Across: blur each row, keep even columns.
  const across = new Float32Array(span * (r1 - r0 + 1));
  /** The columns whose five are all in the picture: from the second, up to this. */
  const inner = Math.max(1, Math.ceil((width - 2) / 2));
  const c1 = channels;
  const c2 = channels * 2;
  for (let y = r0; y <= r1; y++) {
    const row = (y - top) * width * channels;
    const put = (y - r0) * span;
    for (let x2 = 0; x2 < w2; x2++) {
      if (x2 >= 1 && x2 < inner) continue;
      const x = x2 * 2;
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = -2; k <= 2; k++) {
          const xx = Math.min(width - 1, Math.max(0, x + k));
          sum += data[row + xx * channels + c] * KERNEL[k + 2];
        }
        across[put + x2 * channels + c] = sum;
      }
    }
    for (let i = channels; i < inner * channels; i++) {
      const at = row + i * 2 - (i % channels);
      across[put + i] =
        data[at - c2] * k0 +
        data[at - c1] * k1 +
        data[at] * k2 +
        data[at + c1] * k1 +
        data[at + c2] * k0;
    }
  }
  const rowAt = (y: number) =>
    (Math.min(height - 1, Math.max(0, y)) - r0) * span;
  for (let y2 = from; y2 < to; y2++) {
    const y = y2 * 2;
    const a = rowAt(y - 2);
    const b = rowAt(y - 1);
    const d = rowAt(y);
    const e = rowAt(y + 1);
    const f = rowAt(y + 2);
    const put = (y2 - from) * span;
    for (let i = 0; i < span; i++) {
      out[put + i] =
        across[a + i] * k0 +
        across[b + i] * k1 +
        across[d + i] * k2 +
        across[e + i] * k1 +
        across[f + i] * k0;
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
  const span = wide * channels;
  // Where each column reads, the same for every row.
  const left = new Uint32Array(span);
  const right = new Uint32Array(span);
  const part = new Float64Array(span);
  for (let x = 0; x < wide; x++) {
    const fx = Math.min(width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
    const x0 = Math.floor(fx);
    const x1 = Math.min(width - 1, x0 + 1);
    for (let c = 0; c < channels; c++) {
      const at = x * channels + c;
      left[at] = x0 * channels + c;
      right[at] = x1 * channels + c;
      part[at] = fx - x0;
    }
  }
  // A row enlarged across, kept while the next ones read it too.
  const across = (y: number, row: Float64Array) => {
    const start = (y - top) * width * channels;
    for (let i = 0; i < span; i++) {
      const a = data[start + left[i]];
      row[i] = a + (data[start + right[i]] - a) * part[i];
    }
  };
  let upper = new Float64Array(span);
  let lower = new Float64Array(span);
  let inUpper = -1;
  let inLower = -1;
  for (let y = from; y < to; y++) {
    const fy = Math.min(height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(height - 1, y0 + 1);
    const ty = fy - y0;
    if (inUpper !== y0) {
      if (inLower === y0) {
        [upper, lower] = [lower, upper];
        [inUpper, inLower] = [inLower, inUpper];
      } else {
        across(y0, upper);
        inUpper = y0;
      }
    }
    if (inLower !== y1) {
      across(y1, lower);
      inLower = y1;
    }
    const put = (y - from) * span;
    for (let i = 0; i < span; i++) {
      out[put + i] = upper[i] + (lower[i] - upper[i]) * ty;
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
