import type { ProfileSpec } from '../color/icc';
import { writeIcc } from '../color/icc-file';
import { RGB_SPACES } from '../color/profiles';

/*
 * A picture at full precision, as the 32-bit engine takes it in and hands
 * it out (docs/high-bit-pipeline.md): four floats a pixel, nothing rounded
 * to bytes or clamped to 0–1. The decoders read it from the file's bytes
 * without the browser's 8-bit, sRGB-clamping decode, in the file's own
 * colors; `toWorkingSpace` (color/working-space.ts) brings it into the
 * working space, extended sRGB. The GPU engine reads its finished picture
 * back as one, and the file writers at 8, 16 and 32 bits take it; what they
 * share is here too: whether it is opaque, a sample as 16 bits, and the
 * linear light that 32-bit files (Photoshop's 32 Bits/Channel, OpenEXR)
 * hold. Pure.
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
  /**
   * Bits a sample in the file it was read from (1, 2, 4, 8, 16 or 32):
   * how fine its steps are. Decoders give it; a computed picture has none.
   */
  bits?: number;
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

/**
 * `undoFloatPredictor` straight into the floats' bits, for a reader that
 * keeps every bit (a NaN's payload too): the first `count` values of the
 * row go to `words` from `at`. Works on `row` in place.
 */
export function floatRowWords(
  row: Uint8Array,
  stride: number,
  words: Uint32Array,
  at: number,
  count: number,
) {
  // A byte array wraps each sum to a byte itself.
  for (let i = stride; i < row.length; i++) row[i] += row[i - stride];
  const n = row.length / 4;
  const n2 = n * 2;
  const n3 = n * 3;
  for (let i = 0; i < count; i++) {
    words[at + i] =
      (row[i] << 24) | (row[n + i] << 16) | (row[n2 + i] << 8) | row[n3 + i];
  }
}

/**
 * What a 32-bit float file holds: `linear` light (the sRGB tone curve
 * undone, as Photoshop's 32-bit mode and OpenEXR keep it; the default), or
 * the samples `as-given` (the caller already put them in the file's space).
 */
export type FloatTransfer = 'linear' | 'as-given';

/** Every pixel fully opaque, so a file can leave alpha out. */
export function isOpaque(picture: FloatPicture): boolean {
  const { data } = picture;
  for (let i = 3; i < data.length; i += 4) {
    if (!(data[i] >= 1)) return false;
  }
  return true;
}

/** 8-bit samples as floats, each byte / 255: what the 8-bit engine drew, kept at 32 bits. */
export function floatsOfBytes(bytes: ArrayLike<number>): Float32Array {
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] / 255;
  return out;
}

/**
 * Floats as 8-bit samples for the 8-bit engine, each rounded to the
 * nearest byte, cut to 0–1 (NaN is 0): `floatsOfBytes`' come back as the
 * bytes they were.
 */
export function bytesOfFloats(
  data: Float32Array,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(data.length);
  // A clamped array cuts, rounds (half to even) and makes NaN 0 itself.
  for (let i = 0; i < data.length; i++) out[i] = data[i] * 255;
  return out;
}

/** A sample 0–1 as 16 bits, 0–65535; below 0 (and NaN) is 0, above 1 is 65535. */
export function sample16(value: number): number {
  return value > 0 ? (value < 1 ? Math.round(value * 65535) : 65535) : 0;
}

/** An extended sRGB sample as linear light: the curve mirrored below 0, carried on above 1. */
export function linearOf(value: number): number {
  const v = Math.abs(value);
  const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return value < 0 ? -linear : linear;
}

/** The picture's samples as a 32-bit file holds them: colors through `transfer`, alpha as is. */
export function floatSamples(
  picture: FloatPicture,
  transfer: FloatTransfer,
): Float32Array {
  if (transfer === 'as-given') return picture.data;
  const out = new Float32Array(picture.data.length);
  const { data } = picture;
  for (let i = 0; i < data.length; i += 4) {
    out[i] = linearOf(data[i]);
    out[i + 1] = linearOf(data[i + 1]);
    out[i + 2] = linearOf(data[i + 2]);
    out[i + 3] = data[i + 3];
  }
  return out;
}

let linearIcc: Uint8Array | null = null;

/**
 * sRGB's primaries with a straight (gamma 1) tone curve, the profile
 * Photoshop gives a 32-bit sRGB document: what a 32-bit TIFF or PSD of
 * linear samples embeds when the caller gives none.
 */
export function linearSrgbIcc(): Uint8Array {
  const straight = { kind: 'gamma', gamma: 1 } as const;
  linearIcc ??= writeIcc({
    ...RGB_SPACES.srgb,
    name: 'sRGB IEC61966-2.1 (Linear RGB Profile)',
    shaper: {
      primaries: RGB_SPACES.srgb.shaper?.primaries,
      curves: [straight, straight, straight],
    },
  });
  return linearIcc;
}

/**
 * Photoshop's (and TIFF's, Predictor 3) way of making floats compress: a
 * row of `count` floats as four planes of bytes, most significant first,
 * then each byte as the step from the one `stride` before it. `row` holds
 * the floats; the result goes to `out` (4 × count bytes).
 */
export function predictFloatRow(
  row: Float32Array,
  out: Uint8Array,
  stride: number,
): void {
  const count = row.length;
  // A float's bits as one number, the same in any byte order.
  const bits = new Uint32Array(row.buffer, row.byteOffset, count);
  for (let i = 0; i < count; i++) {
    const b = bits[i];
    out[i] = b >>> 24;
    out[count + i] = (b >>> 16) & 255;
    out[2 * count + i] = (b >>> 8) & 255;
    out[3 * count + i] = b & 255;
  }
  for (let i = count * 4 - 1; i >= stride; i--) {
    out[i] = (out[i] - out[i - stride]) & 255;
  }
}
