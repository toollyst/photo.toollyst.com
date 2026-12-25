import type { Size } from '../core/types';
import { around, type EdgeView } from './edge';

/*
 * What a press would select, painted over the picture before it is
 * pressed: how much of what is under each of the screen's pixels is in it,
 * and the paint itself, a thin color with a line where it ends. What it
 * costs is the screen's size, whatever the photo's. Plain arithmetic: the
 * selection worker runs it, Vitest checks it in Node.
 */

/** Looks a side, at most, at what of the picture one of the screen's pixels shows. */
const LOOKS = 3;
/** How strong the color is where all of it is in: the photo shows through. */
const FILL = 0.4;

/** Which of the picture's pixels each look falls on along one axis; −1 off it. */
function looksAlong(
  count: number,
  start: number,
  scale: number,
  size: number,
): { at: Int32Array; each: number } {
  const each = scale >= 1 ? 1 : Math.min(LOOKS, Math.ceil(1 / scale));
  const at = new Int32Array(count * each);
  for (let i = 0; i < at.length; i++) {
    const pixel = Math.floor(((i + 0.5) / each - start) / scale);
    at[i] = pixel >= 0 && pixel < size ? pixel : -1;
  }
  return { at, each };
}

/** A mask of the picture, a byte a pixel, as a view shows it: a byte for each of the screen's pixels. */
export function seenMask(
  mask: Uint8Array,
  { width, height }: Size,
  view: EdgeView,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(view.width * view.height);
  const across = looksAlong(view.width, view.left, view.scaleX, width);
  const down = looksAlong(view.height, view.top, view.scaleY, height);
  const looks = across.each * down.each;
  const row = new Uint32Array(view.width);
  for (let y = 0; y < view.height; y++) {
    row.fill(0);
    for (let j = 0; j < down.each; j++) {
      const line = down.at[y * down.each + j];
      if (line < 0) continue;
      const from = line * width;
      for (let i = 0, k = 0; i < row.length; i++) {
        for (const end = k + across.each; k < end; k++) {
          const column = across.at[k];
          if (column >= 0) row[i] += mask[from + column];
        }
      }
    }
    const to = y * view.width;
    for (let i = 0; i < row.length; i++) out[to + i] = row[i] / looks;
  }
  return out;
}

/**
 * The paint for a mask as seen (`seenMask`), straight RGBA: `color` where
 * it is in, and where it ends a line `reach` thick of it on the inside and
 * of white on the outside, so it shows on any picture.
 */
export function paintOf(
  mask: Uint8ClampedArray,
  { width, height }: Size,
  color: readonly [red: number, green: number, blue: number],
  reach: number,
): Uint8ClampedArray<ArrayBuffer> {
  const [IN, OUT] = [1, 2];
  const side = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) side[i] = mask[i] >= 128 ? IN : OUT;
  const near = around(side, width, height, reach, reach);
  const [red, green, blue] = color;
  const out = new Uint8ClampedArray(mask.length * 4);
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
    const ends = near[i] === (IN | OUT);
    if (ends && side[i] === OUT) {
      out.fill(255, p, p + 4);
      continue;
    }
    if (!mask[i]) continue;
    out[p] = red;
    out[p + 1] = green;
    out[p + 2] = blue;
    out[p + 3] = ends ? 255 : mask[i] * FILL;
  }
  return out;
}
