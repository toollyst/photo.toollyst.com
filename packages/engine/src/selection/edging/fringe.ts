import { boxMean, boxRadii } from '../../core/pixels/box-blur';
import type { Size } from '../../core/types';
import {
  FIRST_REACH,
  INSIDE,
  LAST_REACH,
  LEAST_WEIGHT,
  type NearColors,
  nearColors,
} from '../decontaminate';
import type { EdgeView } from '../edge';
import type { Steps } from './plane';
import { grown, type SeenAt, type SeenPicture, seenAt } from './seen-at';
import { type EdgePaint, type SeenMask, sampled } from './views';

/*
 * A selection on white or on black with the old background's color gone
 * from its edge, as it will be once it is a layer's mask (`decontaminate`):
 * that changes the photo's own colors, so where a pixel is partly selected
 * the view is not a cover over the photo but what comes of it, by the
 * layer's own arithmetic. Plain: the selection worker runs it, Vitest
 * checks it.
 */

/** Squares each reach is wide, at least: a color fetched from that far is as good as the same from its neighbor. */
const CELLS = 3;

/** Pixels gone over at once. */
const STRETCH = 1 << 17;
/** Rows of them, where each takes longer. */
const ROWS = 128;
/** And pixels a color is looked up for. */
const FOUND = 1 << 13;

const shortOf = ({ width, height }: Size) => Math.min(width, height);
const sigmaOf = (of: Size, reach: number) =>
  Math.max(1, (reach / 100) * shortOf(of));

/** What of the picture that shows a view is painted from, with room for what the first colors are fetched from. */
export function clothAt(size: Size, view: EdgeView): SeenAt {
  const { of, box } = seenAt(size, view, 0);
  const room = boxRadii(sigmaOf(of, FIRST_REACH)).reduce((a, b) => a + b, 0);
  return { of, box: grown(box, room, of) };
}

/** A part of a picture as a view of its own: its own pixels, one of the screen's each. */
export const viewOfPart = ({ of, box }: SeenAt, size: Size): EdgeView => ({
  width: box.width,
  height: box.height,
  left: -box.x,
  top: -box.y,
  scaleX: of.width / size.width,
  scaleY: of.height / size.height,
  line: 2,
});

/** What is wholly selected of a part of a picture, premultiplied, the mean of each square of `cell` pixels. */
function* insideBy(
  cell: number,
  rgba: Uint8Array | Uint8ClampedArray,
  mask: Uint8Array,
  { width, height }: Size,
) {
  const wide = Math.ceil(width / cell);
  const high = Math.ceil(height / cell);
  const data = new Float32Array(wide * high * 4);
  for (let y = 0, p = 0; y < height; y++) {
    const row = Math.floor(y / cell) * wide * 4;
    for (let x = 0; x < width; x += cell) {
      const o = row + (x / cell) * 4;
      let [red, green, blue, sum] = [0, 0, 0, 0];
      for (const end = p + Math.min(cell, width - x); p < end; p++) {
        if (mask[p] < INSIDE) continue;
        const weight = rgba[p * 4 + 3] / 255;
        red += rgba[p * 4] * weight;
        green += rgba[p * 4 + 1] * weight;
        blue += rgba[p * 4 + 2] * weight;
        sum += weight;
      }
      data[o] += red;
      data[o + 1] += green;
      data[o + 2] += blue;
      data[o + 3] += sum;
    }
    if (y % ROWS === ROWS - 1) yield;
  }
  const each = 1 / (cell * cell);
  for (let i = 0; i < data.length; i++) data[i] *= each;
  return { data, wide, high };
}

/** The same by squares twice as wide. */
function halved({
  data,
  wide,
  high,
}: {
  data: Float32Array;
  wide: number;
  high: number;
}) {
  const [w, h] = [Math.ceil(wide / 2), Math.ceil(high / 2)];
  const out = new Float32Array(w * h * 4);
  for (let y = 0, i = 0; y < high; y++) {
    const row = (y >> 1) * w * 4;
    for (let x = 0; x < wide; x++, i += 4) {
      const o = row + (x >> 1) * 4;
      out[o] += data[i] / 4;
      out[o + 1] += data[i + 1] / 4;
      out[o + 2] += data[i + 2] / 4;
      out[o + 3] += data[i + 3] / 4;
    }
  }
  return { data: out, wide: w, high: h };
}

/**
 * `nearColors` of a part of a picture made `of` a size, told by squares of
 * a few pixels, wider the farther it reaches: what follows a hand.
 */
export function* nearColorsRoughly(
  rgba: Uint8Array | Uint8ClampedArray,
  mask: Uint8Array,
  size: Size,
  of: Size,
): Steps<NearColors> {
  const { width } = size;
  let many = 0;
  for (let p = 0; p < mask.length; p++) {
    if (mask[p] && mask[p] < INSIDE) many++;
  }
  const left = new Int32Array(many);
  for (let p = 0, k = 0; k < many; p++) {
    if (mask[p] && mask[p] < INSIDE) left[k++] = p;
  }
  const at = new Int32Array(many);
  const colors = new Float64Array(many * 3);
  let cell = Math.max(1, Math.floor(sigmaOf(of, FIRST_REACH) / CELLS));
  yield;
  let inside = yield* insideBy(cell, rgba, mask, size);
  let found = 0;
  for (let reach = FIRST_REACH; reach <= LAST_REACH && many; reach *= 2) {
    const { data, wide, high } = inside;
    const sums = data.slice();
    yield;
    // `boxBlur`, a box at a time.
    for (const radius of boxRadii(sigmaOf(of, reach) / cell)) {
      boxMean(sums, wide, high, radius, 4);
      yield;
    }
    let still = 0;
    for (let i = 0; i < many; i++) {
      if (i % FOUND === FOUND - 1) yield;
      const p = left[i];
      const x = p % width;
      // Between the middles of the squares round it.
      const across = Math.min(wide - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const down = Math.min(
        high - 1,
        Math.max(0, ((p - x) / width + 0.5) / cell - 0.5),
      );
      const l = Math.floor(across);
      const t = Math.floor(down);
      const u = across - l;
      const v = down - t;
      const a = (t * wide + l) * 4;
      const b = l + 1 < wide ? a + 4 : a;
      const c = t + 1 < high ? a + wide * 4 : a;
      const d = c + b - a;
      const [wa, wb, wc, wd] = [
        (1 - u) * (1 - v),
        u * (1 - v),
        (1 - u) * v,
        u * v,
      ];
      const weight =
        sums[a + 3] * wa +
        sums[b + 3] * wb +
        sums[c + 3] * wc +
        sums[d + 3] * wd;
      if (weight < LEAST_WEIGHT) {
        left[still++] = p;
        continue;
      }
      at[found] = p;
      for (let k = 0; k < 3; k++) {
        colors[found * 3 + k] =
          (sums[a + k] * wa +
            sums[b + k] * wb +
            sums[c + k] * wc +
            sums[d + k] * wd) /
          weight;
      }
      found++;
    }
    many = still;
    inside = halved(inside);
    cell *= 2;
  }
  return { at: at.subarray(0, found), colors: colors.subarray(0, found * 3) };
}

/**
 * The paint of a view on white or black of a selection (`mask`, of the
 * picture's part `cloth`) that loses `amount` (0–100) of its old color,
 * straight RGBA. `roughly`: under a hand, a level or two off where the
 * selected colors change at once.
 */
export function* paintCleaned(
  { data: mask }: SeenMask,
  cloth: SeenPicture,
  size: Size,
  view: EdgeView,
  as: Extract<EdgePaint, 'white' | 'black'>,
  amount: number,
  roughly = false,
): Steps<Uint8ClampedArray<ArrayBuffer>> {
  const { of, box, data } = cloth;
  const ground = as === 'white' ? 255 : 0;
  // Premultiplied: what is partly selected as it comes out, over the photo.
  const paint = new Uint8ClampedArray(data.length);
  const mix = (p: number, red: number, green: number, blue: number) => {
    const o = p * 4;
    const share = (mask[p] * data[o + 3]) / 65025;
    const rest = 255 - mask[p];
    const behind = (ground * rest) / 255;
    paint[o] = red * share + behind;
    paint[o + 1] = green * share + behind;
    paint[o + 2] = blue * share + behind;
    paint[o + 3] = 255 * share + rest;
  };
  // What is wholly out is the ground alone.
  const all = new Uint32Array(paint.buffer);
  const out = new Uint32Array(
    Uint8Array.of(ground, ground, ground, 255).buffer,
  )[0];
  for (let p = 0, o = 0; p < mask.length; p++, o += 4) {
    if (!mask[p]) all[p] = out;
    else if (mask[p] !== 255) mix(p, data[o], data[o + 1], data[o + 2]);
    if (p % STRETCH === STRETCH - 1) yield;
  }
  yield;
  const { at, colors } = roughly
    ? yield* nearColorsRoughly(data, mask, box, of)
    : nearColors(data, mask, box.width, box.height, shortOf(of));
  for (let k = 0; k < at.length; k++) {
    const p = at[k];
    const o = p * 4;
    const t = (amount / 100) * (1 - mask[p] / 255);
    const near = (c: number) =>
      data[o + c] + (colors[k * 3 + c] - data[o + c]) * t;
    mix(p, near(0), near(1), near(2));
  }
  yield;
  return sampled(paint, { of, box }, size, view);
}
