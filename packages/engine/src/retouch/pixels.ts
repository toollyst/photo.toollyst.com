/*
 * The pixel math of the retouching layers (clone stamp, healing, content-
 * aware fill, dodge and burn), on plain RGBA arrays: no canvas, so it runs
 * in the render worker and in tests alike. The layers' renderers read the
 * pixels out of a canvas, call these, and draw the result back.
 */

/** RGBA pixels, 8 bits a channel, row by row: the shape of `ImageData`. */
export type Pixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

/**
 * RGBA levels (0–255) as floats, row by row, straight alpha: a box of the
 * GPU engine's picture, not rounded to bytes nor clipped to them.
 */
export type LevelPixels = {
  width: number;
  height: number;
  data: Float32Array;
};

/** Alpha (0–255) under which a pixel is as good as clear: its color tells nothing. */
export const CLEAR = 16;

/** A box in whole pixels. */
export type PixelBox = { x: number; y: number; width: number; height: number };

export const blankPixels = (width: number, height: number): Pixels => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
});

/** `box` cut to the `width` × `height` image; null when nothing is left. */
export function clipBox(
  box: PixelBox,
  width: number,
  height: number,
): PixelBox | null {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const right = Math.min(width, box.x + box.width);
  const bottom = Math.min(height, box.y + box.height);
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

/** The smallest box around the pixels where `inside` is set; null for none. */
export function boundsOf(
  inside: Uint8Array | Float32Array,
  width: number,
  height: number,
): PixelBox | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (!inside[row + x]) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** One picture gone `by` (0–1) of the way to another the same size, but for how clear it is. */
export function mixed<T extends Pixels | LevelPixels>(
  from: T,
  to: T,
  by: number,
): T {
  if (by >= 1) return to;
  const data = to.data.slice() as T['data'];
  for (let i = 0; i < data.length; i++) {
    data[i] = from.data[i] + (to.data[i] - from.data[i]) * by;
  }
  return { ...to, data };
}
