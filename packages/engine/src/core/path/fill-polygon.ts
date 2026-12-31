/*
 * A closed outline filled into a grid of cells, by scanlines: a cell is in
 * when its middle is (even-odd). Plain arithmetic, no canvas, so the worker
 * and the tests fill alike.
 */

/**
 * Sets `value` in every cell of the `width` × `height` grid `into` whose
 * middle is inside the outline through `points` (in cells, closed).
 */
export function fillPolygon(
  points: readonly { x: number; y: number }[],
  width: number,
  height: number,
  into: Uint8Array,
  value = 1,
): void {
  const n = points.length;
  if (n < 3) return;
  const crossings: number[] = [];
  for (let y = 0; y < height; y++) {
    const cy = y + 0.5;
    crossings.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = points[i];
      const b = points[j];
      if (a.y > cy !== b.y > cy) {
        crossings.push(a.x + ((cy - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    crossings.sort((p, q) => p - q);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil(crossings[k] - 0.5));
      const to = Math.min(width - 1, Math.ceil(crossings[k + 1] - 0.5) - 1);
      for (let x = from; x <= to; x++) into[y * width + x] = value;
    }
  }
}
