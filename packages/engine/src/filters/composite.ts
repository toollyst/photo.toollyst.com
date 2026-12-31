import {
  type ColorStats,
  colorStats,
  type Levels,
  levelsOfLight,
  lightOfLevels,
  matchColors,
} from '../core/color/color-match';
import { linearOfOklab, oklabOf } from '../core/color/color-space';
import { boxBlur } from '../core/pixels/box-blur';
import { valueAtPlace } from '../core/select';

/*
 * A cut-out made to sit in a new background, no model: light wrap (the
 * background's light spilling over the subject's edge, as it does round
 * anything lit from behind), grain matching (the subject's noise made
 * the background's: grain added where it is cleaner, softened where it is
 * noisier), focus matching (the subject blurred to the background's
 * focus, read at the edges of both) and a cast shadow (its silhouette laid
 * on the ground) and harmonization (Photoshop's Harmonization: the
 * subject's colors and light moved toward the background's). Plain
 * arithmetic on RGBA bytes: the subject is what a layer holds so far, the
 * background the picture under the layer. Grain, focus and harmonization
 * also take the GPU engine's floats in levels (0–255, unrounded, past
 * either end), and leave them unrounded.
 */

/** A level as `data` holds it: a byte rounded (and clipped), a float as it is. */
const putOf = (data: Levels) =>
  data instanceof Float32Array ? (v: number) => v : Math.round;

/** An empty array of `data`'s kind. */
const sameKind = (data: Levels, length: number): Levels =>
  data instanceof Float32Array
    ? new Float32Array(length)
    : new Uint8ClampedArray(length);

/** A pixel's alpha shows it whole, as a byte rounds it (255). */
const SOLID = 254.5;

export type LightWrap = {
  /** How far in from the subject's edge it reaches, pixels. */
  reach: number;
  /** How soft the background's light is (its blur), pixels. */
  soften: number;
  /** 0–1. */
  amount: number;
  /** Screen adds the light; normal lays the background's colors over. */
  mode: 'screen' | 'normal';
};

/**
 * Light wrap on `subject` in place: within `reach` of its edge, the
 * background round it (blurred, only where it shows, not behind the
 * subject) laid over, most at the edge. Its coverage stays as it is.
 */
export function lightWrap(
  subject: Uint8ClampedArray,
  background: Uint8ClampedArray,
  width: number,
  height: number,
  wrap: LightWrap,
): void {
  if (wrap.amount <= 0 || wrap.reach <= 0) return;
  const count = width * height;
  // How much of the subject is round each pixel: 1 deep inside.
  const inside = new Float32Array(count);
  for (let i = 0; i < count; i++) inside[i] = subject[i * 4 + 3] / 255;
  boxBlur(inside, width, height, wrap.reach / 2, 1);
  // The background where it shows, blurred, over how much of it shows.
  const light = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const shows = 1 - subject[i * 4 + 3] / 255;
    light[i * 4] = background[i * 4] * shows;
    light[i * 4 + 1] = background[i * 4 + 1] * shows;
    light[i * 4 + 2] = background[i * 4 + 2] * shows;
    light[i * 4 + 3] = shows;
  }
  boxBlur(light, width, height, Math.max(wrap.soften, wrap.reach / 2), 4);
  for (let i = 0; i < count; i++) {
    const at = i * 4;
    if (subject[at + 3] === 0) continue;
    const shows = light[at + 3];
    if (shows < 1e-3) continue;
    const edge = Math.min(1, Math.max(0, 2 * (1 - inside[i])));
    const w = wrap.amount * edge;
    if (w <= 0) continue;
    for (let c = 0; c < 3; c++) {
      const own = subject[at + c] / 255;
      const lit = light[at + c] / shows / 255;
      const mixed = wrap.mode === 'screen' ? own + lit * (1 - own) : lit;
      subject[at + c] = Math.round((own + (mixed - own) * w) * 255);
    }
  }
}

/** The 25th percentile of |N(0, 1)|: a white noise's σ from a low share of its sizes. */
const QUARTER = 0.318639;

/**
 * The white noise in one channel (0 red, 1 green, 2 blue) of RGBA `data`:
 * its σ in levels, from Immerkær's mask (a Laplacian blind to slopes, its
 * weights' squares summing to 36), by its lower quarter so edges and
 * texture count little. Only where `solid` (the 3 × 3 round each pixel
 * fully opaque), every other pixel each way. 0 with too few. Bytes are
 * counted into whole levels; floats (levels, unrounded) are sorted for
 * the same quarter (`noiseOfSizes`).
 */
export function noiseLevel(
  data: Levels,
  width: number,
  height: number,
  channel: number,
): number {
  const counts = data instanceof Float32Array ? null : new Uint32Array(4081);
  const floats: number[] = [];
  let total = 0;
  const at = (x: number, y: number) => data[(y * width + x) * 4 + channel];
  const solid = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (data[((y + dy) * width + x + dx) * 4 + 3] < SOLID) return false;
      }
    }
    return true;
  };
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      if (!solid(x, y)) continue;
      const size = Math.abs(
        at(x - 1, y - 1) +
          at(x + 1, y - 1) +
          at(x - 1, y + 1) +
          at(x + 1, y + 1) -
          2 * (at(x, y - 1) + at(x - 1, y) + at(x + 1, y) + at(x, y + 1)) +
          4 * at(x, y),
      );
      if (counts) counts[size]++;
      else floats.push(size);
      total++;
    }
  }
  if (!counts) return noiseOfSizes(Float64Array.from(floats));
  if (total < 64) return 0;
  let seen = 0;
  for (let size = 0; size < counts.length; size++) {
    seen += counts[size];
    if (seen >= total / 4) return size / 6 / QUARTER;
  }
  return 0;
}

/**
 * `noiseLevel` from its mask's sizes (levels) at the pixels it reads: the
 * smallest size a quarter of them reach, as a σ. 0 with too few. The GPU
 * engine's floats (six million a channel at 24 MP) are counted to it, the
 * same value sorting gives; doubles are sorted, in place.
 */
export function noiseOfSizes(sizes: Float64Array | Float32Array): number {
  if (sizes.length < 64) return 0;
  const place = Math.ceil(sizes.length / 4) - 1;
  const size =
    sizes instanceof Float32Array
      ? valueAtPlace(sizes, place)
      : sizes.sort()[place];
  return size / 6 / QUARTER;
}

/**
 * How much of a 3 × 3 mean to mix in (0–1) for `noiseLevel` to read a
 * white noise `factor` as strong. Mixed by t, the mask's response is
 * (1 − t)·N + t·(N * mean), whose weights' squares sum to
 * 36(1 − t)² + 8t(1 − t)/9 + 16t²/81 (the mask and the mean are both
 * outer products of rows: [1, −2, 1] and [1, 1, 1]).
 */
function softening(factor: number): number {
  const read = (t: number) =>
    Math.sqrt(36 * (1 - t) ** 2 + (8 * t * (1 - t)) / 9 + (16 * t * t) / 81) /
    6;
  if (factor <= read(1)) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 30; i++) {
    const t = (low + high) / 2;
    if (read(t) > factor) low = t;
    else high = t;
  }
  return (low + high) / 2;
}

/** An integer well mixed (lowbias32): neighbors share nothing. */
function mixed(value: number): number {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A number 0–1 for a place and a use, the same every time; white noise. */
const uniform = (x: number, y: number, salt: number) =>
  mixed(mixed(mixed(salt) ^ x) ^ y) / 4294967296;

/** A standard normal number for a place and a use, the same every time. */
function gaussian(x: number, y: number, salt: number): number {
  const u = Math.max(1e-9, uniform(x, y, salt * 2));
  const v = uniform(x, y, salt * 2 + 1);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** What grain matching does to a channel: adds grain of a σ (levels), or mixes in its 3 × 3 mean. */
export type GrainMove = { add: number } | { soften: number } | null;

/**
 * What grain matching does to each channel (red, green, blue), from the
 * subject's σs and the background's (`noiseLevel`), `amount` 0–1 of the
 * way: where it is cleaner, grain added to the background's σ; where it
 * is noisier, enough of the mean round each pixel to bring it down, as
 * `noiseLevel` reads it. Null where it does nothing.
 */
export function grainMoves(
  own: readonly number[],
  theirs: readonly number[],
  amount: number,
): GrainMove[] {
  return [0, 1, 2].map((c) => {
    const mine = own[c];
    const target = theirs[c];
    if (amount <= 0 || (!(mine > 0) && !(target > 0))) return null;
    if (target > mine) {
      const add = Math.sqrt(target * target - mine * mine) * amount;
      return add < 0.05 ? null : { add };
    }
    if (!(mine > 0)) return null;
    const soften = softening(target / mine) * amount;
    return soften < 1e-3 ? null : { soften };
  });
}

/** The grain grain matching adds to channel `c` at (x, y), for a seed: a standard normal number. */
export const grainAt = (x: number, y: number, seed: number, c: number) =>
  gaussian(x, y, seed * 31 + c);

/**
 * Grain matching on `subject` in place, channel by channel
 * (`grainMoves`): grain the same for a seed and a place every time, or a
 * little of the mean round each pixel (of its opaque neighbors). Its σs
 * before, red, green and blue, and the background's.
 */
export function matchGrain(
  subject: Levels,
  background: Levels,
  width: number,
  height: number,
  { amount, seed }: { amount: number; seed: number },
): { subject: number[]; background: number[] } {
  const own = [0, 1, 2].map((c) => noiseLevel(subject, width, height, c));
  const theirs = [0, 1, 2].map((c) => noiseLevel(background, width, height, c));
  if (amount <= 0) return { subject: own, background: theirs };
  const source = subject.slice();
  const put = putOf(subject);
  grainMoves(own, theirs, amount).forEach((move, c) => {
    if (!move) return;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (source[i + 3] === 0) continue;
        if ('add' in move) {
          subject[i + c] = put(
            source[i + c] + move.add * grainAt(x, y, seed, c),
          );
          continue;
        }
        let sum = 0;
        let weight = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const j = (ny * width + nx) * 4;
            const a = source[j + 3];
            sum += source[j + c] * a;
            weight += a;
          }
        }
        const mean = sum / weight;
        subject[i + c] = put(
          source[i + c] + (mean - source[i + c]) * move.soften,
        );
      }
    }
  });
  return { subject: own, background: theirs };
}

export type CastShadow = {
  /** Which way it falls on the picture, degrees counterclockwise from the right (90: away, up). */
  angle: number;
  /** How long it is, a share of the subject's height. */
  length: number;
  /** Its blur at its far end, pixels; none at the subject's foot. */
  softness: number;
  /** 0–1 at the foot. */
  opacity: number;
  /** 0–1: how much fainter it is at its far end. */
  fade: number;
  color: readonly [number, number, number];
};

/**
 * How a cast shadow falls: a point `h` pixels up the subject lands
 * `h × along` across and `h × up` up from its foot. Under 0.1 up it lies
 * flat along the foot and is not drawn.
 */
export function shadowFall({ angle, length }: CastShadow) {
  const turn = (angle * Math.PI) / 180;
  return { along: Math.cos(turn) * length, up: Math.sin(turn) * length };
}

/**
 * A cast shadow under `subject`, in place: its silhouette laid on the
 * ground from its lowest row, a point `h` pixels up landing `h × length`
 * along `angle`; softer and fainter the further it falls. The shadow goes
 * under the subject (what is opaque stays as it is). Nothing when the
 * shadow would lie flat along its foot (within 6° of level).
 */
export function castShadow(
  subject: Uint8ClampedArray,
  width: number,
  height: number,
  shadow: CastShadow,
): void {
  const { along, up } = shadowFall(shadow);
  if (shadow.opacity <= 0 || Math.abs(up) < 0.1) return;
  const alpha = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height
      ? 0
      : subject[(y * width + x) * 4 + 3] / 255;
  // The subject's foot and top: its lowest and highest rows.
  let foot = -1;
  let top = -1;
  for (let y = 0; y < height && top < 0; y++) {
    for (let x = 0; x < width; x++) if (alpha(x, y) > 0.5) top = y;
  }
  for (let y = height - 1; y >= 0 && foot < 0; y--) {
    for (let x = 0; x < width; x++) if (alpha(x, y) > 0.5) foot = y;
  }
  if (foot < 0 || foot <= top) return;
  const tall = foot - top;
  /** Coverage at a point between pixels. */
  const sample = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    return (
      alpha(x0, y0) * (1 - fx) * (1 - fy) +
      alpha(x0 + 1, y0) * fx * (1 - fy) +
      alpha(x0, y0 + 1) * (1 - fx) * fy +
      alpha(x0 + 1, y0 + 1) * fx * fy
    );
  };
  const count = width * height;
  const laid = new Float32Array(count);
  const far = new Float32Array(count);
  // A row of the shadow covers 1 / |up| rows of the subject: all of them read.
  const reads = Math.min(8, Math.max(1, Math.ceil(1 / Math.abs(up))));
  for (let y = 0; y < height; y++) {
    const h = (foot - y) / up;
    if (h < 0 || h > tall) continue;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = 0; k < reads; k++) {
        const at = Math.min(tall, h + k / (reads * Math.abs(up)));
        sum += sample(x - at * along, foot - at);
      }
      const i = y * width + x;
      laid[i] = sum / reads;
      far[i] = h / tall;
    }
  }
  // Softer the further: the laid shadow at four blurs, picked by distance.
  const levels = [laid];
  for (let k = 1; k <= 3; k++) {
    const blurred = Float32Array.from(laid);
    boxBlur(blurred, width, height, (shadow.softness * k) / 3, 1);
    levels.push(blurred);
  }
  // How far a blurred edge reaches: past where the shadow's rows end.
  const reach = new Float32Array(far);
  boxBlur(reach, width, height, shadow.softness, 1);
  const [r, g, b] = shadow.color;
  for (let i = 0; i < count; i++) {
    const t = Math.min(1, Math.max(far[i], reach[i]));
    const level = t * 3;
    const low = Math.min(2, Math.floor(level));
    const mix = level - low;
    const cover = levels[low][i] * (1 - mix) + levels[low + 1][i] * mix;
    const shade = cover * shadow.opacity * (1 - shadow.fade * t);
    if (shade <= 0) continue;
    const at = i * 4;
    const own = subject[at + 3] / 255;
    const out = own + shade * (1 - own);
    if (out <= 0) continue;
    const under = (shade * (1 - own)) / out;
    subject[at] = Math.round(subject[at] * (1 - under) + r * under);
    subject[at + 1] = Math.round(subject[at + 1] * (1 - under) + g * under);
    subject[at + 2] = Math.round(subject[at + 2] * (1 - under) + b * under);
    subject[at + 3] = Math.round(out * 255);
  }
}

/*
 * How blurred a picture's edges are (`edgeBlur`), the numbers the GPU's
 * reading (`render/gpu/edge-blur.ts`) shares.
 */

/** Fewer strong edges than this and a picture's blur is not read. */
export const MIN_EDGES = 30;
/** A blur read past this is as good as no edge: pixels. */
export const MOST_BLUR = 64;
/** Levels a pixel an edge slopes by at least. */
export const LEAST_SLOPE = 3;
/** A strong edge: as steep as `LEAST_SLOPE`, and as the steepest (all but 0.5 %) this much. */
export const strongEdge = (steepest: number) =>
  Math.max(LEAST_SLOPE, 0.3 * steepest);
/** Where the steepest is among `count` slopes in order. */
export const steepestPlace = (count: number) => Math.floor((count - 1) * 0.995);
/** The blur a picture's edges are first read by, and the second time, by about as much as was read: where the reading is steadiest. */
export const FIRST_READ = 1.5;
export const secondRead = (first: number) =>
  Math.min(16, Math.max(FIRST_READ, first));
/** How far round a pixel a reading by `sigma` looks. */
export const readReach = (sigma: number) => Math.ceil(sigma * 3) + 1;

/** A true Gaussian of `sigma`, its weights summing to 1. */
export function gaussianKernel(sigma: number) {
  const radius = Math.ceil(sigma * 3);
  const kernel = new Float32Array(radius * 2 + 1);
  let total = 0;
  for (let k = -radius; k <= radius; k++) {
    kernel[k + radius] = Math.exp(-(k * k) / (2 * sigma * sigma));
    total += kernel[k + radius];
  }
  for (let k = 0; k < kernel.length; k++) kernel[k] /= total;
  return { kernel, radius };
}

/** `plane` (one float a pixel) blurred by a true Gaussian of `sigma`, edges clamped. */
function gaussianPlane(
  plane: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  const { kernel, radius } = gaussianKernel(sigma);
  const across = new Float32Array(plane.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const at = Math.min(width - 1, Math.max(0, x + k));
        sum += plane[row + at] * kernel[k + radius];
      }
      across[row + x] = sum;
    }
  }
  const out = new Float32Array(plane.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const at = Math.min(height - 1, Math.max(0, y + k));
        sum += across[at * width + x] * kernel[k + radius];
      }
      out[y * width + x] = sum;
    }
  }
  return out;
}

/**
 * The median blur at the strong edges of `light` where `use(i, reach)` is
 * true (`reach`: how far round the pixel the reading looks), as a
 * Gaussian's σ in pixels, read by blurring once more by `sigma0`: at an
 * edge blurred by σ its slope falls by √(σ² + σ0²) / σ (Zhuo and Sim).
 */
function blurAt(
  light: Float32Array,
  width: number,
  height: number,
  use: (i: number, reach: number) => boolean,
  sigma0: number,
): number | null {
  const soft = gaussianPlane(light, width, height, sigma0);
  const reach = readReach(sigma0);
  const slope = (plane: Float32Array, x: number, y: number) => {
    const i = y * width + x;
    const gx = (plane[i + 1] - plane[i - 1]) / 2;
    const gy = (plane[i + width] - plane[i - width]) / 2;
    return [gx, gy] as const;
  };
  // Every slope that might be an edge, for the threshold.
  const slopes: number[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (!use(i, reach)) continue;
      const [gx, gy] = slope(light, x, y);
      const size = Math.hypot(gx, gy);
      if (size >= LEAST_SLOPE) slopes.push(size);
    }
  }
  if (slopes.length < MIN_EDGES) return null;
  slopes.sort((a, b) => a - b);
  const strong = strongEdge(slopes[steepestPlace(slopes.length)]);
  const blurs: number[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      if (!use(i, reach)) continue;
      const [gx, gy] = slope(light, x, y);
      const size = Math.hypot(gx, gy);
      if (size < strong) continue;
      // Only the middle of an edge: no steeper along its slope.
      const [dx, dy] = Math.abs(gx) >= Math.abs(gy) ? [1, 0] : [0, 1];
      const before = Math.hypot(...slope(light, x - dx, y - dy));
      const after = Math.hypot(...slope(light, x + dx, y + dy));
      if (size < before || size < after) continue;
      const softer = Math.hypot(...slope(soft, x, y));
      const ratio = size / Math.max(softer, 1e-6);
      blurs.push(
        ratio <= 1.0001
          ? MOST_BLUR
          : Math.min(MOST_BLUR, sigma0 / Math.sqrt(ratio * ratio - 1)),
      );
    }
  }
  if (blurs.length < MIN_EDGES) return null;
  blurs.sort((a, b) => a - b);
  return blurs[Math.floor(blurs.length / 2)];
}

/**
 * How blurred the edges of `data` are where `use(i, reach)` is true, as
 * a Gaussian's σ in pixels (a sharp step reads under 1); `null` with too
 * few strong edges. Read twice: the second time blurring by about as much
 * as the first read, where the reading is steadiest.
 */
export function edgeBlur(
  data: Levels,
  width: number,
  height: number,
  use: (i: number, reach: number) => boolean = () => true,
): number | null {
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) {
    light[i] =
      0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  const first = blurAt(light, width, height, use, FIRST_READ);
  if (first === null) return null;
  return blurAt(light, width, height, use, secondRead(first));
}

/** A box in whole pixels: its first and last column and row. */
export type DrawnBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/**
 * Where focus matching reads both pictures: the subject's box (`drawn`)
 * and round it as far again as half its size, inside the picture.
 */
export function focusArea(drawn: DrawnBox, width: number, height: number) {
  const { left, top, right, bottom } = drawn;
  const margin = Math.ceil(Math.max(right - left, bottom - top) / 2) + 8;
  const x = Math.max(0, left - margin);
  const y = Math.max(0, top - margin);
  return {
    x,
    y,
    width: Math.min(width, right + margin + 1) - x,
    height: Math.min(height, bottom + margin + 1) - y,
  };
}

/**
 * How much focus matching blurs the subject, σ in pixels, from both
 * pictures' pixels in its `focusArea` (`w` × `h`): the blur of the
 * subject's edges (well inside it, clear of its outline) and of the
 * background's round it, what the background has more, × `amount` (0–1).
 * 0 when the subject is as soft already, or either has too few edges.
 */
export function focusBlur(
  own: Levels,
  background: Levels,
  w: number,
  h: number,
  amount: number,
): number {
  if (amount <= 0) return 0;
  // Opaque all round: a running count of opaque pixels to ask boxes of.
  const solid = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += own[(y * w + x) * 4 + 3] >= SOLID ? 1 : 0;
      solid[(y + 1) * (w + 1) + x + 1] = solid[y * (w + 1) + x + 1] + row;
    }
  }
  const inside = (i: number, reach: number) => {
    const x = i % w;
    const y = (i - x) / w;
    const x0 = Math.max(0, x - reach);
    const y0 = Math.max(0, y - reach);
    const x1 = Math.min(w, x + reach + 1);
    const y1 = Math.min(h, y + reach + 1);
    const count =
      solid[y1 * (w + 1) + x1] -
      solid[y0 * (w + 1) + x1] -
      solid[y1 * (w + 1) + x0] +
      solid[y0 * (w + 1) + x0];
    return count === (x1 - x0) * (y1 - y0);
  };
  const theirs = edgeBlur(background, w, h);
  const mine = edgeBlur(own, w, h, inside);
  return focusMove(mine, theirs, amount);
}

/** What focus matching blurs by, from how blurred the subject's edges and the background's are (`edgeBlur`): `focusBlur`. */
export function focusMove(
  mine: number | null,
  theirs: number | null,
  amount: number,
): number {
  if (theirs === null || mine === null || theirs <= mine) return 0;
  const sigma = Math.sqrt(theirs * theirs - mine * mine) * amount;
  return sigma < 0.3 ? 0 : sigma;
}

/** How far past the subject's box a focus blur of `sigma` reaches, pixels. */
export const focusSpread = (sigma: number) => Math.ceil(sigma * 3) + 2;

/** Alpha (0–1) below which a focus-blurred pixel is clear. */
export const FOCUS_FAINT = 1 / 512;

/**
 * Focus matching on `subject` in place (`focusBlur`): blurred, outline
 * too, premultiplied, over its box and as far as the blur reaches.
 * Returns that blur, σ in pixels: 0 when it does nothing.
 */
export function matchFocus(
  subject: Levels,
  background: Levels,
  width: number,
  height: number,
  amount: number,
): number {
  if (amount <= 0) return 0;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (subject[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return 0;
  const crop = focusArea({ left, top, right, bottom }, width, height);
  const part = (from: Levels) => {
    const out = sameKind(from, crop.width * crop.height * 4);
    for (let y = 0; y < crop.height; y++) {
      const start = ((crop.y + y) * width + crop.x) * 4;
      out.set(from.subarray(start, start + crop.width * 4), y * crop.width * 4);
    }
    return out;
  };
  const sigma = focusBlur(
    part(subject),
    part(background),
    crop.width,
    crop.height,
    amount,
  );
  if (!sigma) return 0;
  // Blurred premultiplied, over the box and as far as the blur reaches.
  const spread = focusSpread(sigma);
  const bx = Math.max(0, left - spread);
  const by = Math.max(0, top - spread);
  const bw = Math.min(width, right + spread + 1) - bx;
  const bh = Math.min(height, bottom + spread + 1) - by;
  const plane = new Float32Array(bw * bh * 4);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const from = ((by + y) * width + bx + x) * 4;
      const to = (y * bw + x) * 4;
      const a = subject[from + 3] / 255;
      plane[to] = subject[from] * a;
      plane[to + 1] = subject[from + 1] * a;
      plane[to + 2] = subject[from + 2] * a;
      plane[to + 3] = a;
    }
  }
  boxBlur(plane, bw, bh, sigma, 4);
  const put = putOf(subject);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const to = ((by + y) * width + bx + x) * 4;
      const from = (y * bw + x) * 4;
      const a = plane[from + 3];
      if (a < FOCUS_FAINT) {
        subject[to + 3] = 0;
        continue;
      }
      subject[to] = put(plane[from] / a);
      subject[to + 1] = put(plane[from + 1] / a);
      subject[to + 2] = put(plane[from + 2] / a);
      subject[to + 3] = put(a * 255);
    }
  }
  return sigma;
}

export type Harmonize = {
  /** How far the subject's colors and light move to the background's, 0–1. */
  strength: number;
  /** −50 to 50: darker or lighter. */
  brightness: number;
  /** −50 (gray) to 50 (twice as colorful). */
  saturation: number;
  /** −50 to 50, toward each slider's second color. */
  cyanRed: number;
  magentaGreen: number;
  yellowBlue: number;
};

/**
 * The numbers harmonization moves between: the subject's colors where it
 * shows, and the background's where the subject doesn't cover it (all of
 * it when the subject covers nearly everything). Both the same size, best
 * small copies, so a preview moves as the full size does. Null when either
 * has too little to count.
 */
export function harmonyStats(
  subject: Levels,
  background: Levels,
  width: number,
  height: number,
): { own: ColorStats; reference: ColorStats } | null {
  const own = colorStats({ width, height, data: subject }, false);
  const open = new Float32Array(width * height);
  for (let i = 0; i < open.length; i++) open[i] = 1 - subject[i * 4 + 3] / 255;
  const reference =
    colorStats({ width, height, data: background }, false, open) ??
    colorStats({ width, height, data: background }, false);
  return own && reference ? { own, reference } : null;
}

/** Each slider's second color, as a direction in Oklab's a and b. */
const TOWARD = (() => {
  const unit = (r: number, g: number, b: number) => {
    const lab = [0, 0, 0];
    oklabOf(r, g, b, lab);
    const length = Math.hypot(lab[1], lab[2]);
    return [lab[1] / length, lab[2] / length] as const;
  };
  return { red: unit(1, 0, 0), green: unit(0, 1, 0), blue: unit(0, 0, 1) };
})();

/** How far a slider at 50 moves: color in Oklab's a and b, lightness in L. */
const COLOR_SHIFT = 0.06;
const LIGHT_SHIFT = 0.1;

/** What harmonization's sliders do in Oklab: L moved, a and b scaled then moved. */
export type HarmonySliders = {
  moveL: number;
  scale: number;
  moveA: number;
  moveB: number;
};

/** The sliders' move, or null when they are all at 0. */
export function harmonySliders(settings: Harmonize): HarmonySliders | null {
  const { brightness, saturation, cyanRed, magentaGreen, yellowBlue } =
    settings;
  if (!brightness && !saturation && !cyanRed && !magentaGreen && !yellowBlue) {
    return null;
  }
  return {
    moveL: (brightness / 50) * LIGHT_SHIFT,
    scale: 1 + saturation / 50,
    moveA:
      ((cyanRed * TOWARD.red[0] +
        magentaGreen * TOWARD.green[0] +
        yellowBlue * TOWARD.blue[0]) /
        50) *
      COLOR_SHIFT,
    moveB:
      ((cyanRed * TOWARD.red[1] +
        magentaGreen * TOWARD.green[1] +
        yellowBlue * TOWARD.blue[1]) /
        50) *
      COLOR_SHIFT,
  };
}

/**
 * Harmonization on `subject` in place: its colors and light moved toward
 * the background's numbers by `strength` (Match Color's transfer), then
 * the sliders (`harmonySliders`). Its coverage stays as it is. Bytes are
 * rounded and clipped after each; floats (levels) never.
 */
export function harmonize(
  subject: Levels,
  stats: { own: ColorStats; reference: ColorStats } | null,
  settings: Harmonize,
) {
  if (stats && settings.strength > 0) {
    matchColors(subject, stats.own, stats.reference, {
      light: settings.strength,
      color: settings.strength,
      ignoreExtremes: false,
    });
  }
  const sliders = harmonySliders(settings);
  if (!sliders) return;
  const { moveL, scale, moveA, moveB } = sliders;
  const light = lightOfLevels(subject);
  const level = levelsOfLight(subject);
  const lab = [0, 0, 0];
  const rgb = [0, 0, 0];
  for (let i = 0; i < subject.length; i += 4) {
    if (!subject[i + 3]) continue;
    oklabOf(
      light(subject[i]),
      light(subject[i + 1]),
      light(subject[i + 2]),
      lab,
    );
    linearOfOklab(
      Math.max(0, lab[0] + moveL),
      lab[1] * scale + moveA,
      lab[2] * scale + moveB,
      rgb,
    );
    subject[i] = level(rgb[0]);
    subject[i + 1] = level(rgb[1]);
    subject[i + 2] = level(rgb[2]);
  }
}
