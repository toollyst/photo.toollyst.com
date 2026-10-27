// What the measures that compare a part of a picture with its
// surroundings (detail.ts, noise.ts, lines.ts, tells.ts) are made of: the
// picture's lightness as numbers, blurred, split into the sizes of what it
// shows, its gradient, its flat places, and the pixels round a part, each
// worked out once for all the measures of a picture (`readingOf`). Pure.
//
// What every measure takes: RGBA pixels, 8 bits a channel, the values as
// stored (sRGB), on the picture's own pixel grid. Grain, noise and the
// JPEG grid live at single pixels and a resize wipes them, so a measure is
// given a crop of the original at its own resolution, never a smaller
// copy. Pixels under half opaque (alpha below 128) are left out, as
// `qualityOf` leaves them. What comes with the picture (the picture
// before, a part, kinds) is its size, or the measure says so as a problem.
// All of it is plain arrays, so a measure can run in a worker.
//
// A measure of a part reads only the part and what is round it, cut out
// (`cropAround`), so it costs the part's size, not the picture's. The
// sizes past a few pixels (the clumps' band, the structure that says what
// is flat) are read at half size: a 2 × 2 mean is a blur of σ 0.5 px, and
// the rest of the blur is done on a quarter of the pixels, as a pyramid.

import { boxBlur, boxMean, type Pixels } from '@photo/engine';

/** Which pixels: above 127 in (or 1 in a measure's own marks), one byte a pixel of the picture. */
export type Mask = Uint8Array;

/** Why a measure could not be taken from what it was given. */
export type MeasureProblem = { problem: string };

export const isMeasureProblem = (value: unknown): value is MeasureProblem =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as MeasureProblem).problem === 'string';

/** A problem when the picture's bytes, or something given with it, are not its size. */
export function sizeProblem(
  picture: Pixels,
  given: Record<string, Pixels | ArrayLike<number> | undefined>,
): MeasureProblem | null {
  const { width, height } = picture;
  if (picture.data.length !== width * height * 4) {
    return { problem: "the picture's bytes are not its size" };
  }
  for (const [name, value] of Object.entries(given)) {
    if (value === undefined) continue;
    const fits =
      'width' in value
        ? value.width === width &&
          value.height === height &&
          value.data.length === width * height * 4
        : value.length === width * height;
    if (!fits) return { problem: `${name} is not the picture's size` };
  }
  return null;
}

/** A rectangle of a picture, in its pixels. */
export type Box = { x: number; y: number; width: number; height: number };

/**
 * The least box holding a mask's pixels (above 127), or null when it has
 * none. Four bytes at a time where the mask lets, so finding a small part
 * of a large picture costs little more than reading its mask.
 */
export function maskBox(mask: Mask, width: number, height: number): Box | null {
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  const take = (p: number) => {
    if (mask[p] <= 127) return;
    const x = p % width;
    const y = (p - x) / width;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  };
  let p = 0;
  if (mask.byteOffset % 4 === 0) {
    const words = new Uint32Array(
      mask.buffer,
      mask.byteOffset,
      mask.length >> 2,
    );
    for (let w = 0; w < words.length; w++) {
      if (words[w] === 0) continue;
      const at = w << 2;
      for (let i = 0; i < 4; i++) take(at + i);
    }
    p = words.length << 2;
  }
  for (; p < mask.length; p++) take(p);
  return x1 < 0
    ? null
    : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** Crops start on a multiple of this: a block of the largest measure and four JPEG cells, so a crop's blocks and grid fall where the whole picture's do. */
const ALIGN = 32;
/**
 * How far a crop goes past what is read: the widest blur (σ 8, three boxes
 * of 6–7 px, 20 px) with Sobel's and Immerkær's pixel round it, so every
 * pixel read is as it is in the whole picture.
 */
const BLUR_REACH = 32;

/**
 * `box` grown by `reach` px and the blurs' reach every way, its corner on
 * a multiple of 32, within the `width` × `height` picture: what a measure
 * of a part and the ring `reach` round it reads.
 */
export function cropAround(
  box: Box,
  reach: number,
  width: number,
  height: number,
): Box {
  const out = reach + BLUR_REACH;
  const x = Math.max(0, Math.floor((box.x - out) / ALIGN) * ALIGN);
  const y = Math.max(0, Math.floor((box.y - out) / ALIGN) * ALIGN);
  return {
    x,
    y,
    width: Math.min(width, box.x + box.width + out) - x,
    height: Math.min(height, box.y + box.height + out) - y,
  };
}

/** The pixels of `box`, a copy. */
export function cropPixels({ width, data }: Pixels, box: Box): Pixels {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const from = ((box.y + y) * width + box.x) * 4;
    out.set(data.subarray(from, from + box.width * 4), y * box.width * 4);
  }
  return { width: box.width, height: box.height, data: out };
}

/** The values of `box` of a one-value-a-pixel array `width` wide, a copy. */
export function cropValues<T extends Uint8Array | Uint16Array>(
  values: T,
  width: number,
  box: Box,
): T {
  const out = new (values.constructor as new (length: number) => T)(
    box.width * box.height,
  );
  for (let y = 0; y < box.height; y++) {
    const from = (box.y + y) * width + box.x;
    out.set(values.subarray(from, from + box.width), y * box.width);
  }
  return out;
}

/** Which pixels count: at least half opaque. */
export function opaque({ width, height, data }: Pixels): Mask {
  const out = new Uint8Array(width * height);
  for (let p = 0; p < out.length; p++) out[p] = data[p * 4 + 3] >= 128 ? 1 : 0;
  return out;
}

/** Whether a channel's value is clipped (0 or 255), by value. */
const CLIPPED = Uint8Array.from({ length: 256 }, (_, v) =>
  v === 0 || v === 255 ? 1 : 0,
);

/**
 * The pixels whose 3 × 3 neighbourhood is all opaque and unclipped (no
 * channel at 0 or 255): where noise and the grid's steps can be read. A
 * clipped channel holds no noise, so it would read as cleaned.
 */
export function readable({ width, height, data }: Pixels): Mask {
  const out = new Uint8Array(width * height);
  // Each row's pixels bad with a neighbour across, three rows kept as it
  // goes down; a pixel is readable when none of the three is.
  const rows = [0, 1, 2].map(() => new Uint8Array(width));
  const bad = (p: number) => {
    const i = p * 4;
    return (
      CLIPPED[data[i]] |
      CLIPPED[data[i + 1]] |
      CLIPPED[data[i + 2]] |
      (data[i + 3] < 128 ? 1 : 0)
    );
  };
  const badAcross = (y: number, into: Uint8Array) => {
    const row = y * width;
    let before = bad(row);
    let here = bad(row + 1);
    for (let x = 1; x < width - 1; x++) {
      const after = bad(row + x + 1);
      into[x] = before | here | after;
      before = here;
      here = after;
    }
  };
  if (height < 3 || width < 3) return out;
  badAcross(0, rows[0]);
  badAcross(1, rows[1]);
  for (let y = 1; y < height - 1; y++) {
    const above = rows[(y - 1) % 3];
    const middle = rows[y % 3];
    const below = rows[(y + 1) % 3];
    badAcross(y + 1, below);
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      out[row + x] = above[x] | middle[x] | below[x] ? 0 : 1;
    }
  }
  return out;
}

/** Lightness 0–1 per pixel (Rec. 709 weights on the values as stored). */
export function lightness({ width, height, data }: Pixels): Float32Array {
  const out = new Float32Array(width * height);
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    out[p] =
      (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  }
  return out;
}

/**
 * `values` smoothed by `smooth` (in place), of the `weights` pixels only
 * (each smoothed value over the smoothed share of them): what is not
 * weighed adds nothing, so a transparent pixel's leftover color makes no
 * edge. Without weights, all of them. A copy.
 */
function weighed(
  values: Float32Array,
  weights: ArrayLike<number> | undefined,
  smooth: (data: Float32Array) => void,
): Float32Array {
  const out = Float32Array.from(values);
  if (!weights) {
    smooth(out);
    return out;
  }
  const share = Float32Array.from(weights);
  for (let p = 0; p < out.length; p++) out[p] *= share[p];
  smooth(out);
  smooth(share);
  for (let p = 0; p < out.length; p++) {
    out[p] = share[p] > 1e-6 ? out[p] / share[p] : values[p];
  }
  return out;
}

/** A copy blurred like a Gaussian of `sigma` pixels (the engine's three box blurs), its edges held; with `weights`, of those pixels only. */
export function blur(
  values: Float32Array,
  width: number,
  height: number,
  sigma: number,
  weights?: ArrayLike<number>,
): Float32Array {
  return weighed(values, weights, (data) =>
    boxBlur(data, width, height, sigma, 1),
  );
}

/** A copy whose every value is the mean of the box `radius` px round it, edges held; with `weights`, of those pixels only. A radius of 1 is a blur of σ ≈ 0.82. */
export function boxed(
  values: Float32Array,
  width: number,
  height: number,
  radius: number,
  weights?: ArrayLike<number>,
): Float32Array {
  return weighed(values, weights, (data) =>
    boxMean(data, width, height, radius, 1),
  );
}

/**
 * A level of the picture's pyramid, each pixel a 2 × 2 of the one below:
 * their weighed mean (a lone last row or column alone), and how much of
 * it is seen, 0–1.
 */
export type Level = {
  values: Float32Array;
  share: Float32Array;
  width: number;
  height: number;
  /** Whether all of it is seen. */
  all: boolean;
};

/** The level above `values` (`width` × `height`), each weighed by `weights` (0–1: seen, or a level's share). */
export function halved(
  values: Float32Array,
  weights: ArrayLike<number>,
  width: number,
  height: number,
): Level {
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const mean = new Float32Array(w * h);
  const share = new Float32Array(w * h);
  let all = true;
  for (let y = 0; y < h; y++) {
    // A lone last row or column is read twice: its mean and share hold.
    const top = y * 2 * width;
    const bottom = Math.min(y * 2 + 1, height - 1) * width;
    for (let x = 0; x < w; x++) {
      const left = x * 2;
      const right = Math.min(left + 1, width - 1);
      const a = weights[top + left];
      const b = weights[top + right];
      const c = weights[bottom + left];
      const d = weights[bottom + right];
      const many = a + b + c + d;
      const q = y * w + x;
      if (many === 4) {
        mean[q] =
          (values[top + left] +
            values[top + right] +
            values[bottom + left] +
            values[bottom + right]) /
          4;
        share[q] = 1;
        continue;
      }
      all = false;
      share[q] = many / 4;
      if (!many) continue;
      mean[q] =
        (a * values[top + left] +
          b * values[top + right] +
          c * values[bottom + left] +
          d * values[bottom + right]) /
        many;
    }
  }
  return { values: mean, share, width: w, height: h, all };
}

/**
 * A level `depth` steps up (1 half size, 2 quarter) blurred so the
 * picture is blurred like a Gaussian of `sigma` of its pixels, of what is
 * seen: each step's 2 × 2 mean is a blur of σ 0.5 of that step's pixels
 * already. One value a pixel of the level.
 */
export function levelBlur(
  level: Level,
  depth: number,
  sigma: number,
): Float32Array {
  const scale = 2 ** depth;
  const done = (0.25 * (scale * scale - 1)) / 3;
  return blur(
    level.values,
    level.width,
    level.height,
    Math.sqrt(sigma * sigma - done) / scale,
    level.all ? undefined : level.share,
  );
}

/** A level's values brought down a step to `width` × `height`: each pixel between the four nearest of the level (bilinear), edges held. */
function doubled(
  values: Float32Array,
  w: number,
  h: number,
  width: number,
  height: number,
): Float32Array {
  const out = new Float32Array(width * height);
  // Pixel x's middle is at (x − 0.5) / 2 in the level's pixels.
  const place = (i: number, most: number) => {
    const at = Math.min(most - 1, Math.max(0, (i - 0.5) / 2));
    const low = Math.floor(at);
    return [low, Math.min(most - 1, low + 1), at - low] as const;
  };
  const lefts = new Int32Array(width);
  const rights = new Int32Array(width);
  const acrosses = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    [lefts[x], rights[x], acrosses[x]] = place(x, w);
  }
  for (let y = 0; y < height; y++) {
    const [top, bottom, down] = place(y, h);
    const upperRow = top * w;
    const lowerRow = bottom * w;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const left = lefts[x];
      const right = rights[x];
      const across = acrosses[x];
      const upper =
        values[upperRow + left] +
        (values[upperRow + right] - values[upperRow + left]) * across;
      const lower =
        values[lowerRow + left] +
        (values[lowerRow + right] - values[lowerRow + left]) * across;
      out[row + x] = upper + (lower - upper) * down;
    }
  }
  return out;
}

/** The blur (px) a pixel's structure is read through: past the grain, so the noise itself does not make a pixel look structured, alike inside and around. */
const STRUCTURE_BLUR = 3;
/**
 * A pixel is flat when its structure (the gradient of that blur, lightness
 * a pixel) is under this: two levels of 255 a pixel, a slope no texture
 * keeps at that size, and above what grain up to about 30 levels deep
 * leaves after the blur.
 */
const FLAT = 2 / 255;

/**
 * The flat pixels (1): where the gradient of the picture's lightness
 * blurred by `STRUCTURE_BLUR` px (read at half size) is under `FLAT` all
 * over the 3 × 3 the residual reads at the pixel. A texture's crest has
 * no slope at its very top, but its curvature there reads as noise: only
 * a place flat all round counts. The same mark for every part.
 */
export function flatness(half: Level, width: number, height: number): Mask {
  const smooth = levelBlur(half, 1, STRUCTURE_BLUR);
  const w = half.width;
  const h = half.height;
  // A half-size pixel's gradient is twice a full-size one's.
  const most = (2 * FLAT) ** 2 * 4;
  const level = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const q = y * w + x;
      const gx = smooth[q + 1] - smooth[q - 1];
      const gy = smooth[q + w] - smooth[q - w];
      if (gx * gx + gy * gy < most) level[q] = 1;
    }
  }
  const flat = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    const top = ((y - 1) >> 1) * w;
    const bottom = ((y + 1) >> 1) * w;
    for (let x = 1; x < width - 1; x++) {
      const left = (x - 1) >> 1;
      const right = (x + 1) >> 1;
      flat[y * width + x] =
        level[top + left] &
        level[top + right] &
        level[bottom + left] &
        level[bottom + right];
    }
  }
  return flat;
}

/**
 * Immerkær's mask ([1 −2 1] across times [1 −2 1] down) at pixel p of
 * `values` (`stride` numbers a pixel, the `at`th read), not on the edge:
 * a slope or a curve of the picture leaves nothing; even noise of
 * deviation σ comes out at 6σ.
 */
export function residualAt(
  values: ArrayLike<number>,
  p: number,
  width: number,
  stride = 1,
  at = 0,
): number {
  const i = p * stride + at;
  const up = i - width * stride;
  const down = i + width * stride;
  return (
    values[up - stride] -
    2 * values[up] +
    values[up + stride] -
    2 * (values[i - stride] - 2 * values[i] + values[i + stride]) +
    (values[down - stride] - 2 * values[down] + values[down + stride])
  );
}

/**
 * The noise's deviation from the sum of `count` residuals' sizes, as
 * Immerkær: √(π/2) × their mean ÷ 6. A mean, not a median: the pixels are
 * flat already (texture left out by `flatness`), and a median of the
 * residuals of whole levels steps at low noise.
 */
export const deviationOf = (sum: number, count: number) =>
  count ? (Math.sqrt(Math.PI / 2) * (sum / count)) / 6 : 0;

/**
 * How much of the picture's lightness is of each size, as magnitudes of
 * the seen pixels: `fine` the grain, a value a pixel; `middle` clumps and
 * twigs a few pixels across, a value a half-size pixel (`middleWidth`
 * wide), as it is read.
 */
export type Bands = {
  fine: Float32Array;
  middle: Float32Array;
  middleWidth: number;
};

/**
 * Each pixel less the mean of its 3 × 3 (a blur of σ ≈ 0.82 px, edges
 * held), as a magnitude; with `seen`, the mean of the seen ones only. One
 * pass, the rows' sums of three kept as it goes down.
 */
function lessMean(
  light: Float32Array,
  seen: Mask | undefined,
  width: number,
  height: number,
): Float32Array {
  const out = new Float32Array(width * height);
  /** Row y's sums of three across, of the values weighed and of the weights (all 1 without `seen`). */
  const sums = (y: number, into: Float32Array, many: Float32Array) => {
    const row = y * width;
    if (!seen) {
      into[0] = 2 * light[row] + light[row + Math.min(1, width - 1)];
      for (let x = 1; x < width - 1; x++) {
        into[x] = light[row + x - 1] + light[row + x] + light[row + x + 1];
      }
      if (width > 1)
        into[width - 1] = light[row + width - 2] + 2 * light[row + width - 1];
      return;
    }
    for (let x = 0; x < width; x++) {
      const l = row + (x > 0 ? x - 1 : 0);
      const r = row + (x < width - 1 ? x + 1 : width - 1);
      const p = row + x;
      into[x] = light[l] * seen[l] + light[p] * seen[p] + light[r] * seen[r];
      many[x] = seen[l] + seen[p] + seen[r];
    }
  };
  let above = new Float32Array(width);
  let here = new Float32Array(width);
  let below = new Float32Array(width);
  let aboveMany = new Float32Array(width);
  let hereMany = new Float32Array(width);
  let belowMany = new Float32Array(width);
  sums(0, here, hereMany);
  above.set(here);
  aboveMany.set(hereMany);
  for (let y = 0; y < height; y++) {
    sums(Math.min(height - 1, y + 1), below, belowMany);
    const row = y * width;
    if (!seen) {
      // Nine every time.
      for (let x = 0; x < width; x++) {
        const p = row + x;
        out[p] = Math.abs(light[p] - (above[x] + here[x] + below[x]) / 9);
      }
      [above, here, below] = [here, below, above];
      continue;
    }
    for (let x = 0; x < width; x++) {
      const many = aboveMany[x] + hereMany[x] + belowMany[x];
      const p = row + x;
      out[p] = many
        ? Math.abs(light[p] - (above[x] + here[x] + below[x]) / many)
        : 0;
    }
    [above, here, below] = [here, below, above];
    [aboveMany, hereMany, belowMany] = [hereMany, belowMany, aboveMany];
  }
  return out;
}

/**
 * The bands: `fine` the picture less the mean of its 3 × 3; `middle` a
 * 2 px blur (at half size) less an 8 px one (at quarter size, brought to
 * half), a value a half-size pixel.
 */
export function bands(
  light: Float32Array,
  seen: Mask | undefined,
  half: Level,
  width: number,
  height: number,
): Bands {
  const near = levelBlur(half, 1, 2);
  const quarter = halved(half.values, half.share, half.width, half.height);
  const far = doubled(
    levelBlur(quarter, 2, 8),
    quarter.width,
    quarter.height,
    half.width,
    half.height,
  );
  for (let q = 0; q < near.length; q++) near[q] = Math.abs(near[q] - far[q]);
  return {
    fine: lessMean(light, seen, width, height),
    middle: near,
    middleWidth: half.width,
  };
}

/**
 * What the measures read of a picture, each worked out once, when first
 * asked, so the measures of one picture share it. The picture may be a
 * crop: `box` is where it is in the whole one, `whole` that one's size.
 */
export type Reading = {
  picture: Pixels;
  box: Box;
  whole: { width: number; height: number };
  /** Lightness 0–1. */
  light: () => Float32Array;
  /** At least half opaque (1). */
  seen: () => Mask;
  /** `seen` when some pixels are not, else nothing: what blurs weigh by. */
  onlySeen: () => Mask | undefined;
  /** Opaque and unclipped all over its 3 × 3 (1). */
  readable: () => Mask;
  /** Flat all over its 3 × 3 (1). */
  flat: () => Mask;
  /** The half-size level. */
  half: () => Level;
  bands: () => Bands;
};

const once = <T>(make: () => T) => {
  let made: T | undefined;
  return () => {
    if (made === undefined) made = make();
    return made;
  };
};

/** The reading of `picture`, or of its `box` (cut out once). */
export function readingOf(picture: Pixels, box?: Box): Reading {
  const whole = { width: picture.width, height: picture.height };
  const crop = box ? cropPixels(picture, box) : picture;
  const { width, height } = crop;
  const light = once(() => lightness(crop));
  const seen = once(() => opaque(crop));
  const half = once(() => halved(light(), seen(), width, height));
  const onlySeen = () => (half().all ? undefined : seen());
  return {
    picture: crop,
    box: box ?? { x: 0, y: 0, ...whole },
    whole,
    light,
    seen,
    onlySeen,
    readable: once(() => readable(crop)),
    flat: once(() => flatness(half(), width, height)),
    half,
    bands: once(() => bands(light(), onlySeen(), half(), width, height)),
  };
}

/**
 * A value's gradient at (x, y), by Sobel (per pixel): `values` holds
 * `stride` numbers a pixel and the first is read. (x, y) is not on the
 * picture's edge.
 */
export function sobelAt(
  values: Float32Array,
  width: number,
  x: number,
  y: number,
  stride = 1,
): [number, number] {
  const v = (dx: number, dy: number) =>
    values[((y + dy) * width + x + dx) * stride];
  const gx =
    (v(1, -1) + 2 * v(1, 0) + v(1, 1) - v(-1, -1) - 2 * v(-1, 0) - v(-1, 1)) /
    8;
  const gy =
    (v(-1, 1) + 2 * v(0, 1) + v(1, 1) - v(-1, -1) - 2 * v(0, -1) - v(1, -1)) /
    8;
  return [gx, gy];
}

/** The mask grown by `reach` pixels every way (a square). */
export function grow(
  mask: Mask,
  width: number,
  height: number,
  reach: number,
): Mask {
  const across = new Uint8Array(width * height);
  const near = new Float32Array(width);
  for (let y = 0; y < height; y++) {
    // The nearest in pixel to the left, then to the right.
    let last = -Infinity;
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] > 127) last = x;
      near[x] = x - last;
    }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (mask[y * width + x] > 127) last = x;
      if (Math.min(near[x], last - x) <= reach) across[y * width + x] = 255;
    }
  }
  // Down the columns a row at a time (each column's nearest above, then
  // below, kept as it goes), reading the rows in order.
  const out = new Uint8Array(width * height);
  const last = new Float64Array(width).fill(Number.NEGATIVE_INFINITY);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (across[row + x]) last[x] = y;
      if (y - last[x] <= reach) out[row + x] = 255;
    }
  }
  last.fill(Number.POSITIVE_INFINITY);
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (across[row + x]) last[x] = y;
      if (last[x] - y <= reach) out[row + x] = 255;
    }
  }
  return out;
}

/** The pixels just around a mask: within `reach` of it, not in it. */
export function ringOf(
  mask: Mask,
  width: number,
  height: number,
  reach: number,
): Mask {
  const grown = grow(mask, width, height, reach);
  for (let p = 0; p < width * height; p++) if (mask[p] > 127) grown[p] = 0;
  return grown;
}

/**
 * The middle value of `values` (0 when none), in time proportional to how
 * many (Hoare's selection); they are reordered.
 */
export function median(values: Float32Array | number[]): number {
  const n = values.length;
  if (!n) return 0;
  const k = n >> 1;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const pivot = values[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (values[i] < pivot) i++;
      while (values[j] > pivot) j--;
      if (i <= j) {
        const swap = values[i];
        values[i] = values[j];
        values[j] = swap;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break;
  }
  if (n % 2) return values[k];
  // The lower middle: the largest of those before the upper.
  let lower = values[0];
  for (let i = 1; i < k; i++) if (values[i] > lower) lower = values[i];
  return (lower + values[k]) / 2;
}

/** Float32 values in order as whole numbers (−∞ … +∞), and back: what a bisection over values steps through. */
const bits = new Float32Array(1);
const bitsOf = new Uint32Array(bits.buffer);
function orderOf(v: number): number {
  bits[0] = v;
  const u = bitsOf[0];
  return (u & 0x80000000 ? ~u : u | 0x80000000) >>> 0;
}
function floatAt(order: number): number {
  bitsOf[0] = order & 0x80000000 ? order & 0x7fffffff : ~order;
  return bits[0];
}

/** How many of `list` (sorted) are at most `t`. */
function atMost(list: Float32Array, t: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** How many of `list` (sorted) are within `t` of `m`, as `median` would store each distance (a float). */
function within(list: Float32Array, m: number, t: number): number {
  // Those under m, whose distance falls as the values rise; from m on it grows.
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] < m) lo = mid + 1;
    else hi = mid;
  }
  const split = lo;
  lo = 0;
  hi = split;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Math.fround(m - list[mid]) <= t) hi = mid;
    else lo = mid + 1;
  }
  const below = split - lo;
  lo = split;
  hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Math.fround(list[mid] - m) <= t) lo = mid + 1;
    else hi = mid;
  }
  return below + lo - split;
}

/** The `k`-th least (from 0) of a value over `lists`, given how many are at most `t`: the least float with more than `k` at most it. */
function kth(count: (t: number) => number, k: number): number {
  let lo = orderOf(Number.NEGATIVE_INFINITY);
  let hi = orderOf(Number.POSITIVE_INFINITY);
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (count(floatAt(mid)) > k) hi = mid;
    else lo = mid + 1;
  }
  // −0 counts as 0 does: the value, not its sign.
  return floatAt(lo) || 0;
}

/** `median`'s middle of `n` values from their order statistics. */
function middleBy(count: (t: number) => number, n: number): number {
  if (!n) return 0;
  const k = n >> 1;
  const upper = kth(count, k);
  return n % 2 ? upper : (kth(count, k - 1) + upper) / 2;
}

/**
 * The median of the values of `lists`, each sorted, and 1.4826 times the
 * median distance from it: the same numbers `median` gives on them put
 * together (the distances stored as floats, as a Float32Array holds
 * them), without putting them together or reordering them. Each is found
 * by bisecting the floats, counting in each list by binary search: a few
 * thousand steps however long the lists.
 */
export function sortedMiddle(lists: Float32Array[]): [number, number] {
  const n = lists.reduce((sum, list) => sum + list.length, 0);
  const middle = middleBy(
    (t) => lists.reduce((sum, list) => sum + atMost(list, t), 0),
    n,
  );
  const spread = middleBy(
    (t) => lists.reduce((sum, list) => sum + within(list, middle, t), 0),
    n,
  );
  return [middle, 1.4826 * spread];
}

/** Lists longer than this are sorted by `sortFloats`' radix; shorter ones by comparing, which is quicker there. */
const RADIX_LEAST = 4096;

/**
 * Sorts `list` in place as a Float32Array's `sort` does (−0 before 0,
 * every NaN last), in time proportional to its length: by the floats'
 * order as whole numbers, 11 bits at a time.
 */
export function sortFloats(list: Float32Array): Float32Array {
  const n = list.length;
  if (n < RADIX_LEAST) return list.sort();
  const keys = new Uint32Array(list.buffer, list.byteOffset, n);
  for (let i = 0; i < n; i++) {
    const u = keys[i];
    // A NaN of either sign after every number.
    keys[i] =
      (u & 0x7fffffff) > 0x7f800000
        ? 0xffffffff
        : (u & 0x80000000 ? ~u : u | 0x80000000) >>> 0;
  }
  let from: Uint32Array = keys;
  let to: Uint32Array = new Uint32Array(n);
  const counts = new Uint32Array(2048);
  for (const shift of [0, 11, 22]) {
    counts.fill(0);
    for (let i = 0; i < n; i++) counts[(from[i] >>> shift) & 2047]++;
    let at = 0;
    for (let b = 0; b < 2048; b++) {
      const many = counts[b];
      counts[b] = at;
      at += many;
    }
    for (let i = 0; i < n; i++) {
      const key = from[i];
      to[counts[(key >>> shift) & 2047]++] = key;
    }
    [from, to] = [to, from];
  }
  // Three passes: the sorted keys are in the scratch, back to the list.
  for (let i = 0; i < n; i++) {
    const u = from[i];
    keys[i] = u & 0x80000000 ? u & 0x7fffffff : ~u;
  }
  return list;
}

/**
 * How far around a part is read for what surrounds it, in pixels: a
 * twentieth of the shorter side, at least 16.
 */
export const ringReach = (width: number, height: number) =>
  Math.max(16, Math.round(Math.min(width, height) / 20));

/** The reading round a part (the part, the ring `reach` round it, the blurs' reach), with the part cut the same and its ring: what the measures of the part share. */
export type PartReading = {
  reading: Reading;
  part: Mask;
  /** The ring's reach, from the whole picture's size. */
  reach: number;
  ring: () => Mask;
};

/**
 * The reading of the part of `picture` the measures of `part` read; null
 * when the part is empty.
 */
export function partReading(picture: Pixels, part: Mask): PartReading | null {
  const { width, height } = picture;
  const box = maskBox(part, width, height);
  if (!box) return null;
  const reach = ringReach(width, height);
  const crop = cropAround(box, reach, width, height);
  const cut = cropValues(part, width, crop);
  return {
    reading: readingOf(picture, crop),
    part: cut,
    reach,
    ring: once(() => ringOf(cut, crop.width, crop.height, reach)),
  };
}
