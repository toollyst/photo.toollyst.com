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

/** Which of the screen's pixels have a look on the picture at all: from `from` up to `to`. */
function onIt({ at, each }: { at: Int32Array; each: number }) {
  const first = at.findIndex((pixel) => pixel >= 0);
  if (first < 0) return { from: 0, to: 0 };
  let last = at.length - 1;
  while (at[last] < 0) last--;
  return {
    from: Math.floor(first / each),
    to: Math.floor(last / each) + 1,
  };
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
  const columns = onIt(across);
  const rows = onIt(down);
  const row = new Uint32Array(view.width);
  for (let y = rows.from; y < rows.to; y++) {
    row.fill(0);
    for (let j = 0; j < down.each; j++) {
      const line = down.at[y * down.each + j];
      if (line < 0) continue;
      const from = line * width;
      let k = columns.from * across.each;
      for (let i = columns.from; i < columns.to; i++) {
        for (const end = k + across.each; k < end; k++) {
          const column = across.at[k];
          if (column >= 0) row[i] += mask[from + column];
        }
      }
    }
    const to = y * view.width;
    for (let i = columns.from; i < columns.to; i++)
      out[to + i] = row[i] / looks;
  }
  return out;
}

/** The box round what of a mask is in at all; null for none. */
function boxOf(mask: Uint8ClampedArray, { width, height }: Size) {
  let [left, right, top, bottom] = [width, -1, -1, -1];
  for (let y = 0; y < height; y++) {
    const row = mask.subarray(y * width, (y + 1) * width);
    let first = 0;
    while (first < width && !row[first]) first++;
    if (first === width) continue;
    let last = width - 1;
    while (!row[last]) last--;
    left = Math.min(left, first);
    right = Math.max(right, last);
    if (top < 0) top = y;
    bottom = y;
  }
  return right < 0 ? null : { left, top, right, bottom };
}

/**
 * The paint for a mask as seen (`seenMask`), straight RGBA: `color` where
 * it is in, and where it ends a line `reach` thick of it on the inside and
 * of white on the outside, so it shows on any picture.
 */
export function paintOf(
  mask: Uint8ClampedArray,
  size: Size,
  color: readonly [red: number, green: number, blue: number],
  reach: number,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(mask.length * 4);
  const box = boxOf(mask, size);
  if (!box) return out;
  // Nothing is painted farther from it than the line is thick.
  const [left, top] = [
    Math.max(0, box.left - reach),
    Math.max(0, box.top - reach),
  ];
  const width = Math.min(size.width, box.right + reach + 1) - left;
  const height = Math.min(size.height, box.bottom + reach + 1) - top;
  const [IN, OUT] = [1, 2];
  const side = new Uint8Array(width * height);
  for (let y = 0, i = 0; y < height; y++) {
    let from = (top + y) * size.width + left;
    for (let x = 0; x < width; x++, i++, from++) {
      side[i] = mask[from] >= 128 ? IN : OUT;
    }
  }
  const near = around(side, width, height, reach, reach);
  // Its bytes as they lie in memory, four at once: these machines have the lowest first.
  const paint = new Uint32Array(out.buffer);
  const [red, green, blue] = color;
  const tint = (blue << 16) | (green << 8) | red;
  const fill = Uint32Array.from(
    { length: 256 },
    (_, value) => ((Math.round(value * FILL) << 24) | tint) >>> 0,
  );
  const line = ((255 << 24) | tint) >>> 0;
  for (let y = 0, i = 0; y < height; y++) {
    let at = (top + y) * size.width + left;
    for (let x = 0; x < width; x++, i++, at++) {
      const ends = near[i] === (IN | OUT);
      if (ends) paint[at] = side[i] === OUT ? 0xffffffff : line;
      else if (mask[at]) paint[at] = fill[mask[at]];
    }
  }
  return out;
}
