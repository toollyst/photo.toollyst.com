import type { Stroke } from '../core/types';
import { applyH, fitHomography, type Homography } from '../stack/homography';

/*
 * Photoshop's Perspective Warp: planes laid over the picture along what is
 * flat in it (a building's two walls), each a quad of four corners, then
 * the corners moved; each plane's part of the picture goes where its quad
 * went by the perspective (homography) between the two. What lies past
 * every plane follows the nearest one. Pure: a map from each pixel of the
 * result to where it reads the picture, the same at any size.
 */

type Point = [number, number];
export type Quad = [Point, Point, Point, Point];

export type WarpPlane = { from: Quad; to: Quad };

/** A quad of a stroke's first four points (0–1), in pixels; null with fewer. */
function quadOf(stroke: Stroke | undefined, width: number, height: number) {
  if (!stroke || stroke.points.length < 8) return null;
  const p = stroke.points;
  return [0, 1, 2, 3].map(
    (k): Point => [p[k * 2] * width, p[k * 2 + 1] * height],
  ) as Quad;
}

/**
 * The planes of a layout (each a stroke of four corners, clockwise from top
 * left, 0–1) and where their corners went (`warped`, the same order; a
 * plane not moved keeps its layout), in pixels.
 */
export function warpPlanes(
  layout: readonly Stroke[],
  warped: readonly Stroke[],
  width: number,
  height: number,
): WarpPlane[] {
  return layout.flatMap((stroke, i) => {
    const from = quadOf(stroke, width, height);
    if (!from) return [];
    return [{ from, to: quadOf(warped[i], width, height) ?? from }];
  });
}

/** Whether a point is inside a quad (even–odd). */
export function insideQuad(quad: Quad, x: number, y: number) {
  let on = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [xi, yi] = quad[i];
    const [xj, yj] = quad[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      on = !on;
    }
  }
  return on;
}

/**
 * `insideQuad` for a row of pixels (`y`, centers at y + 0.5) as whole
 * numbers: for each edge, how many pixels from the left it crosses (0 when
 * it doesn't span the row). A pixel x is inside when an odd number of the
 * counts are above x, exactly as `insideQuad` says, so a shader decides
 * the same side of an edge as the CPU's doubles do.
 */
export function quadRowCounts(
  quad: Quad,
  y: number,
  width: number,
): [number, number, number, number] {
  const py = y + 0.5;
  const counts: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [xi, yi] = quad[i];
    const [xj, yj] = quad[j];
    if (yi > py === yj > py) continue;
    // x + 0.5 < at for x below at − 0.5, exact in doubles.
    const at = ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    counts[i] = Math.max(0, Math.min(width, Math.ceil(at - 0.5)));
  }
  return counts;
}

/** How far a point is from a quad's edges. */
function distance(quad: Quad, x: number, y: number) {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [ax, ay] = quad[j];
    const [bx, by] = quad[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
    );
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** Whether no plane's corners moved. */
export const isPlainWarp = (planes: readonly WarpPlane[]) =>
  planes.every(({ from, to }) =>
    from.every(
      ([x, y], k) => Math.abs(x - to[k][0]) + Math.abs(y - to[k][1]) < 1e-6,
    ),
  );

/**
 * Each plane's quad in the result and the perspective from it back to the
 * picture, in order (a pixel in none follows the nearest, the first on a
 * tie); planes whose perspective can't be fitted are left out. Null when
 * nothing moves.
 */
export function warpBacks(
  planes: readonly WarpPlane[],
): { quad: Quad; back: Homography }[] | null {
  if (!planes.length || isPlainWarp(planes)) return null;
  const usable = planes
    .map(({ from, to }) => ({
      quad: to,
      back: fitHomography(
        to.map(([ax, ay], k) => ({ ax, ay, bx: from[k][0], by: from[k][1] })),
      ),
    }))
    .filter((plane): plane is { quad: Quad; back: Homography } => !!plane.back);
  return usable.length ? usable : null;
}

/**
 * Where each pixel of a `width` × `height` result reads the picture, in
 * pixels (x, y pairs, row by row), as `remapPixels` reads it; null when
 * nothing moves.
 */
export function perspectiveWarpMap(
  planes: readonly WarpPlane[],
  width: number,
  height: number,
): Float32Array | null {
  const usable = warpBacks(planes);
  if (!usable) return null;
  const out = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    const py = y + 0.5;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      let back = usable.find(({ quad }) => insideQuad(quad, px, py))?.back;
      if (!back) {
        let near = Number.POSITIVE_INFINITY;
        for (const plane of usable) {
          const d = distance(plane.quad, px, py);
          if (d < near) {
            near = d;
            back = plane.back;
          }
        }
      }
      const [sx, sy] = applyH(back as Homography, px, py);
      const o = (y * width + x) * 2;
      out[o] = Number.isFinite(sx) ? sx : Number.NaN;
      out[o + 1] = Number.isFinite(sy) ? sy : Number.NaN;
    }
  }
  return out;
}
