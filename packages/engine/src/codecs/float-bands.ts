import { PART_BYTES } from './blob-parts';
import type { FloatPicture } from './float-picture';

/*
 * A picture's floats read a band of rows at a time, so a deep file (a
 * 16-bit PNG, a TIFF, an OpenEXR, a Photoshop file) is written without the
 * whole picture in memory: what the encoders take. The GPU engine's
 * picture gives its rows as they are asked for (`floatsOf` by box), a
 * pixel file inflates them, a picture already in memory copies them. The
 * limits do not grow with the picture; they are all here. Pure.
 */

/** The most bytes of floats read at once, unless a strip or block alone is larger. */
export const BAND_BYTES = 64 * 1024 * 1024;

/**
 * The most bytes of floats out at once with the file workers when each
 * band is a worker's own (`writePixelFile`): more bands at once than an
 * encoder's two, so every worker has one.
 */
export const HELD_BYTES = 256 * 1024 * 1024;

/** The limits an encoder keeps to; a test lowers them. */
export type BandLimits = {
  /** The most bytes of floats read at once (`BAND_BYTES`). */
  band?: number;
  /** The compressed bytes gathered before they become a Blob (`PART_BYTES`). */
  part?: number;
};

export const partOf = (limits: BandLimits) => limits.part ?? PART_BYTES;

/**
 * A picture given a band at a time: `rows` rows from `top` (0 the first),
 * `width` × 4 floats each (RGBA, alpha straight), or one a pixel for a
 * mask. Each band is a buffer of the taker's own, which may change it.
 */
export type FloatRows = {
  width: number;
  height: number;
  rows(top: number, rows: number): Float32Array | Promise<Float32Array>;
};

/** A picture in memory as its rows; rows as they are. */
export function rowsOf(picture: FloatPicture | FloatRows): FloatRows {
  if ('rows' in picture) return picture;
  const { width, height, data } = picture;
  return {
    width,
    height,
    rows: (top, rows) => data.slice(top * width * 4, (top + rows) * width * 4),
  };
}

/**
 * `source` laid at `at` on a clear picture of `size`: only the part on it.
 * `samples` floats a pixel.
 */
export function placedRows(
  source: FloatRows,
  size: { width: number; height: number },
  at: { x: number; y: number },
  samples = 4,
): FloatRows {
  const { width, height } = size;
  if (!at.x && !at.y && source.width === width && source.height === height) {
    return source;
  }
  const left = Math.max(0, at.x);
  const right = Math.min(width, at.x + source.width);
  return {
    width,
    height,
    async rows(top, rows) {
      const out = new Float32Array(width * rows * samples);
      const from = Math.max(top, at.y);
      const to = Math.min(top + rows, at.y + source.height);
      if (right <= left || to <= from) return out;
      const drawn = await source.rows(from - at.y, to - from);
      for (let y = from; y < to; y++) {
        const row = ((y - from) * source.width + (left - at.x)) * samples;
        out.set(
          drawn.subarray(row, row + (right - left) * samples),
          ((y - top) * width + left) * samples,
        );
      }
      return out;
    },
  };
}

/** The rows of each band: as many times `unit` as `most` bytes hold, one `unit` at least. */
function bandRows(width: number, unit: number, samples: number, most: number) {
  const unitBytes = width * unit * samples * 4;
  return unit * Math.max(1, Math.floor(most / unitBytes));
}

/**
 * Hands each band of `source`, top first, to `work`: its height a multiple
 * of `unit` rows (a strip's, a block's), at most `limits.band` bytes. Two
 * bands are out at once: one being worked on, the next read meanwhile.
 * Nothing is still being read once this ends or throws, so the caller may
 * let the picture go.
 */
export async function eachBand(
  source: FloatRows,
  unit: number,
  limits: BandLimits,
  work: (floats: Float32Array, top: number, rows: number) => Promise<void>,
  samples = 4,
): Promise<void> {
  const { width, height } = source;
  const most = bandRows(width, unit, samples, limits.band ?? BAND_BYTES);
  let before: Promise<void> = Promise.resolve();
  for (let top = 0; top < height; top += most) {
    const rows = Math.min(most, height - top);
    const floats = await source.rows(top, rows);
    await before;
    before = work(floats, top, rows);
    // Heard at the next turn, or below; the read between may fail first.
    before.catch(() => {});
  }
  await before;
}

/**
 * Whether every pixel of `source` passes `solid` by its alpha, read a band
 * at a time up to the first that doesn't.
 */
export async function everyAlpha(
  source: FloatRows,
  limits: BandLimits,
  solid: (alpha: number) => boolean,
  unit = 1,
): Promise<boolean> {
  const { width, height } = source;
  const most = bandRows(width, unit, 4, limits.band ?? BAND_BYTES);
  for (let top = 0; top < height; top += most) {
    const floats = await source.rows(top, Math.min(most, height - top));
    for (let i = 3; i < floats.length; i += 4) {
      if (!solid(floats[i])) return false;
    }
  }
  return true;
}

/** `isOpaque` of a picture read a band at a time: a NaN or anything under 1 is see-through. */
export const rowsOpaque = (source: FloatRows, limits: BandLimits = {}) =>
  everyAlpha(source, limits, (alpha) => alpha >= 1);
