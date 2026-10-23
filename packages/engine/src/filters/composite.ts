import { boxBlur } from '../core/box-blur';
import { type ColorStats, colorStats, matchColors } from '../core/color-match';
import {
  byteOfLinear,
  LINEAR_OF_BYTE,
  linearOfOklab,
  oklabOf,
} from '../core/color-space';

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
 * background the picture under the layer.
 */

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
 * fully opaque), every other pixel each way. 0 with too few.
 */
export function noiseLevel(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  channel: number,
): number {
  const sizes = new Uint32Array(4081);
  let total = 0;
  const at = (x: number, y: number) => data[(y * width + x) * 4 + channel];
  const solid = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (data[((y + dy) * width + x + dx) * 4 + 3] < 255) return false;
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
      sizes[size]++;
      total++;
    }
  }
  if (total < 64) return 0;
  let seen = 0;
  for (let size = 0; size < sizes.length; size++) {
    seen += sizes[size];
    if (seen >= total / 4) return size / 6 / QUARTER;
  }
  return 0;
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

/**
 * Grain matching on `subject` in place, channel by channel: where it is
 * cleaner than `background`, grain added (the same for a seed and a place
 * every time) to the background's σ; where it is noisier, a little of the
 * mean round each pixel (of its opaque neighbors) mixed in to bring it
 * down, as `noiseLevel` reads it. `amount` 0–1 of the way. Its σs
 * before, red, green and blue, and the background's.
 */
export function matchGrain(
  subject: Uint8ClampedArray,
  background: Uint8ClampedArray,
  width: number,
  height: number,
  { amount, seed }: { amount: number; seed: number },
): { subject: number[]; background: number[] } {
  const own = [0, 1, 2].map((c) => noiseLevel(subject, width, height, c));
  const theirs = [0, 1, 2].map((c) => noiseLevel(background, width, height, c));
  if (amount <= 0) return { subject: own, background: theirs };
  const source = subject.slice();
  for (let c = 0; c < 3; c++) {
    const mine = own[c];
    const target = theirs[c];
    if (!(mine > 0) && !(target > 0)) continue;
    if (target > mine) {
      const add = Math.sqrt(target * target - mine * mine) * amount;
      if (add < 0.05) continue;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (source[i + 3] === 0) continue;
          subject[i + c] = Math.round(
            source[i + c] + add * gaussian(x, y, seed * 31 + c),
          );
        }
      }
    } else if (mine > 0) {
      const t = softening(target / mine) * amount;
      if (t < 1e-3) continue;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (source[i + 3] === 0) continue;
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
          subject[i + c] = Math.round(
            source[i + c] + (mean - source[i + c]) * t,
          );
        }
      }
    }
  }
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
  const reach = Math.ceil(sigma0 * 3) + 1;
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
      if (size >= 3) slopes.push(size);
    }
  }
  if (slopes.length < MIN_EDGES) return null;
  slopes.sort((a, b) => a - b);
  const strong = Math.max(
    3,
    0.3 * slopes[Math.floor((slopes.length - 1) * 0.995)],
  );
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
  data: Uint8ClampedArray,
  width: number,
  height: number,
  use: (i: number, reach: number) => boolean = () => true,
): number | null {
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) {
    light[i] =
      0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  const first = blurAt(light, width, height, use, 1.5);
  if (first === null) return null;
  return blurAt(light, width, height, use, Math.min(16, Math.max(1.5, first)));
}

/**
 * Focus matching on `subject` in place: reads the blur of its edges
 * (well inside it, clear of its outline) and of the background's round
 * it, and blurs it, outline too, by what the background has more,
 * × `amount` (0–1). Returns that blur, σ in pixels: 0 when the subject is
 * as soft already, or either has too few edges to read.
 */
export function matchFocus(
  subject: Uint8ClampedArray,
  background: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number,
): number {
  if (amount <= 0) return 0;
  // The subject's box, and round it as far again as half its size.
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
  const margin = Math.ceil(Math.max(right - left, bottom - top) / 2) + 8;
  const crop = {
    x: Math.max(0, left - margin),
    y: Math.max(0, top - margin),
    right: Math.min(width, right + margin + 1),
    bottom: Math.min(height, bottom + margin + 1),
  };
  const w = crop.right - crop.x;
  const h = crop.bottom - crop.y;
  const part = (from: Uint8ClampedArray) => {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const start = ((crop.y + y) * width + crop.x) * 4;
      out.set(from.subarray(start, start + w * 4), y * w * 4);
    }
    return out;
  };
  const own = part(subject);
  // Opaque all round: a running count of opaque pixels to ask boxes of.
  const solid = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += own[(y * w + x) * 4 + 3] === 255 ? 1 : 0;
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
  const theirs = edgeBlur(part(background), w, h);
  const mine = edgeBlur(own, w, h, inside);
  if (theirs === null || mine === null || theirs <= mine) return 0;
  const sigma = Math.sqrt(theirs * theirs - mine * mine) * amount;
  if (sigma < 0.3) return 0;
  // Blurred premultiplied, over the box and as far as the blur reaches.
  const spread = Math.ceil(sigma * 3) + 2;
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
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const to = ((by + y) * width + bx + x) * 4;
      const from = (y * bw + x) * 4;
      const a = plane[from + 3];
      if (a < 1 / 512) {
        subject[to + 3] = 0;
        continue;
      }
      subject[to] = Math.round(plane[from] / a);
      subject[to + 1] = Math.round(plane[from + 1] / a);
      subject[to + 2] = Math.round(plane[from + 2] / a);
      subject[to + 3] = Math.round(a * 255);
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
  subject: Uint8ClampedArray,
  background: Uint8ClampedArray,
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

/**
 * Harmonization on `subject` in place: its colors and light moved toward
 * the background's numbers by `strength` (Match Color's transfer), then
 * the sliders. Its coverage stays as it is.
 */
export function harmonize(
  subject: Uint8ClampedArray,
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
  const { brightness, saturation, cyanRed, magentaGreen, yellowBlue } =
    settings;
  if (!brightness && !saturation && !cyanRed && !magentaGreen && !yellowBlue) {
    return;
  }
  const scale = 1 + saturation / 50;
  const moveA =
    ((cyanRed * TOWARD.red[0] +
      magentaGreen * TOWARD.green[0] +
      yellowBlue * TOWARD.blue[0]) /
      50) *
    COLOR_SHIFT;
  const moveB =
    ((cyanRed * TOWARD.red[1] +
      magentaGreen * TOWARD.green[1] +
      yellowBlue * TOWARD.blue[1]) /
      50) *
    COLOR_SHIFT;
  const moveL = (brightness / 50) * LIGHT_SHIFT;
  const lab = [0, 0, 0];
  const rgb = [0, 0, 0];
  for (let i = 0; i < subject.length; i += 4) {
    if (!subject[i + 3]) continue;
    oklabOf(
      LINEAR_OF_BYTE[subject[i]],
      LINEAR_OF_BYTE[subject[i + 1]],
      LINEAR_OF_BYTE[subject[i + 2]],
      lab,
    );
    linearOfOklab(
      Math.max(0, lab[0] + moveL),
      lab[1] * scale + moveA,
      lab[2] * scale + moveB,
      rgb,
    );
    subject[i] = byteOfLinear(rgb[0]);
    subject[i + 1] = byteOfLinear(rgb[1]);
    subject[i + 2] = byteOfLinear(rgb[2]);
  }
}
