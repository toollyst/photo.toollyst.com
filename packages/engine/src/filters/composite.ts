import {
  type ColorStats,
  colorStats,
  type Levels,
  levelsOfLight,
  lightGains,
  lightIn,
  lightOfLevels,
  matchColors,
  relight,
} from '../core/color/color-match';
import { linearOfOklab, oklabOf } from '../core/color/color-space';
import { boxBlur } from '../core/pixels/box-blur';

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
/** A square of so many of the mask's sizes a side is told of together, when this many of them count. */
const PATCH = 8;
const ENOUGH = 48;
/** With fewer squares than this, all their sizes are told of at once. */
const FEW = 16;
/** The evenest squares' share: what is even there is noise, not what the picture is of. */
const EVENEST = 0.1;
/** What the evenest tenth of squares of nothing but noise fall short of it by. */
const SHORT = 1.12;

/** Whether noise can be read at a level: at white and black it is cut off. */
const UNCUT = [1.5, 253.5] as const;

/**
 * The white noise in one channel (0 red, 1 green, 2 blue) of RGBA `data`:
 * its σ in levels, from Immerkær's mask (a Laplacian blind to slopes, its
 * weights' squares summing to 36) at every other pixel each way, only
 * where `solid` (the 3 × 3 round each pixel fully opaque) and not at white
 * or black (`noiseOfSizes`).
 */
export function noiseLevel(
  data: Levels,
  width: number,
  height: number,
  channel: number,
): number {
  const across = Math.max(0, Math.floor((width - 1) / 2));
  const down = Math.max(0, Math.floor((height - 1) / 2));
  const sizes = new Float32Array(across * down).fill(-1);
  const at = (x: number, y: number) => data[(y * width + x) * 4 + channel];
  const solid = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (data[((y + dy) * width + x + dx) * 4 + 3] < SOLID) return false;
      }
    }
    return true;
  };
  for (let j = 0; j < down; j++) {
    for (let i = 0; i < across; i++) {
      const [x, y] = [2 * i + 1, 2 * j + 1];
      const own = at(x, y);
      if (own < UNCUT[0] || own > UNCUT[1] || !solid(x, y)) continue;
      sizes[j * across + i] = Math.abs(
        at(x - 1, y - 1) +
          at(x + 1, y - 1) +
          at(x - 1, y + 1) +
          at(x + 1, y + 1) -
          2 * (at(x, y - 1) + at(x - 1, y) + at(x + 1, y) + at(x, y + 1)) +
          4 * own,
      );
    }
  }
  return noiseOfSizes(sizes, across);
}

/**
 * `noiseLevel` from its mask's sizes (levels), in rows of `across`, less
 * than 0 where none was read: told by the evenest squares of the picture,
 * so grass and stone are not taken for noise; with few squares, by the
 * size a quarter of all are under. 0 with too few to tell.
 */
export function noiseOfSizes(
  sizes: Float64Array | Float32Array,
  across: number,
): number {
  const down = across ? Math.floor(sizes.length / across) : 0;
  const patches: number[] = [];
  for (let top = 0; top + PATCH <= down; top += PATCH) {
    for (let left = 0; left + PATCH <= across; left += PATCH) {
      let [count, squares] = [0, 0];
      for (let y = top; y < top + PATCH; y++) {
        for (let x = left; x < left + PATCH; x++) {
          const size = sizes[y * across + x];
          if (size < 0) continue;
          count++;
          squares += size * size;
        }
      }
      if (count >= ENOUGH) patches.push(Math.sqrt(squares / count) / 6);
    }
  }
  if (patches.length >= FEW) {
    patches.sort((a, b) => a - b);
    return patches[Math.floor((patches.length - 1) * EVENEST)] * SHORT;
  }
  const read = sizes.filter((size) => size >= 0);
  if (read.length < 64) return 0;
  read.sort();
  return read[Math.ceil(read.length / 4) - 1] / 6 / QUARTER;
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

/** What grain matching does to a channel: adds grain of a σ (levels), or mixes in its 3 × 3 mean where a pixel is off it by no more than noise of a σ is. */
export type GrainMove =
  | { add: number }
  | { soften: number; noise: number }
  | null;

/** Off by no more σs than the first, a pixel is noise; by the second, it is all the picture's. */
export const NOISY = [2.5, 5] as const;

/** How much of the way to its mean a pixel `off` it goes, 0–1. */
const noisy = (off: number, noise: number) => {
  const [all, none] = NOISY;
  const t = (none - Math.abs(off) / noise) / (none - all);
  return t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t);
};

/**
 * What grain matching does to each channel (red, green, blue), from the
 * subject's σs and the background's (`noiseLevel`), `amount` 0–1 of the
 * way: where it is cleaner, grain added to the background's σ; where it
 * is noisier, enough of the mean round each pixel to bring it down, as
 * `noiseLevel` reads it, its edges and texture kept. Null where it does nothing.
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
    return soften < 1e-3 ? null : { soften, noise: mine };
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
        const off = mean - source[i + c];
        subject[i + c] = put(
          source[i + c] + off * move.soften * noisy(off, move.noise),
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

/** Fewer strong edges than this and a picture's blur is not read. */
const MIN_EDGES = 30;
/** A blur read past this is as good as no edge: pixels. */
const MOST_BLUR = 64;

/** `plane` (one float a pixel) blurred by a true Gaussian of `sigma`, edges clamped. */
function gaussianPlane(
  plane: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  const radius = Math.ceil(sigma * 3);
  const kernel = new Float32Array(radius * 2 + 1);
  let total = 0;
  for (let k = -radius; k <= radius; k++) {
    kernel[k + radius] = Math.exp(-(k * k) / (2 * sigma * sigma));
    total += kernel[k + radius];
  }
  for (let k = 0; k < kernel.length; k++) kernel[k] /= total;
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
 * true (`reach`: how far round the pixel the reading looks), those less
 * steep than `least` left out, as a Gaussian's σ in pixels, read by
 * blurring once more by `sigma0`: at an edge blurred by σ its slope falls
 * by √(σ² + σ0²) / σ (Zhuo and Sim).
 */
function blurAt(
  light: Float32Array,
  width: number,
  height: number,
  use: (i: number, reach: number) => boolean,
  sigma0: number,
  least: number,
): number | null {
  const soft = gaussianPlane(light, width, height, sigma0);
  const reach = Math.ceil(sigma0 * 3) + 1;
  /** How steep a plane is at a pixel inside its edge. */
  const steep = (plane: Float32Array, i: number) => {
    const across = plane[i + 1] - plane[i - 1];
    const down = plane[i + width] - plane[i - width];
    return Math.sqrt(across * across + down * down) / 2;
  };
  // Every slope that might be an edge, for the threshold.
  const slopes = new Float32Array(width * height);
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const size = steep(light, i);
      if (size >= least && use(i, reach)) slopes[count++] = size;
    }
  }
  if (count < MIN_EDGES) return null;
  const sorted = slopes.subarray(0, count).sort();
  const strong = Math.max(least, 0.3 * sorted[Math.floor((count - 1) * 0.995)]);
  const blurs: number[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      const size = steep(light, i);
      if (size < strong || !use(i, reach)) continue;
      // Only the middle of an edge: no steeper along its slope.
      const across = Math.abs(light[i + 1] - light[i - 1]);
      const down = Math.abs(light[i + width] - light[i - width]);
      const next = across >= down ? 1 : width;
      if (size < steep(light, i - next) || size < steep(light, i + next)) {
        continue;
      }
      const ratio = size / Math.max(steep(soft, i), 1e-6);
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
  return blurTwice(lightOf(data, width * height), width, height, use);
}

/** How light each pixel is, in levels. */
function lightOf(data: Levels, count: number): Float32Array {
  const light = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    light[i] =
      0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  return light;
}

/** Less steep than this, in levels a pixel, is no edge where noise isn't known. */
const LEAST_STEEP = 3;

function blurTwice(
  light: Float32Array,
  width: number,
  height: number,
  use: (i: number, reach: number) => boolean,
  least = LEAST_STEEP,
): number | null {
  const first = blurAt(light, width, height, use, 1.5, least);
  if (first === null) return null;
  const again = Math.min(16, Math.max(1.5, first));
  return blurAt(light, width, height, use, again, least);
}

/** Blurs (σ) that quiet noise before edges are read in it: the least that does is taken, else the last. */
const QUIETING = [0, 1, 2, 4, 8];
/** Noise is quiet when an edge is this many times as steep as it. */
const QUIET = 20;
/** No more pixels than this are looked at for that. */
const LOOKED_AT = 200_000;

/**
 * The noise in `light` (its standard deviation), whatever straight edges
 * and even slopes there are: half of what is left of each pixel by a
 * kernel that takes both away (Immerkær's), of pixels `step` apart: as far
 * as grain of some size or blurred noise needs to differ.
 */
function noiseIn(
  light: Float32Array,
  width: number,
  height: number,
  step: number,
): number {
  const left: number[] = [];
  const skip = Math.max(1, Math.ceil((width * height) / LOOKED_AT));
  for (let i = step * width; i < width * (height - step); i += skip) {
    const x = i % width;
    if (x < step || x >= width - step) continue;
    const row = (at: number, own: number) =>
      own * light[at] - (own / 2) * (light[at - step] + light[at + step]);
    left.push(
      Math.abs(row(i, 4) - row(i - step * width, 2) - row(i + step * width, 2)),
    );
  }
  if (!left.length) return 0;
  left.sort((a, b) => a - b);
  // The kernel makes 6 of 1, and half of what is normal is within 0.6745 of it.
  return left[Math.floor(left.length / 2)] / (6 * 0.6745);
}

/** How steep the steepest edges are, all but a few of them. */
function steepest(
  light: Float32Array,
  width: number,
  height: number,
  use: (i: number, reach: number) => boolean,
): number {
  const skip = Math.max(1, Math.ceil((width * height) / LOOKED_AT));
  const slopes = new Float32Array(Math.ceil((width * height) / skip));
  let count = 0;
  for (let i = width + 1; i < width * (height - 1) - 1; i += skip) {
    const x = i % width;
    if (x === 0 || x === width - 1 || !use(i, 1)) continue;
    const across = light[i + 1] - light[i - 1];
    const down = light[i + width] - light[i - width];
    slopes[count++] = Math.sqrt(across * across + down * down) / 2;
  }
  const sorted = slopes.subarray(0, count).sort();
  return count ? sorted[Math.floor((count - 1) * 0.995)] : 0;
}

/**
 * `edgeBlur` of a picture that may be noisy: noise has an edge at every
 * pixel, as sharp as can be, and what is out of focus behind it would be
 * read as sharp. It is blurred until its edges stand out, and that blur is
 * taken off what is read.
 */
export function edgeBlurInNoise(
  data: Levels,
  width: number,
  height: number,
  use: (i: number, reach: number) => boolean = () => true,
): number | null {
  const light = lightOf(data, width * height);
  for (const quieting of QUIETING) {
    const plane = quieting
      ? gaussianPlane(light, width, height, quieting)
      : light;
    // How steep its noise is: from a pixel to the next, or as blurred.
    const noise = noiseIn(plane, width, height, Math.max(2, 2 * quieting));
    const steep = noise / (Math.SQRT2 * Math.max(1, quieting));
    const isLast = quieting === QUIETING.at(-1);
    // A blurred plane's pixel is of what is round it too.
    const far = Math.ceil(quieting * 3);
    const within = (i: number, reach: number) => use(i, reach + far);
    if (!isLast && steepest(plane, width, height, within) < QUIET * steep) {
      continue;
    }
    // So far out of focus, an edge is a gentle slope: any over the noise is one.
    const least = Math.max(1, 6 * steep);
    const read = blurTwice(plane, width, height, within, least);
    return read && Math.sqrt(Math.max(0, read ** 2 - quieting ** 2));
  }
  return null;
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

/** Whether all is opaque so far round a pixel: by a running count of opaque pixels to ask boxes of. */
function solidRound(data: Levels, w: number, h: number) {
  const solid = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[(y * w + x) * 4 + 3] >= SOLID ? 1 : 0;
      solid[(y + 1) * (w + 1) + x + 1] = solid[y * (w + 1) + x + 1] + row;
    }
  }
  return (i: number, reach: number) => {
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
}

/** Tiles a side a large picture's edges are read in, and how many pixels a side each is: plenty for a median. */
const TILES = 3;
const TILE = 320;

/**
 * A few tiles of a picture larger than they are together, laid side by
 * side, spread evenly over it, so reading its edges takes no longer on more
 * pixels; and whether a pixel of them is so far (`reach`) from a tile's
 * edge. A picture no larger is itself.
 */
function tilesOf(data: Levels, w: number, h: number) {
  const side = TILES * TILE;
  if (w * h <= side * side || w < side || h < side) {
    return { data, w, h, within: () => true };
  }
  const tiles = sameKind(data, side * side * 4);
  const from = (tile: number, length: number) =>
    Math.round((tile * (length - TILE)) / (TILES - 1));
  for (let y = 0; y < side; y++) {
    const row = from(Math.floor(y / TILE), h) + (y % TILE);
    for (let tile = 0; tile < TILES; tile++) {
      const start = (row * w + from(tile, w)) * 4;
      tiles.set(
        data.subarray(start, start + TILE * 4),
        (y * side + tile * TILE) * 4,
      );
    }
  }
  const clear = (at: number, reach: number) =>
    at % TILE >= reach && at % TILE < TILE - reach;
  return {
    data: tiles,
    w: side,
    h: side,
    within: (i: number, reach: number) =>
      clear(i % side, reach) && clear(Math.floor(i / side), reach),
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
  const there = tilesOf(background, w, h);
  const here = tilesOf(own, w, h);
  const solid = solidRound(here.data, here.w, here.h);
  const theirs = edgeBlurInNoise(there.data, there.w, there.h, there.within);
  const mine = edgeBlur(
    here.data,
    here.w,
    here.h,
    (i, reach) => here.within(i, reach) && solid(i, reach),
  );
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

/** Of a place and a thing put there: no more than these, or a black cat would be a gray one. */
const OF_PLACES = { light: 2.5, tint: 1.6 };

/**
 * How much stronger each of red, green and blue shines where a subject is
 * put than where it was taken, by `strength` (0–1): the light the
 * background round it is in (a box round it, as far again each way) to the
 * light the subject is in. Dark things stay dark in it. Null when either
 * has too little to tell.
 */
export function harmonyGains(
  subject: Levels,
  background: Levels,
  width: number,
  height: number,
  strength: number,
): [number, number, number] | null {
  const own = lightIn({ width, height, data: subject });
  if (!own) return null;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let i = 0; i < width * height; i++) {
    if (subject[i * 4 + 3] < SOLID / 2) continue;
    const x = i % width;
    const y = (i - x) / width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const far = Math.max(right - left, bottom - top) + 1;
  const round = Float32Array.from({ length: width * height }, (_, i) => {
    const x = i % width;
    const y = (i - x) / width;
    return x >= left - far &&
      x <= right + far &&
      y >= top - far &&
      y <= bottom + far
      ? 1 - subject[i * 4 + 3] / 255
      : 0;
  });
  const there =
    lightIn({ width, height, data: background }, round) ??
    lightIn({ width, height, data: background });
  if (!there) return null;
  const amounts = { light: strength, color: strength };
  return lightGains(own, there, amounts, OF_PLACES);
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
 * the background's numbers by `strength` (Match Color's transfer), or lit
 * by `gains` (`harmonyGains`), then the sliders (`harmonySliders`). Its coverage stays as it is. Bytes are
 * rounded and clipped after each; floats (levels) never.
 */
export function harmonize(
  subject: Levels,
  stats: { own: ColorStats; reference: ColorStats } | null,
  settings: Harmonize,
  gains?: readonly number[] | null,
) {
  if (gains) relight(subject, gains);
  else if (stats && settings.strength > 0) {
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
