/*
 * A picture's values for the filters that run on both engines: RGBA bytes,
 * as the 8-bit engine keeps them, or floats on the same 0–255 scale,
 * unrounded and unclipped, as the GPU engine keeps them. A filter written
 * once on `Levels` rounds only where it stores into bytes.
 */

export type Levels = Uint8ClampedArray | Float32Array;

/** RGBA levels, `width` × `height`. */
export type LevelPicture<T extends Levels = Levels> = {
  data: T;
  width: number;
  height: number;
};

/** `length` values of the same kind as `like`, all 0. */
export const blankOf = <T extends Levels>(like: T, length = like.length): T =>
  (like instanceof Float32Array
    ? new Float32Array(length)
    : new Uint8ClampedArray(length)) as T;

/** A copy of `data`, of its kind. */
export const copyOf = <T extends Levels>(data: T): T => data.slice() as T;
