import type { Drawn } from './likeness';

/*
 * How far a line of text is still turned in its strip: the box round a
 * line leans with whichever letters stick out of it. Set level, its feet
 * and tops are each in one row, so the ink changes most from row to row.
 * Pure.
 */

/** Turned at most this far, in degrees, looked at this finely. */
const MOST = 1.5;
const STEP = 0.1;
/** How much less a turn counts, for each degree of it. */
const LESS = 0.08;
/** Columns looked at together. */
const WIDE = 2;

/** The turn left in it, in degrees clockwise. `likely` is one it may have, which it keeps where another is hardly better. */
export function tiltOf(
  { cover, width, height }: Drawn,
  likely: number | null = null,
): number {
  const columns = Math.floor(width / WIDE);
  if (columns < height / WIDE) return 0;
  const ink = new Float32Array(columns * height);
  for (let x = 0; x < columns * WIDE; x++)
    for (let y = 0; y < height; y++)
      ink[Math.floor(x / WIDE) * height + y] += cover[y * width + x];
  const rows = new Float32Array(height * 2);
  /** How much the ink changes from row to row, seen turned by `angle`. */
  const edges = (angle: number) => {
    rows.fill(0);
    const slope = Math.tan((angle * Math.PI) / 180) * WIDE;
    for (let x = 0; x < columns; x++) {
      const shift = height / 2 - (x - columns / 2) * slope;
      const whole = Math.floor(shift);
      const part = shift - whole;
      for (let y = 0; y < height; y++) {
        const dark = ink[x * height + y];
        if (!dark) continue;
        const to = y + whole;
        if (to < 0 || to + 1 >= rows.length) continue;
        rows[to] += dark * (1 - part);
        rows[to + 1] += dark * part;
      }
    }
    let sum = 0;
    for (let y = 1; y < rows.length; y++) sum += (rows[y] - rows[y - 1]) ** 2;
    return sum;
  };
  let best = { angle: 0, edges: 0 };
  for (let i = -MOST / STEP; i <= MOST / STEP; i++) {
    const angle = i * STEP;
    // The box is seldom far off.
    const found = edges(angle) * (1 - LESS * Math.abs(angle));
    if (found > best.edges) best = { angle, edges: found };
  }
  if (likely !== null && Math.abs(likely) <= MOST) {
    if (edges(likely) > best.edges * AS_GOOD) return likely;
  }
  return best.angle;
}

/** As good as the best, of what it likely is. */
const AS_GOOD = 0.7;
