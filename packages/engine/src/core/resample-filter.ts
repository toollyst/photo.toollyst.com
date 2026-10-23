/*
 * Photoshop's Image Size resampling, as filters over pixels: Nearest
 * Neighbor, Bilinear, Bicubic (smooth gradients), Bicubic Smoother (for
 * enlarging), Bicubic Sharper (for reducing), and Preserve Details (for
 * enlarging: a sharp Lanczos filter with its edges' contrast kept, and its
 * Reduce Noise). Each pass is separable, in premultiplied light so clear
 * pixels don't darken edges; a reduction past half halves exactly first.
 * Pure: RGBA bytes in, RGBA bytes out; or floats (0–255) in and out,
 * nothing rounded and colors not clipped, for an exact reference.
 */

/** How pixels are made at a new size, Photoshop's names. */
export const RESAMPLE_METHODS = [
  'nearest',
  'bilinear',
  'bicubic',
  'bicubic-smoother',
  'bicubic-sharper',
  'preserve-details',
] as const;
export type ResampleMethod = (typeof RESAMPLE_METHODS)[number];

export type RgbaPixels = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
};

/** RGBA floats, 0–255, straight: a picture not rounded to bytes. */
export type RgbaFloats = { data: Float32Array; width: number; height: number };

type Raster = RgbaPixels | RgbaFloats;

/** An array like `data` (bytes or floats), `length` long. */
const like = <T extends Raster>(pixels: T, length: number): T['data'] =>
  pixels.data instanceof Float32Array
    ? new Float32Array(length)
    : new Uint8ClampedArray(length);

/** A filter: its weight at a distance (in source pixels at scale 1), and how far it reaches. */
type Kernel = { weight: (x: number) => number; support: number };

/** Mitchell–Netravali's family of cubics, by B and C. */
function cubic(b: number, c: number): Kernel {
  return {
    support: 2,
    weight: (t) => {
      const x = Math.abs(t);
      if (x < 1) {
        return (
          ((12 - 9 * b - 6 * c) * x ** 3 +
            (-18 + 12 * b + 6 * c) * x ** 2 +
            (6 - 2 * b)) /
          6
        );
      }
      if (x < 2) {
        return (
          ((-b - 6 * c) * x ** 3 +
            (6 * b + 30 * c) * x ** 2 +
            (-12 * b - 48 * c) * x +
            (8 * b + 24 * c)) /
          6
        );
      }
      return 0;
    },
  };
}

const sinc = (x: number) => {
  if (x === 0) return 1;
  const p = Math.PI * x;
  return Math.sin(p) / p;
};

const LANCZOS3: Kernel = {
  support: 3,
  weight: (x) => (Math.abs(x) < 3 ? sinc(x) * sinc(x / 3) : 0),
};

const KERNELS: Record<Exclude<ResampleMethod, 'nearest'>, Kernel> = {
  bilinear: {
    support: 1,
    weight: (x) => Math.max(0, 1 - Math.abs(x)),
  },
  // Catmull–Rom: Photoshop's Bicubic, smooth gradients.
  bicubic: cubic(0, 0.5),
  // Mitchell: softer, no ringing, for enlarging.
  'bicubic-smoother': cubic(1 / 3, 1 / 3),
  // A sharper cubic (C = 0.75) for reducing.
  'bicubic-sharper': cubic(0, 0.75),
  'preserve-details': LANCZOS3,
};

/** One axis's taps: for each output place, where the taps start and their weights. */
export type Taps = { start: Int32Array; count: number; weights: Float32Array };

/** The taps `method` reads `from` pixels with to make `to` (not Nearest Neighbor). */
export const filterTaps = (
  from: number,
  to: number,
  method: Exclude<ResampleMethod, 'nearest'>,
): Taps => tapsOf(from, to, KERNELS[method]);

/** Whether a picture `width` × `height` halves exactly once more on its way to `w` × `h`. */
export const halvesFirst = (
  width: number,
  height: number,
  w: number,
  h: number,
) => width >= w * 4 && height >= h * 4;

/**
 * How much Preserve Details pushes each pixel from its 3 × 3 binomial
 * blur: more than 0 sharpens, less softens.
 */
export function preserveAmount(enlarged: boolean, reduceNoise: number) {
  return (
    (enlarged ? 0.6 : 0.25) * (1 - reduceNoise / 100) -
    (reduceNoise / 100) * 0.5
  );
}

function tapsOf(from: number, to: number, kernel: Kernel): Taps {
  const scale = to / from;
  // A reduction widens the filter so every source pixel counts.
  const stretch = scale < 1 ? 1 / scale : 1;
  const reach = kernel.support * stretch;
  const count = Math.ceil(reach * 2) + 1;
  const start = new Int32Array(to);
  const weights = new Float32Array(to * count);
  for (let i = 0; i < to; i++) {
    const center = (i + 0.5) / scale - 0.5;
    const first = Math.floor(center - reach) + 1;
    start[i] = first;
    let sum = 0;
    for (let k = 0; k < count; k++) {
      const w = kernel.weight((first + k - center) / stretch);
      weights[i * count + k] = w;
      sum += w;
    }
    if (sum !== 0) {
      for (let k = 0; k < count; k++) weights[i * count + k] /= sum;
    }
  }
  return { start, count, weights };
}

/** Exactly half each way, each pixel the mean of four in premultiplied light (an odd edge kept). */
function halve<T extends Raster>(pixels: T): T {
  const { data, width, height } = pixels;
  const w = Math.max(1, Math.floor(width / 2));
  const h = Math.max(1, Math.floor(height / 2));
  const out = like(pixels, w * h * 4);
  const round = out instanceof Float32Array ? (v: number) => v : Math.round;
  for (let y = 0; y < h; y++) {
    const y0 = Math.min(height - 1, y * 2) * width;
    const y1 = Math.min(height - 1, y * 2 + 1) * width;
    for (let x = 0; x < w; x++) {
      const x0 = Math.min(width - 1, x * 2);
      const x1 = Math.min(width - 1, x * 2 + 1);
      const at = [(y0 + x0) * 4, (y0 + x1) * 4, (y1 + x0) * 4, (y1 + x1) * 4];
      let a = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (const i of at) {
        const alpha = data[i + 3];
        a += alpha;
        r += data[i] * alpha;
        g += data[i + 1] * alpha;
        b += data[i + 2] * alpha;
      }
      const o = (y * w + x) * 4;
      out[o + 3] = round(a / 4);
      if (a > 0) {
        out[o] = round(r / a);
        out[o + 1] = round(g / a);
        out[o + 2] = round(b / a);
      }
    }
  }
  return { data: out, width: w, height: h } as T;
}

/** A source row filtered across: premultiplied floats (0–1), `taps.length` wide. */
function across(
  { data, width }: Raster,
  y: number,
  to: number,
  taps: Taps,
): Float32Array {
  const out = new Float32Array(to * 4);
  const row = y * width;
  const { start, count, weights } = taps;
  for (let x = 0; x < to; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let k = 0; k < count; k++) {
      const w = weights[x * count + k];
      if (w === 0) continue;
      const i = (row + Math.min(width - 1, Math.max(0, start[x] + k))) * 4;
      const alpha = (data[i + 3] / 255) * w;
      r += data[i] * alpha;
      g += data[i + 1] * alpha;
      b += data[i + 2] * alpha;
      a += alpha;
    }
    out[x * 4] = r / 255;
    out[x * 4 + 1] = g / 255;
    out[x * 4 + 2] = b / 255;
    out[x * 4 + 3] = a;
  }
  return out;
}

/** Nearest Neighbor: each new pixel the source pixel its middle falls in. */
function nearest<T extends Raster>(
  pixels: T,
  width: number,
  height: number,
): T {
  const data = like(pixels, width * height * 4);
  const fx = pixels.width / width;
  const fy = pixels.height / height;
  for (let y = 0; y < height; y++) {
    const sy = Math.min(pixels.height - 1, Math.floor((y + 0.5) * fy));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(pixels.width - 1, Math.floor((x + 0.5) * fx));
      const from = (sy * pixels.width + sx) * 4;
      data.set(pixels.data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { data, width, height } as T;
}

/**
 * Each pixel pushed from its 3 × 3 binomial blur by `amount` (more than 0
 * sharpens, less softens), row by row in place; floats keep their colors
 * past 0–255, their alpha within it.
 */
function unsharp(pixels: Raster, amount: number) {
  const { data, width, height } = pixels;
  const float = data instanceof Float32Array;
  const stride = width * 4;
  let above = data.slice(0, stride);
  let here = data.slice(0, stride);
  for (let y = 0; y < height; y++) {
    const below =
      y + 1 < height ? data.slice((y + 1) * stride, (y + 2) * stride) : here;
    for (let x = 0; x < width; x++) {
      const l = Math.max(0, x - 1) * 4;
      const c = x * 4;
      const r = Math.min(width - 1, x + 1) * 4;
      for (let k = 0; k < 4; k++) {
        const blur =
          (above[l + k] +
            2 * above[c + k] +
            above[r + k] +
            2 * here[l + k] +
            4 * here[c + k] +
            2 * here[r + k] +
            below[l + k] +
            2 * below[c + k] +
            below[r + k]) /
          16;
        const v = here[c + k] + (here[c + k] - blur) * amount;
        data[y * stride + c + k] =
          float && k === 3 ? Math.min(255, Math.max(0, v)) : v;
      }
    }
    above = here;
    here = below;
  }
}

/**
 * `pixels` made `width` × `height` by `method`. Preserve Details keeps
 * the edges' contrast an enlargement softens, less of it as `reduceNoise`
 * (0–100) rises, where noise would grow with it. Row by row: what it holds
 * beyond the two pictures is a few filtered rows.
 */
export function resamplePixels<T extends Raster>(
  pixels: T,
  width: number,
  height: number,
  method: ResampleMethod,
  reduceNoise = 0,
): T {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (method === 'nearest') return nearest(pixels, w, h);
  let source = pixels;
  // Far reductions halve exactly first: the filter then reaches less far.
  while (halvesFirst(source.width, source.height, w, h)) {
    source = halve(source);
  }
  const xTaps = filterTaps(source.width, w, method);
  const yTaps = filterTaps(source.height, h, method);
  const rows = new Map<number, Float32Array>();
  const rowAt = (y: number) => {
    const clamped = Math.min(source.height - 1, Math.max(0, y));
    let row = rows.get(clamped);
    if (!row) {
      row = across(source, clamped, w, xTaps);
      rows.set(clamped, row);
    }
    return row;
  };
  const data = like(pixels, w * h * 4);
  const float = data instanceof Float32Array;
  const { start, count, weights } = yTaps;
  const sum = new Float32Array(w * 4);
  for (let y = 0; y < h; y++) {
    // Rows above this one's taps aren't needed again.
    for (const kept of rows.keys()) {
      if (kept < start[y] - 1) rows.delete(kept);
    }
    sum.fill(0);
    for (let k = 0; k < count; k++) {
      const weight = weights[y * count + k];
      if (weight === 0) continue;
      const row = rowAt(start[y] + k);
      for (let i = 0; i < sum.length; i++) sum[i] += row[i] * weight;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const a = Math.min(1, Math.max(0, sum[x * 4 + 3]));
      data[o + 3] = float ? a * 255 : Math.round(a * 255);
      if (a <= 0) continue;
      for (let c = 0; c < 3; c++) {
        const v = sum[x * 4 + c] / a;
        data[o + c] = float
          ? v * 255
          : Math.round(Math.min(1, Math.max(0, v)) * 255);
      }
    }
  }
  const made = { data, width: w, height: h } as T;
  if (method === 'preserve-details') {
    // The detail an enlargement softened, given back as much as noise
    // allows; then the noise smoothed as asked.
    const amount = preserveAmount(
      w * h > source.width * source.height,
      reduceNoise,
    );
    if (amount !== 0) unsharp(made, amount);
  }
  return made;
}
