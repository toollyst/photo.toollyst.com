import { polylineOf } from '../../src/core/path-walk';
import type { PathData } from '../../src/core/vector-path';

/*
 * The path blur's flow as it was found before (E-20), every piece of every
 * line looked at from every grid point: what the faster way is held to,
 * bit for bit.
 */

/** The flow is worked out on a grid this many pixels apart, then eased between. */
const GRID = 8;

/**
 * The way (a unit vector) the picture moves at each grid point, from the
 * paths (0–1 of the picture). Each subpath counts with its nearest point's
 * way, weighed by the inverse square of the distance.
 */
export function flowBefore(
  width: number,
  height: number,
  paths: PathData,
): { dx: Float32Array; dy: Float32Array; columns: number; rows: number } {
  const columns = Math.ceil(width / GRID) + 1;
  const rows = Math.ceil(height / GRID) + 1;
  const dx = new Float32Array(columns * rows);
  const dy = new Float32Array(columns * rows);
  const lines = paths
    .map((subpath) =>
      polylineOf(subpath, (point) => ({
        x: point.x * width,
        y: point.y * height,
      })),
    )
    .filter((line) => line !== null);
  if (!lines.length) return { dx, dy, columns, rows };
  const short = Math.min(width, height);
  const near = (short * 0.002) ** 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = Math.min(width, i * GRID);
      const y = Math.min(height, j * GRID);
      let sx = 0;
      let sy = 0;
      for (const { xs, ys } of lines) {
        let best = Number.POSITIVE_INFINITY;
        let ux = 0;
        let uy = 0;
        for (let k = 0; k + 1 < xs.length; k++) {
          const ax = xs[k];
          const ay = ys[k];
          const vx = xs[k + 1] - ax;
          const vy = ys[k + 1] - ay;
          const length2 = vx * vx + vy * vy;
          if (!length2) continue;
          const t = Math.min(
            1,
            Math.max(0, ((x - ax) * vx + (y - ay) * vy) / length2),
          );
          const d = (ax + vx * t - x) ** 2 + (ay + vy * t - y) ** 2;
          if (d < best) {
            best = d;
            const length = Math.sqrt(length2);
            ux = vx / length;
            uy = vy / length;
          }
        }
        const w = 1 / Math.max(near, best);
        sx += ux * w;
        sy += uy * w;
      }
      const length = Math.hypot(sx, sy) || 1;
      dx[j * columns + i] = sx / length;
      dy[j * columns + i] = sy / length;
    }
  }
  return { dx, dy, columns, rows };
}
