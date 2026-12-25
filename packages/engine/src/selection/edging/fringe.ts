import { boxBlur, boxRadii } from '../../core/box-blur';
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

/** Cells the first reach is wide, at least: a color fetched from that far is the same from its neighbor. */
const CELLS = 10;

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

/** `nearColors` of a part of a picture made `of` a size, told by squares of a few pixels: what follows a hand. */
export function nearColorsRoughly(
  rgba: Uint8Array | Uint8ClampedArray,
  mask: Uint8Array,
  { width, height }: Size,
  of: Size,
): NearColors {
  const first = sigmaOf(of, FIRST_REACH);
  const cell = Math.max(1, Math.floor(first / CELLS));
  const wide = Math.ceil(width / cell);
  const high = Math.ceil(height / cell);
  const inside = new Float32Array(wide * high * 4);
  let left = new Int32Array(1024);
  let many = 0;
  for (let y = 0, p = 0; y < height; y++) {
    const row = Math.floor(y / cell) * wide;
    for (let x = 0; x < width; x++, p++) {
      const value = mask[p];
      if (!value) continue;
      if (value < INSIDE) {
        if (many === left.length) {
          const more = new Int32Array(many * 2);
          more.set(left);
          left = more;
        }
        left[many++] = p;
        continue;
      }
      const o = (row + Math.floor(x / cell)) * 4;
      const weight = rgba[p * 4 + 3] / 255;
      inside[o] += rgba[p * 4] * weight;
      inside[o + 1] += rgba[p * 4 + 1] * weight;
      inside[o + 2] += rgba[p * 4 + 2] * weight;
      inside[o + 3] += weight;
    }
  }
  const each = 1 / (cell * cell);
  for (let i = 0; i < inside.length; i++) inside[i] *= each;
  const at = new Int32Array(many);
  const colors = new Float64Array(many * 3);
  let found = 0;
  for (let reach = FIRST_REACH; reach <= LAST_REACH && many; reach *= 2) {
    const sums = inside.slice();
    boxBlur(sums, wide, high, sigmaOf(of, reach) / cell);
    let still = 0;
    for (let i = 0; i < many; i++) {
      const p = left[i];
      const x = p % width;
      // Between the middles of the squares round it.
      const across = Math.min(wide - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const down = Math.min(
        high - 1,
        Math.max(0, ((p - x) / width + 0.5) / cell - 0.5),
      );
      const [l, t] = [Math.floor(across), Math.floor(down)];
      const [u, v] = [across - l, down - t];
      const a = (t * wide + l) * 4;
      const b = l + 1 < wide ? a + 4 : a;
      const below = t + 1 < high ? wide * 4 : 0;
      const read = (c: number) =>
        (sums[a + c] * (1 - u) + sums[b + c] * u) * (1 - v) +
        (sums[a + below + c] * (1 - u) + sums[b + below + c] * u) * v;
      const weight = read(3);
      if (weight < LEAST_WEIGHT) {
        left[still++] = p;
        continue;
      }
      at[found] = p;
      for (let c = 0; c < 3; c++) colors[found * 3 + c] = read(c) / weight;
      found++;
    }
    many = still;
  }
  return { at: at.subarray(0, found), colors: colors.subarray(0, found * 3) };
}

/**
 * The paint of a view on white or black of a selection (`mask`, of the
 * picture's part `cloth`) that loses `amount` (0–100) of its old color,
 * straight RGBA. `roughly`: under a hand, a level or two off where the
 * selected colors change at once.
 */
export function paintCleaned(
  { data: mask }: SeenMask,
  cloth: SeenPicture,
  size: Size,
  view: EdgeView,
  as: Extract<EdgePaint, 'white' | 'black'>,
  amount: number,
  roughly = false,
): Uint8ClampedArray<ArrayBuffer> {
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
  for (let p = 0, o = 0; p < mask.length; p++, o += 4) {
    if (mask[p] !== 255) mix(p, data[o], data[o + 1], data[o + 2]);
  }
  const { at, colors } = roughly
    ? nearColorsRoughly(data, mask, box, of)
    : nearColors(data, mask, box.width, box.height, shortOf(of));
  for (let k = 0; k < at.length; k++) {
    const p = at[k];
    const o = p * 4;
    const t = (amount / 100) * (1 - mask[p] / 255);
    const near = (c: number) =>
      data[o + c] + (colors[k * 3 + c] - data[o + c]) * t;
    mix(p, near(0), near(1), near(2));
  }
  return sampled(paint, { of, box }, size, view);
}
