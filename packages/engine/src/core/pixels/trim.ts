/*
 * Photoshop's Image › Trim: the box left when the edges that are all clear,
 * or all the color of a corner, are cut away. Pure: RGBA bytes (or the
 * GPU engine's floats, `trimBoxOfFloats`) in, a box out.
 */

export type TrimBy = 'clear' | 'top-left' | 'bottom-right';

export type TrimSides = {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
};

export type TrimBox = { x: number; y: number; width: number; height: number };

/**
 * What is left of a picture (`data`, RGBA, `width` × `height`) when the
 * sides asked are trimmed: of pixels fully clear, or of the top left or
 * bottom right pixel's color. Null when nothing would be left (a picture
 * all of that color) or nothing is cut. Values within `tolerance` of
 * clear or of the corner's are the same.
 */
export function trimBox(
  data: ArrayLike<number>,
  width: number,
  height: number,
  by: TrimBy,
  sides: TrimSides,
  tolerance = 0,
): TrimBox | null {
  const corner =
    by === 'clear' ? 0 : by === 'top-left' ? 0 : (width * height - 1) * 4;
  const r = data[corner];
  const g = data[corner + 1];
  const b = data[corner + 2];
  const a = data[corner + 3];
  const off = (value: number, to: number) => Math.abs(value - to) > tolerance;
  const kept = (p: number) =>
    by === 'clear'
      ? data[p + 3] > tolerance
      : off(data[p], r) ||
        off(data[p + 1], g) ||
        off(data[p + 2], b) ||
        off(data[p + 3], a);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (!kept(row + x * 4)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  return trimmedTo(
    { x: left, y: top, width: right + 1 - left, height: bottom + 1 - top },
    width,
    height,
    sides,
  );
}

/**
 * What `trimBox` leaves of a `width` × `height` picture whose kept pixels
 * (those not of the trimmed color) lie in `kept`: the sides asked cut to
 * it. Null when nothing is kept or nothing is cut.
 */
export function trimmedTo(
  kept: TrimBox | null,
  width: number,
  height: number,
  sides: TrimSides,
): TrimBox | null {
  if (!kept) return null;
  const x = sides.left ? kept.x : 0;
  const y = sides.top ? kept.y : 0;
  const box = {
    x,
    y,
    width: (sides.right ? kept.x + kept.width : width) - x,
    height: (sides.bottom ? kept.y + kept.height : height) - y,
  };
  return box.width === width && box.height === height ? null : box;
}

/**
 * The largest float32 not over `FLOAT_TRIM`: a float32 alpha is at most
 * `FLOAT_TRIM` exactly when it is at most this, so the GPU, comparing in
 * float32, decides as `trimBoxOfFloats` does.
 */
export function floatTrimBelow(): number {
  const near = Math.fround(FLOAT_TRIM);
  if (near <= FLOAT_TRIM) return near;
  const bits = new Float32Array([near]);
  new Uint32Array(bits.buffer)[0] -= 1;
  return bits[0];
}

/**
 * How far apart (0–1) two float values may be and still be the same to
 * Trim: half a level of 255, so the noise a resample leaves (an ulp
 * off a color, alpha tails of 1e-6) is what 8 bits would round away, and
 * a color off by more still counts.
 */
export const FLOAT_TRIM = 0.5 / 255;

/**
 * `trimBox` of a picture's straight RGBA floats (0–1), as the GPU engine
 * holds it: what is clear (within `FLOAT_TRIM`) is clear whatever color it
 * hides, as a canvas reads it, and values within `FLOAT_TRIM` are the same.
 * `data` is changed.
 */
export function trimBoxOfFloats(
  data: Float32Array,
  width: number,
  height: number,
  by: TrimBy,
  sides: TrimSides,
): TrimBox | null {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] <= FLOAT_TRIM) data.fill(0, i, i + 4);
  }
  return trimBox(data, width, height, by, sides, FLOAT_TRIM);
}
