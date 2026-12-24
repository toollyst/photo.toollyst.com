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

/** A box in whole pixels. */
export type PixelBox = { x: number; y: number; width: number; height: number };

/** A value a pixel in `box` of a picture (it may hang over the edge), row by row: past the box, 0. */
export type BoxValues<T extends Uint8Array | Float32Array> = {
  box: PixelBox;
  values: T;
};

/** What `part` holds in `box`, 0 where it does not reach. */
export function valuesIn<T extends Uint8Array | Float32Array>(
  { box: from, values }: BoxValues<T>,
  box: PixelBox,
): T {
  const out = new (values.constructor as new (length: number) => T)(
    box.width * box.height,
  );
  const left = Math.max(from.x, box.x);
  const right = Math.min(from.x + from.width, box.x + box.width);
  const top = Math.max(from.y, box.y);
  const bottom = Math.min(from.y + from.height, box.y + box.height);
  if (right <= left) return out;
  for (let y = top; y < bottom; y++) {
    const row = (y - from.y) * from.width - from.x;
    out.set(
      values.subarray(row + left, row + right),
      (y - box.y) * box.width + left - box.x,
    );
  }
  return out;
}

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
  inside: Uint8Array,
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
