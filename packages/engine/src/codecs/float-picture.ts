import type { ProfileSpec } from '../color/icc';

/*
 * A picture at the file's full precision, as the 32-bit engine takes it
 * (docs/high-bit-pipeline.md): four floats a pixel, nothing rounded to
 * bytes or clamped to 0–1, read from the file's bytes without the
 * browser's 8-bit, sRGB-clamping decode. The decoders hand it over in the
 * file's own colors; `toWorkingSpace` (color/working-space.ts) brings it
 * into the working space, extended sRGB. Pure data.
 */

export type FloatPicture = {
  width: number;
  height: number;
  /**
   * RGBA, four floats a pixel, row by row; alpha straight (not
   * premultiplied), 0–1. The colors are in `profile`'s space (else
   * `space`'s, else already the working space: sRGB-encoded, unclamped).
   * Gray is spread to R, G and B.
   */
  data: Float32Array;
  /** Bits a sample in the file (1, 2, 4, 8, 16 or 32): how fine its steps are. */
  bits: number;
  /** The ICC profile the file embeds, its bytes as they were. */
  profile?: Uint8Array;
  /** The colors the file names without a profile (PNG's cHRM and gAMA). */
  space?: ProfileSpec;
  /**
   * The values are linear light: the space's primaries without its tone
   * curve, as 32-bit (float) files keep them.
   */
  linear?: boolean;
};

/** zlib bytes inflated by the platform (DecompressionStream: a window, a worker and Node have it). */
export async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Undoes the floating-point predictor (TIFF's predictor 3, Photoshop's
 * "ZIP with prediction" at 32 bits) on one row in place: the bytes were
 * differenced `stride` apart after each value was split into planes of
 * its bytes, most significant first. Leaves the values big-endian.
 */
export function undoFloatPredictor(
  row: Uint8Array,
  bytesPer: number,
  stride: number,
) {
  for (let i = stride; i < row.length; i++) {
    row[i] = (row[i] + row[i - stride]) & 255;
  }
  const planes = row.slice();
  const count = row.length / bytesPer;
  for (let k = 0; k < count; k++) {
    for (let b = 0; b < bytesPer; b++) {
      row[k * bytesPer + b] = planes[b * count + k];
    }
  }
}
