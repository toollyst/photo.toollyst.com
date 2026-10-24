/*
 * Rows of 32-bit floats as files hold them: the floating-point predictor
 * (TIFF's predictor 3, Photoshop's "ZIP with prediction" at 32 bits) both
 * ways, and the 8-bit engine's bytes as floats and back. Pure, and nothing
 * else: the file workers run it (`file-worker/`), with no color code.
 */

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
