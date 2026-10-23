/*
 * The curves a pixel pass reads through `table` (`curve_at`), made on the
 * CPU as floats from the same functions the 8-bit tables round. Pure: no
 * GPU, so tests check them against the 8-bit tables.
 */

/**
 * Samples of a curve over 0–1: 16 between two 8-bit levels, so every level
 * is a sample (an 8-bit picture reads the curve exactly where the 8-bit
 * table does) and the curve between them is as fine as 12 bits.
 */
export const CURVE_SAMPLES = 255 * 16 + 1;

/** `curve` at `count` even steps over 0–1, as floats. */
export function sampleCurve(
  curve: (x: number) => number,
  count = CURVE_SAMPLES,
): Float32Array {
  const last = count - 1;
  return Float32Array.from({ length: count }, (_, i) => curve(i / last));
}

/** Curves one after another in one table; `starts[i]` is where curve i begins. */
export function joinCurves(curves: readonly Float32Array[]): {
  table: Float32Array;
  starts: number[];
} {
  const table = new Float32Array(
    curves.reduce((sum, curve) => sum + curve.length, 0),
  );
  const starts: number[] = [];
  let at = 0;
  for (const curve of curves) {
    starts.push(at);
    table.set(curve, at);
    at += curve.length;
  }
  return { table, starts };
}
