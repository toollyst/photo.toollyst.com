import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import type { EdgeView } from '../edge';
import type { MaskPart } from './plane';

/*
 * A selection's mask as a view of the picture shows it, a byte for each of
 * the screen's pixels, and the paint that shows it over the photo while its
 * edge is refined. Plain arithmetic: the selection worker runs it, Vitest
 * checks it in Node.
 */

/** How what is selected shows: what is not under a color; the mask itself; on white; on black. */
export const EDGE_PAINTS = ['cover', 'mask', 'white', 'black'] as const;
export type EdgePaint = (typeof EDGE_PAINTS)[number];

/** How much of the color covers what is not selected at all. */
export const COVER = 0.5;

/** How much of a mask is under each of the screen's pixels. */
export type SeenMask = {
  /** 0–255, of what of the pixel is on the picture; past the picture, as its edge is. */
  data: Uint8Array<ArrayBuffer>;
  /** How much of each column, and of each row, is on the picture, 0–1. */
  across: Float32Array;
  down: Float32Array;
};

/** How much of each of the screen's pixels along one axis is on the picture. */
function onPicture(count: number, start: number, long: number): Float32Array {
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const on = Math.min(i + 1, start + long) - Math.max(i, start);
    // What a hair of a pixel says is how its place was counted.
    out[i] = on > 0.999 ? 1 : on < 0.001 ? 0 : on;
  }
  return out;
}

const sidesOf = ({ width, height }: Size, view: EdgeView) => ({
  across: onPicture(view.width, view.left, width * view.scaleX),
  down: onPicture(view.height, view.top, height * view.scaleY),
});

/** Which of the picture's pixels is under the middle of each of the screen's; on it always. */
function under(count: number, start: number, scale: number, size: number) {
  return Int32Array.from({ length: count }, (_, i) =>
    Math.min(size - 1, Math.max(0, Math.floor((i + 0.5 - start) / scale))),
  );
}

/** Goes on past the picture as its edge is. */
function pastEdges({ data, across, down }: SeenMask) {
  const wide = across.length;
  /** The first and the last on it: they are one after another. */
  const ends = (on: Float32Array) => {
    const first = on.findIndex(Boolean);
    let last = first;
    while (on[last + 1]) last++;
    return [first, last];
  };
  const [left, right] = ends(across);
  const [top, bottom] = ends(down);
  if (left < 0 || top < 0) return;
  for (let y = top; y <= bottom; y++) {
    const from = y * wide;
    data.fill(data[from + left], from, from + left);
    data.fill(data[from + right], from + right + 1, from + wide);
  }
  for (let y = 0; y < down.length; y++) {
    if (y >= top && y <= bottom) continue;
    const from = (y < top ? top : bottom) * wide;
    data.copyWithin(y * wide, from, from + wide);
  }
}

/** A whole picture's mask, a byte a pixel, in a view: the mean of all under each of its pixels. */
export function seenWhole(
  mask: Uint8Array | Uint8ClampedArray,
  size: Size,
  view: EdgeView,
): SeenMask {
  const { width, height } = size;
  const data = new Uint8Array(view.width * view.height);
  const sides = sidesOf(size, view);
  if (view.scaleX >= 1 && view.scaleY >= 1) {
    const columns = under(view.width, view.left, view.scaleX, width);
    const rows = under(view.height, view.top, view.scaleY, height);
    for (let y = 0, p = 0; y < view.height; y++) {
      const from = rows[y] * width;
      for (let x = 0; x < view.width; x++, p++) {
        data[p] = mask[from + columns[x]];
      }
    }
    return { data, ...sides };
  }
  const at = (i: number, start: number, scale: number, most: number) =>
    Math.min(most, Math.max(0, (i - start) / scale));
  const ends = Float64Array.from({ length: view.width + 1 }, (_, i) =>
    at(i, view.left, view.scaleX, width),
  );
  const first = Math.floor(ends[0]);
  const last = Math.min(width, Math.ceil(ends[view.width]));
  // The pixel each of them ends in, and how much of that one is before it.
  const into = Int32Array.from(ends, (end) =>
    Math.min(last - 1, Math.floor(end)),
  );
  const part = Float64Array.from(ends, (end, i) => end - into[i]);
  const sums = new Float64Array(view.width);
  const row = new Float64Array(view.width);
  let read = -1;
  for (let y = 0; y < view.height; y++) {
    const top = at(y, view.top, view.scaleY, height);
    const bottom = at(y + 1, view.top, view.scaleY, height);
    if (bottom - top < 1e-6) continue;
    sums.fill(0);
    for (let line = Math.floor(top); line < bottom && line < height; line++) {
      if (line !== read) {
        read = line;
        const from = line * width;
        // Up to where each of them ends, all before it: one less another.
        let sum = 0;
        let p = from + first;
        let before = 0;
        for (let i = 0; i <= view.width; i++) {
          const end = from + into[i];
          for (; p + 4 <= end; p += 4) {
            sum += mask[p] + mask[p + 1] + mask[p + 2] + mask[p + 3];
          }
          for (; p < end; p++) sum += mask[p];
          const upTo = sum + mask[end] * part[i];
          if (i) row[i - 1] = upTo - before;
          before = upTo;
        }
      }
      const share = Math.min(bottom, line + 1) - Math.max(top, line);
      for (let i = 0; i < view.width; i++) sums[i] += row[i] * share;
    }
    const to = y * view.width;
    for (let i = 0; i < view.width; i++) {
      const wide = ends[i + 1] - ends[i];
      if (wide > 1e-6) data[to + i] = sums[i] / (wide * (bottom - top)) + 0.5;
    }
  }
  pastEdges({ data, ...sides });
  return { data, ...sides };
}

/** Whether all of a picture is in a view: a hair of a pixel is how its place was counted. */
export const showsAll = (
  size: Size,
  { left, top, width, height, scaleX, scaleY }: EdgeView,
): boolean =>
  left > -0.01 &&
  top > -0.01 &&
  left + size.width * scaleX < width + 0.01 &&
  top + size.height * scaleY < height + 0.01;

/** All of a picture, in a view of its own of that many pixels. */
export const wholeView = (size: Size, { width, height }: Size): EdgeView => ({
  width,
  height,
  left: 0,
  top: 0,
  scaleX: width / size.width,
  scaleY: height / size.height,
  line: 2,
});

/** Between which two of a part's pixels, from the one at `from`, each of the screen's is, and how far. */
function between(
  count: number,
  start: number,
  scale: number,
  from: number,
  long: number,
) {
  const at = new Int32Array(count);
  const next = new Int32Array(count);
  const share = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const place = (i + 0.5 - start) / scale - 0.5 - from;
    const low = Math.min(long - 1, Math.max(0, Math.floor(place)));
    at[i] = low;
    next[i] = Math.min(long - 1, low + 1);
    share[i] = Math.min(1, Math.max(0, place - low));
  }
  return { at, next, share };
}

/** A part of a mask worked out for a view (`seen.ts`), in it: its own pixels as they are, else read between them. */
export function seenPart(part: MaskPart, size: Size, view: EdgeView): SeenMask {
  const { of } = part;
  const data = new Uint8Array(view.width * view.height);
  const sides = sidesOf(size, view);
  const scaleX = (view.scaleX * size.width) / of.width;
  const scaleY = (view.scaleY * size.height) / of.height;
  const own =
    of.width === size.width &&
    of.height === size.height &&
    view.scaleX >= 1 &&
    view.scaleY >= 1;
  if (own) {
    const columns = under(view.width, view.left, scaleX, of.width);
    const rows = under(view.height, view.top, scaleY, of.height);
    for (let y = 0, p = 0; y < view.height; y++) {
      const from = (rows[y] - part.y) * part.width - part.x;
      for (let x = 0; x < view.width; x++, p++) {
        data[p] = part.data[from + columns[x]];
      }
    }
    return { data, ...sides };
  }
  const across = between(view.width, view.left, scaleX, part.x, part.width);
  const down = between(view.height, view.top, scaleY, part.y, part.height);
  for (let y = 0, p = 0; y < view.height; y++) {
    const upper = down.at[y] * part.width;
    const lower = down.next[y] * part.width;
    const v = down.share[y];
    for (let x = 0; x < view.width; x++, p++) {
      const [a, b, u] = [across.at[x], across.next[x], across.share[x]];
      const over = part.data[upper + a] * (1 - u) + part.data[upper + b] * u;
      const below = part.data[lower + a] * (1 - u) + part.data[lower + b] * u;
      data[p] = over + (below - over) * v + 0.5;
    }
  }
  return { data, ...sides };
}

/**
 * Paint of a part of a picture (premultiplied RGBA) as a view shows it,
 * straight RGBA: its own pixels as they are, else read between them; past
 * the picture, as its edge is.
 */
export function sampled(
  paint: Uint8ClampedArray,
  { of, box }: { of: Size; box: PixelBox },
  size: Size,
  view: EdgeView,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(view.width * view.height * 4);
  const own =
    of.width === size.width &&
    of.height === size.height &&
    view.scaleX >= 1 &&
    view.scaleY >= 1;
  const places = (
    count: number,
    start: number,
    scale: number,
    from: number,
    long: number,
    whole: number,
  ) => {
    if (!own) return between(count, start, scale, from, long);
    const at = under(count, start, scale, whole).map((place) =>
      Math.min(long - 1, Math.max(0, place - from)),
    );
    return { at, next: at, share: new Float32Array(count) };
  };
  const across = places(
    view.width,
    view.left,
    (view.scaleX * size.width) / of.width,
    box.x,
    box.width,
    of.width,
  );
  const down = places(
    view.height,
    view.top,
    (view.scaleY * size.height) / of.height,
    box.y,
    box.height,
    of.height,
  );
  for (let y = 0, o = 0; y < view.height; y++) {
    const upper = down.at[y] * box.width;
    const lower = down.next[y] * box.width;
    const v = down.share[y];
    for (let x = 0; x < view.width; x++, o += 4) {
      const u = across.share[x];
      const a = (upper + across.at[x]) * 4;
      const b = (upper + across.next[x]) * 4;
      const c = (lower + across.at[x]) * 4;
      const d = (lower + across.next[x]) * 4;
      const alpha =
        (paint[a + 3] * (1 - u) + paint[b + 3] * u) * (1 - v) +
        (paint[c + 3] * (1 - u) + paint[d + 3] * u) * v;
      if (!alpha) continue;
      for (let k = 0; k < 3; k++) {
        const sum =
          (paint[a + k] * (1 - u) + paint[b + k] * u) * (1 - v) +
          (paint[c + k] * (1 - u) + paint[d + k] * u) * v;
        out[o + k] = (sum * 255) / alpha;
      }
      out[o + 3] = alpha;
    }
  }
  return out;
}

/**
 * The paint that shows a mask over the photo, straight RGBA, all over the
 * view: where the picture ends the stage cuts it, as it does the photo.
 * Were it cut here, some of the photo would show along its edge wherever
 * that is not one of the view's pixels'.
 */
export function paintSeen(
  { data }: { data: Uint8Array | Uint8ClampedArray },
  as: EdgePaint,
  color: readonly [red: number, green: number, blue: number],
  cover = COVER,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(data.length * 4);
  const [red, green, blue] =
    as === 'cover' ? color : as === 'white' ? [255, 255, 255] : [0, 0, 0];
  const strength = as === 'cover' ? cover : 1;
  for (let p = 0, o = 0; p < data.length; p++, o += 4) {
    if (as === 'mask') {
      const value = data[p];
      out[o] = value;
      out[o + 1] = value;
      out[o + 2] = value;
      out[o + 3] = 255;
      continue;
    }
    out[o] = red;
    out[o + 1] = green;
    out[o + 2] = blue;
    out[o + 3] = (255 - data[p]) * strength;
  }
  return out;
}

/** What a mask in a view is told from as the line round it: none of it is off the picture. */
export function insideSeen({ data, across, down }: SeenMask): Uint8Array {
  const out = data.slice();
  for (let y = 0; y < down.length; y++) {
    if (down[y] < 0.5) out.fill(0, y * across.length, (y + 1) * across.length);
  }
  for (let x = 0; x < across.length; x++) {
    if (across[x] >= 0.5) continue;
    for (let y = 0; y < down.length; y++) out[y * across.length + x] = 0;
  }
  return out;
}
