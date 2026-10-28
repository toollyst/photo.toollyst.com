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

import {
  boxAcross,
  boxDownColumns,
  boxRadii,
  type Pixels,
} from '@photo/engine';

import {
  batch,
  type Cut,
  columnsPart,
  make,
  type Plan,
  type Runner,
  rangesOf,
  rowsPart,
  runPlan,
  runPlanOn,
  STRIP,
  shareable,
  task,
  WHOLE,
} from './runner';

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
 * none. Sixteen bytes at a time where the mask lets, so finding a small part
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
    // Sixteen bytes a look: most of a mask is none of the part.
    const fours = words.length & ~3;
    for (let w = 0; w < fours; w += 4) {
      if ((words[w] | words[w + 1] | words[w + 2] | words[w + 3]) === 0) {
        continue;
      }
      for (let i = w << 2; i < (w + 4) << 2; i++) take(i);
    }
    for (let w = fours; w < words.length; w++) {
      if (words[w] === 0) continue;
      for (let i = w << 2; i < (w + 1) << 2; i++) take(i);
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

/** The pixels of `box`, a copy (on shared memory when `cut` is). */
export function cropPixels(
  { width, data }: Pixels,
  box: Box,
  cut: Cut = WHOLE,
): Pixels {
  const out = make(Uint8ClampedArray, box.width * box.height * 4, cut);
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

/** Whether a channel's value is clipped (0 or 255), by value. */
const CLIPPED = Uint8Array.from({ length: 256 }, (_, v) =>
  v === 0 || v === 255 ? 1 : 0,
);

/** What every measure reads of each pixel (see `pixelRows`). */
export type PixelReading = {
  light: Float32Array;
  seen: Mask;
  readable: Mask;
};

/**
 * What every measure reads of each pixel of rows `from`–`to`, in one pass
 * over their bytes: its lightness 0–1 (Rec. 709 weights on the values as
 * stored), whether it counts (`seen`: at least half opaque), and whether
 * it is `readable`: its 3 × 3 neighbourhood all opaque and unclipped (no
 * channel at 0 or 255), where noise and the grid's steps can be read. A
 * clipped channel holds no noise, so it would read as cleaned. The rows
 * either side are read for whether they are bad.
 */
export function pixelRows({
  data,
  width,
  height,
  light,
  seen,
  readable,
  from,
  to,
}: PixelReading & {
  data: Pixels['data'];
  width: number;
  height: number;
  from: number;
  to: number;
}) {
  // Each row's pixels bad, and bad with a neighbour across, three rows of
  // those kept as it goes down; a pixel is readable when none of the
  // three round it is. A row at a time, each loop its own function: one
  // long pass optimized in the middle of its first loop gives up on the
  // loops after it.
  const bad = new Uint8Array(width);
  const rows = [0, 1, 2].map(() => new Uint8Array(width));
  const edges = width >= 3 && height >= 3;
  const first = Math.max(0, from - 1);
  const last = Math.min(height - 1, to);
  const top = Math.max(1, from);
  const bottom = Math.min(height - 1, to);
  for (let y = first; y <= last; y++) {
    const row = y * width;
    if (y >= from && y < to) readRow(data, row, width, light, seen);
    badRow(data, row, width, bad);
    if (!edges) continue;
    const across = rows[y % 3];
    for (let x = 1; x < width - 1; x++) {
      across[x] = bad[x - 1] | bad[x] | bad[x + 1];
    }
    // The row above is readable where none of the three round it is bad.
    const at = y - 1;
    if (at < top || at >= bottom || at - 1 < first) continue;
    readableRow(
      rows[(at - 1) % 3],
      rows[at % 3],
      across,
      readable,
      at * width,
      width,
    );
  }
}

/** `pixelRows` as a task: each job reads its rows of bytes and those either side, and writes its rows of each. */
export const pixelsTask = task('pixels', pixelRows, {
  reads: (j) => [rowsPart(j.data, j.width * 4, j.from - 1, j.to + 1)],
  writes: (j) =>
    [j.light, j.seen, j.readable].map((array) =>
      rowsPart(array, j.width, j.from, j.to),
    ),
});

/** A row's lightness and whether each pixel is seen. */
function readRow(
  data: Pixels['data'],
  row: number,
  width: number,
  light: Float32Array,
  seen: Mask,
) {
  for (let x = 0, i = row * 4; x < width; x++, i += 4) {
    light[row + x] =
      (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    seen[row + x] = data[i + 3] >= 128 ? 1 : 0;
  }
}

/** Whether each pixel of a row is bad: a channel clipped, or under half opaque. */
function badRow(
  data: Pixels['data'],
  row: number,
  width: number,
  bad: Uint8Array,
) {
  for (let x = 0, i = row * 4; x < width; x++, i += 4) {
    bad[x] =
      CLIPPED[data[i]] |
      CLIPPED[data[i + 1]] |
      CLIPPED[data[i + 2]] |
      (data[i + 3] >= 128 ? 0 : 1);
  }
}

/** A row readable where none of the three rows' bad-across round it is. */
function readableRow(
  above: Uint8Array,
  middle: Uint8Array,
  below: Uint8Array,
  readable: Mask,
  at: number,
  width: number,
) {
  for (let x = 1; x < width - 1; x++) {
    readable[at + x] = above[x] | middle[x] | below[x] ? 0 : 1;
  }
}

/** The rows of a picture, cut for `cut`: whole strips (32 rows). */
const rowsOf = (height: number, cut: Cut) => rangesOf(height, cut.bands, STRIP);

/** `pixelRows` of the whole picture. */
function* pixelsPlan(picture: Pixels, cut: Cut): Plan<PixelReading> {
  const { width, height } = picture;
  const data = shareable(picture.data, cut);
  const out: PixelReading = {
    light: make(Float32Array, width * height, cut),
    seen: make(Uint8Array, width * height, cut),
    readable: make(Uint8Array, width * height, cut),
  };
  yield batch(
    pixelsTask,
    rowsOf(height, cut).map(([from, to]) => ({
      data,
      width,
      height,
      ...out,
      from,
      to,
    })),
  );
  return out;
}

/**
 * Rows `from`–`to` of `values` weighed into `both`, two floats a pixel:
 * each value times its weight, then the weight (its share, as a float).
 */
export function weighRows({
  values,
  weights,
  both,
  width,
  from,
  to,
}: {
  values: Float32Array;
  weights: Float32Array | Uint8Array;
  both: Float32Array;
  width: number;
  from: number;
  to: number;
}) {
  for (let p = from * width; p < to * width; p++) {
    both[2 * p + 1] = weights[p];
    both[2 * p] = values[p] * both[2 * p + 1];
  }
}

/** `weighRows` as a task: each job reads and writes its rows. */
export const weighTask = task('weigh', weighRows, {
  reads: (j) =>
    [j.values, j.weights].map((array) =>
      rowsPart(array, j.width, j.from, j.to),
    ),
  writes: (j) => [rowsPart(j.both, j.width * 2, j.from, j.to)],
});

/** Rows `from`–`to` of smoothed weighed values over their smoothed share (`both`, as `weighRows` made them), into `out` (`values` where there is none). */
export function unweighRows({
  values,
  both,
  out,
  width,
  from,
  to,
}: {
  values: Float32Array;
  both: Float32Array;
  out: Float32Array;
  width: number;
  from: number;
  to: number;
}) {
  for (let p = from * width; p < to * width; p++) {
    const share = both[2 * p + 1];
    out[p] = share > 1e-6 ? both[2 * p] / share : values[p];
  }
}

/** `unweighRows` as a task: each job reads and writes its rows. */
export const unweighTask = task('unweigh', unweighRows, {
  reads: (j) => [
    rowsPart(j.values, j.width, j.from, j.to),
    rowsPart(j.both, j.width * 2, j.from, j.to),
  ],
  writes: (j) => [rowsPart(j.out, j.width, j.from, j.to)],
});

/** A box blur's pass across rows `start`–`end`, `channels` floats a pixel. */
export function acrossRows({
  source,
  target,
  width,
  channels,
  radius,
  start,
  end,
}: {
  source: Float32Array;
  target: Float32Array;
  width: number;
  channels: number;
  radius: number;
  start: number;
  end: number;
}) {
  boxAcross(source, target, width, radius, channels, start, end);
}

/** `acrossRows` as a task: each job reads and writes its rows. */
export const acrossTask = task('across', acrossRows, {
  reads: (j) => [rowsPart(j.source, j.width * j.channels, j.start, j.end)],
  writes: (j) => [rowsPart(j.target, j.width * j.channels, j.start, j.end)],
});

/** A box blur's pass down columns `start`–`end`, `channels` floats a pixel. */
export function downColumns({
  source,
  target,
  width,
  height,
  channels,
  radius,
  start,
  end,
}: {
  source: Float32Array;
  target: Float32Array;
  width: number;
  height: number;
  channels: number;
  radius: number;
  start: number;
  end: number;
}) {
  boxDownColumns(source, target, width, height, radius, channels, start, end);
}

/** The floats of columns `start`–`end`, `channels` a pixel. */
const columnsOf = (
  array: Float32Array,
  j: {
    width: number;
    height: number;
    channels: number;
    start: number;
    end: number;
  },
) =>
  columnsPart(
    array,
    j.width * j.channels,
    j.height,
    j.start * j.channels,
    j.end * j.channels,
  );

/** `downColumns` as a task: each job reads and writes its columns. */
export const downTask = task('down', downColumns, {
  reads: (j) => [columnsOf(j.source, j)],
  writes: (j) => [columnsOf(j.target, j)],
});

/** `data` (`channels` floats a pixel) blurred in place as the engine's `boxBlur`: its passes across by rows, down by columns. */
function* boxPlan(
  data: Float32Array,
  width: number,
  height: number,
  channels: number,
  radii: number[],
  cut: Cut,
): Plan<void> {
  if (!radii.length) return;
  const buffer = make(Float32Array, data.length, cut);
  for (const radius of radii) {
    yield batch(
      acrossTask,
      rangesOf(height, cut.bands).map(([start, end]) => ({
        source: data,
        target: buffer,
        width,
        channels,
        radius,
        start,
        end,
      })),
    );
    yield batch(
      downTask,
      rangesOf(width, cut.bands).map(([start, end]) => ({
        source: buffer,
        target: data,
        width,
        height,
        channels,
        radius,
        start,
        end,
      })),
    );
  }
}

/**
 * A copy of `values` boxed with each of `radii` in turn (each box's mean
 * across, then down; edges held), of the `weights` pixels only: each
 * smoothed value over the smoothed share of them, so what is not weighed
 * adds nothing and a transparent pixel's leftover color makes no edge.
 * The weighed values and their share are blurred together, two floats a
 * pixel (each float's arithmetic is that of blurring it alone). Without
 * weights, all of them.
 */
export function* blurPlan(
  values: Float32Array,
  width: number,
  height: number,
  radii: number[],
  weights: Float32Array | Uint8Array | undefined,
  cut: Cut,
): Plan<Float32Array> {
  const out = make(Float32Array, values.length, cut);
  if (!weights) {
    out.set(values);
    yield* boxPlan(out, width, height, 1, radii, cut);
    return out;
  }
  const both = make(Float32Array, values.length * 2, cut);
  const rows = rangesOf(height, cut.bands);
  yield batch(
    weighTask,
    rows.map(([from, to]) => ({ values, weights, both, width, from, to })),
  );
  yield* boxPlan(both, width, height, 2, radii, cut);
  yield batch(
    unweighTask,
    rows.map(([from, to]) => ({ values, both, out, width, from, to })),
  );
  return out;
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

/**
 * Rows `from`–`to` of the level above `values` (`width` × `height`), each
 * weighed by `weights` (0–1: seen, or a level's share), into `mean` and
 * `share`; whether all of them are seen.
 */
export function halvedRows({
  values,
  weights,
  width,
  height,
  mean,
  share,
  from,
  to,
}: {
  values: Float32Array;
  weights: Float32Array | Uint8Array;
  width: number;
  height: number;
  mean: Float32Array;
  share: Float32Array;
  from: number;
  to: number;
}): boolean {
  const w = Math.ceil(width / 2);
  let all = true;
  for (let y = from; y < to; y++) {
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
  return all;
}

/** `halvedRows` as a task: each job reads the two rows below each of its own, and writes its rows of the level above. */
export const halvedTask = task('halved', halvedRows, {
  reads: (j) =>
    [j.values, j.weights].map((array) =>
      rowsPart(array, j.width, j.from * 2, j.to * 2),
    ),
  writes: (j) =>
    [j.mean, j.share].map((array) =>
      rowsPart(array, Math.ceil(j.width / 2), j.from, j.to),
    ),
});

/** The level above `values` (see `halvedRows`). */
function* halvedPlan(
  values: Float32Array,
  weights: Float32Array | Uint8Array,
  width: number,
  height: number,
  cut: Cut,
): Plan<Level> {
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const mean = make(Float32Array, w * h, cut);
  const share = make(Float32Array, w * h, cut);
  const alls = yield batch(
    halvedTask,
    rangesOf(h, cut.bands).map(([from, to]) => ({
      values,
      weights,
      width,
      height,
      mean,
      share,
      from,
      to,
    })),
  );
  return {
    values: mean,
    share,
    width: w,
    height: h,
    all: alls.every(Boolean),
  };
}

/**
 * A level `depth` steps up (1 half size, 2 quarter) blurred so the
 * picture is blurred like a Gaussian of `sigma` of its pixels, of what is
 * seen: each step's 2 × 2 mean is a blur of σ 0.5 of that step's pixels
 * already. One value a pixel of the level.
 */
function* levelBlurPlan(
  level: Level,
  depth: number,
  sigma: number,
  cut: Cut,
): Plan<Float32Array> {
  const scale = 2 ** depth;
  const done = (0.25 * (scale * scale - 1)) / 3;
  return yield* blurPlan(
    level.values,
    level.width,
    level.height,
    boxRadii(Math.sqrt(sigma * sigma - done) / scale),
    level.all ? undefined : level.share,
    cut,
  );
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

/** Rows `from`–`to` of the half level where the gradient of `smooth` is under `FLAT` (1). */
export function flatLevelRows({
  smooth,
  w,
  h,
  level,
  from,
  to,
}: {
  smooth: Float32Array;
  w: number;
  h: number;
  level: Uint8Array;
  from: number;
  to: number;
}) {
  // A half-size pixel's gradient is twice a full-size one's.
  const most = (2 * FLAT) ** 2 * 4;
  for (let y = Math.max(1, from); y < Math.min(h - 1, to); y++) {
    for (let x = 1; x < w - 1; x++) {
      const q = y * w + x;
      const gx = smooth[q + 1] - smooth[q - 1];
      const gy = smooth[q + w] - smooth[q - w];
      if (gx * gx + gy * gy < most) level[q] = 1;
    }
  }
}

/** `flatLevelRows` as a task: each job reads its rows and those either side, and writes its rows. */
export const flatLevelTask = task('flatLevel', flatLevelRows, {
  reads: (j) => [rowsPart(j.smooth, j.w, j.from - 1, j.to + 1)],
  writes: (j) => [rowsPart(j.level, j.w, j.from, j.to)],
});

/** Rows `from`–`to` of the flat pixels: flat at half size all over the 3 × 3 round them. */
export function flatRows({
  level,
  w,
  width,
  height,
  flat,
  from,
  to,
}: {
  level: Uint8Array;
  w: number;
  width: number;
  height: number;
  flat: Mask;
  from: number;
  to: number;
}) {
  for (let y = Math.max(1, from); y < Math.min(height - 1, to); y++) {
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
}

/** `flatRows` as a task: each job reads the half level's rows round its own, and writes its rows. */
export const flatTask = task('flat', flatRows, {
  reads: (j) => [rowsPart(j.level, j.w, (j.from - 1) >> 1, (j.to >> 1) + 1)],
  writes: (j) => [rowsPart(j.flat, j.width, j.from, j.to)],
});

/**
 * The flat pixels (1): where the gradient of the picture's lightness
 * blurred by `STRUCTURE_BLUR` px (read at half size) is under `FLAT` all
 * over the 3 × 3 the residual reads at the pixel. A texture's crest has
 * no slope at its very top, but its curvature there reads as noise: only
 * a place flat all round counts. The same mark for every part.
 */
function* flatnessPlan(
  half: Level,
  width: number,
  height: number,
  cut: Cut,
): Plan<Mask> {
  const smooth = yield* levelBlurPlan(half, 1, STRUCTURE_BLUR, cut);
  const { width: w, height: h } = half;
  const level = make(Uint8Array, w * h, cut);
  yield batch(
    flatLevelTask,
    rangesOf(h, cut.bands).map(([from, to]) => ({
      smooth,
      w,
      h,
      level,
      from,
      to,
    })),
  );
  const flat = make(Uint8Array, width * height, cut);
  yield batch(
    flatTask,
    rowsOf(height, cut).map(([from, to]) => ({
      level,
      w,
      width,
      height,
      flat,
      from,
      to,
    })),
  );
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
 * Rows `from`–`to` of each pixel less the mean of its 3 × 3 (a blur of
 * σ ≈ 0.82 px, edges held), as a magnitude; with `seen`, the mean of the
 * seen ones only. The rows' sums of three kept as it goes down, the row
 * above the first read for its own.
 */
export function lessMeanRows({
  light,
  seen,
  width,
  height,
  out,
  from,
  to,
}: {
  light: Float32Array;
  seen: Mask | undefined;
  width: number;
  height: number;
  out: Float32Array;
  from: number;
  to: number;
}) {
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
  sums(Math.max(0, from - 1), above, aboveMany);
  sums(from, here, hereMany);
  for (let y = from; y < to; y++) {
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
}

/** `lessMeanRows` as a task: each job reads its rows and those either side, and writes its rows. */
export const lessMeanTask = task('lessMean', lessMeanRows, {
  reads: (j) =>
    [j.light, ...(j.seen ? [j.seen] : [])].map((array) =>
      rowsPart(array, j.width, j.from - 1, j.to + 1),
    ),
  writes: (j) => [rowsPart(j.out, j.width, j.from, j.to)],
});

/**
 * Rows `from`–`to` of the middle band: `near` (blurred at half size) less
 * `far` (a level up, brought down a step to `width` × `height` between
 * its four nearest, bilinear, edges held), as a magnitude, in `near`.
 */
export function apartRows({
  near,
  far,
  w,
  h,
  width,
  from,
  to,
}: {
  near: Float32Array;
  far: Float32Array;
  w: number;
  h: number;
  width: number;
  from: number;
  to: number;
}) {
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
  for (let y = from; y < to; y++) {
    const [top, bottom, down] = place(y, h);
    const upperRow = top * w;
    const lowerRow = bottom * w;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const left = lefts[x];
      const right = rights[x];
      const across = acrosses[x];
      const upper =
        far[upperRow + left] +
        (far[upperRow + right] - far[upperRow + left]) * across;
      const lower =
        far[lowerRow + left] +
        (far[lowerRow + right] - far[lowerRow + left]) * across;
      // As a float, as the brought-down level holds it.
      const there = Math.fround(upper + (lower - upper) * down);
      near[row + x] = Math.abs(near[row + x] - there);
    }
  }
}

/** `apartRows` as a task: each job reads its rows and the level up's round them, and writes its rows. */
export const apartTask = task('apart', apartRows, {
  reads: (j) => [
    rowsPart(j.near, j.width, j.from, j.to),
    rowsPart(
      j.far,
      j.w,
      Math.floor(Math.max(0, (j.from - 0.5) / 2)),
      Math.floor((j.to - 1.5) / 2) + 2,
    ),
  ],
  writes: (j) => [rowsPart(j.near, j.width, j.from, j.to)],
});

/**
 * The bands: `fine` the picture less the mean of its 3 × 3; `middle` a
 * 2 px blur (at half size) less an 8 px one (at quarter size, brought to
 * half), a value a half-size pixel.
 */
function* bandsPlan(
  light: Float32Array,
  seen: Mask | undefined,
  half: Level,
  width: number,
  height: number,
  cut: Cut,
): Plan<Bands> {
  const near = yield* levelBlurPlan(half, 1, 2, cut);
  const quarter = yield* halvedPlan(
    half.values,
    half.share,
    half.width,
    half.height,
    cut,
  );
  const far = yield* levelBlurPlan(quarter, 2, 8, cut);
  yield batch(
    apartTask,
    rangesOf(half.height, cut.bands).map(([from, to]) => ({
      near,
      far,
      w: quarter.width,
      h: quarter.height,
      width: half.width,
      from,
      to,
    })),
  );
  const fine = make(Float32Array, width * height, cut);
  yield batch(
    lessMeanTask,
    rowsOf(height, cut).map(([from, to]) => ({
      light,
      seen,
      width,
      height,
      out: fine,
      from,
      to,
    })),
  );
  return { fine, middle: near, middleWidth: half.width };
}

/**
 * What the measures read of a picture, each worked out once, when first
 * asked, so the measures of one picture share it. The picture may be a
 * crop: `box` is where it is in the whole one, `whole` that one's size.
 * Each is there as a value (worked out on this thread, in `cut`'s pieces)
 * and as a plan (`plans`: on a runner's workers).
 */
export type Reading = {
  picture: Pixels;
  box: Box;
  whole: { width: number; height: number };
  /** How its passes are cut. */
  cut: Cut;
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
  plans: {
    pixels: () => Plan<PixelReading>;
    half: () => Plan<Level>;
    flat: () => Plan<Mask>;
    bands: () => Plan<Bands>;
  };
};

/** A plan worked out once: later asks (as a plan or a value) give what it made. */
const oncePlan = <T>(make: () => Plan<T>) => {
  let made: T | undefined;
  return function* (): Plan<T> {
    if (made === undefined) made = yield* make();
    return made;
  };
};

/** The reading of `picture`, or of its `box` (cut out once), its passes cut as `cut`. */
export function readingOf(picture: Pixels, box?: Box, cut = WHOLE): Reading {
  const whole = { width: picture.width, height: picture.height };
  const crop = box ? cropPixels(picture, box, cut) : picture;
  const { width, height } = crop;
  const pixels = oncePlan(() => pixelsPlan(crop, cut));
  const half = oncePlan(function* () {
    const { light, seen } = yield* pixels();
    return yield* halvedPlan(light, seen, width, height, cut);
  });
  const onlySeenPlan = function* (): Plan<Mask | undefined> {
    const level = yield* half();
    return level.all ? undefined : (yield* pixels()).seen;
  };
  const flat = oncePlan(function* () {
    return yield* flatnessPlan(yield* half(), width, height, cut);
  });
  const bands = oncePlan(function* () {
    const { light } = yield* pixels();
    const seen = yield* onlySeenPlan();
    return yield* bandsPlan(light, seen, yield* half(), width, height, cut);
  });
  return {
    picture: crop,
    box: box ?? { x: 0, y: 0, ...whole },
    whole,
    cut,
    light: () => runPlan(pixels()).light,
    seen: () => runPlan(pixels()).seen,
    onlySeen: () => runPlan(onlySeenPlan()),
    readable: () => runPlan(pixels()).readable,
    flat: () => runPlan(flat()),
    half: () => runPlan(half()),
    bands: () => runPlan(bands()),
    plans: { pixels, half, flat, bands },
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

/** Rows `from`–`to` of `mask` grown by `reach` pixels across, into `across`. */
export function growRows({
  mask,
  width,
  reach,
  across,
  from,
  to,
}: {
  mask: Mask;
  width: number;
  reach: number;
  across: Mask;
  from: number;
  to: number;
}) {
  const near = new Float32Array(width);
  for (let y = from; y < to; y++) {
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
}

/** `growRows` as a task: each job reads and writes its rows. */
export const growRowsTask = task('growRows', growRows, {
  reads: (j) => [rowsPart(j.mask, j.width, j.from, j.to)],
  writes: (j) => [rowsPart(j.across, j.width, j.from, j.to)],
});

/**
 * Columns `from`–`to` of `across` grown by `reach` pixels down and up,
 * into `out` (each column's nearest above, then below, kept as it goes,
 * reading the rows in order); without what is in `cutOut` when given.
 */
export function growColumns({
  across,
  out,
  width,
  height,
  reach,
  cutOut,
  from,
  to,
}: {
  across: Mask;
  out: Mask;
  width: number;
  height: number;
  reach: number;
  cutOut: Mask | undefined;
  from: number;
  to: number;
}) {
  const last = new Float64Array(to - from).fill(Number.NEGATIVE_INFINITY);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = from; x < to; x++) {
      if (across[row + x]) last[x - from] = y;
      if (y - last[x - from] <= reach) out[row + x] = 255;
    }
  }
  last.fill(Number.POSITIVE_INFINITY);
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = from; x < to; x++) {
      if (across[row + x]) last[x - from] = y;
      if (last[x - from] - y <= reach) out[row + x] = 255;
      if (cutOut && cutOut[row + x] > 127) out[row + x] = 0;
    }
  }
}

/** `growColumns` as a task: each job reads and writes its columns. */
export const growColumnsTask = task('growColumns', growColumns, {
  reads: (j) =>
    [j.across, ...(j.cutOut ? [j.cutOut] : [])].map((array) =>
      columnsPart(array, j.width, j.height, j.from, j.to),
    ),
  writes: (j) => [columnsPart(j.out, j.width, j.height, j.from, j.to)],
});

/** The mask grown by `reach` pixels every way (a square), its rows then its columns cut as `cut`; without what is in `cutOut` when given (`ringOf`). */
export function* growPlan(
  mask: Mask,
  width: number,
  height: number,
  reach: number,
  cut: Cut,
  cutOut?: Mask,
): Plan<Mask> {
  const shared = shareable(mask, cut);
  const across = make(Uint8Array, width * height, cut);
  yield batch(
    growRowsTask,
    rangesOf(height, cut.bands).map(([from, to]) => ({
      mask: shared,
      width,
      reach,
      across,
      from,
      to,
    })),
  );
  const out = make(Uint8Array, width * height, cut);
  const without = cutOut && shareable(cutOut, cut);
  yield batch(
    growColumnsTask,
    rangesOf(width, cut.bands).map(([from, to]) => ({
      across,
      out,
      width,
      height,
      reach,
      cutOut: without,
      from,
      to,
    })),
  );
  return out;
}

/** The pixels just around a mask: within `reach` of it, not in it. */
export const ringOf = (
  mask: Mask,
  width: number,
  height: number,
  reach: number,
): Mask => runPlan(growPlan(mask, width, height, reach, WHOLE, mask));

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
  /** The ring as a plan (`ring` gives what it made). */
  ringPlan: () => Plan<Mask>;
};

/**
 * The reading of the part of `picture` the measures of `part` read, its
 * passes cut as `cut`; null when the part is empty.
 */
export function partReading(
  picture: Pixels,
  part: Mask,
  cut = WHOLE,
): PartReading | null {
  const { width, height } = picture;
  const box = maskBox(part, width, height);
  if (!box) return null;
  const reach = ringReach(width, height);
  const crop = cropAround(box, reach, width, height);
  const inside = shareable(cropValues(part, width, crop), cut);
  const ringPlan = oncePlan(() =>
    growPlan(inside, crop.width, crop.height, reach, cut, inside),
  );
  return {
    reading: readingOf(picture, crop, cut),
    part: inside,
    reach,
    ring: () => runPlan(ringPlan()),
    ringPlan,
  };
}

/**
 * `partReading` with what `plans` of it ask for (its reading's passes,
 * `ring`) worked out by `runner` first: a measure of the part then reads
 * them as they are.
 */
export async function partReadingOn(
  picture: Pixels,
  part: Mask,
  runner: Runner,
  plans: ('pixels' | 'half' | 'flat' | 'bands' | 'ring')[],
): Promise<PartReading | null> {
  const around = partReading(picture, part, runner);
  if (!around) return null;
  for (const name of plans) {
    const plan: Plan<unknown> =
      name === 'ring' ? around.ringPlan() : around.reading.plans[name]();
    await runPlanOn(plan, runner);
  }
  return around;
}
