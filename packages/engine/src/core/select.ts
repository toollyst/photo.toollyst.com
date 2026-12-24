/*
 * One value by its place in order, without sorting: a quarter or a median
 * of millions of floats.
 */

/** A float's bits as a number that orders as the floats do (−0 before 0, every NaN last, as typed arrays sort). */
const orderOf = (bits: number) =>
  (bits & 0x7fffffff) > 0x7f800000
    ? 0xffffffff
    : bits < 0
      ? ~bits >>> 0
      : (bits | 0x80000000) >>> 0;

/**
 * The value `place` would hold in `values` sorted (`values.sort()[place]`,
 * to the bit), found by counting the floats' high halves, then the low
 * halves of those that share the one it is in. `values` stays as it is.
 */
export function valueAtPlace(values: Float32Array, place: number): number {
  const bits = new Int32Array(values.buffer, values.byteOffset, values.length);
  const counts = new Uint32Array(65536);
  for (let i = 0; i < bits.length; i++) counts[orderOf(bits[i]) >>> 16]++;
  let left = place;
  let high = 0;
  while (left >= counts[high]) left -= counts[high++];
  counts.fill(0);
  for (let i = 0; i < bits.length; i++) {
    const order = orderOf(bits[i]);
    if (order >>> 16 === high) counts[order & 0xffff]++;
  }
  let low = 0;
  while (left >= counts[low]) left -= counts[low++];
  const order = ((high << 16) | low) >>> 0;
  if (order === 0xffffffff) return Number.NaN;
  return new Float32Array(
    Int32Array.of(order & 0x80000000 ? order & 0x7fffffff : ~order).buffer,
  )[0];
}
