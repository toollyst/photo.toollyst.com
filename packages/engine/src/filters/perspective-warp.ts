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
type Quad = [Point, Point, Point, Point];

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
function inside(quad: Quad, x: number, y: number) {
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
 * Where each pixel of a `width` × `height` result reads the picture, in
 * pixels (x, y pairs, row by row), as `remapPixels` reads it; null when
 * nothing moves.
 */
export function perspectiveWarpMap(
  planes: readonly WarpPlane[],
  width: number,
  height: number,
): Float32Array | null {
  if (!planes.length || isPlainWarp(planes)) return null;
  // Each plane's result back to the picture.
  const backs = planes.map(({ from, to }) =>
    fitHomography(
      to.map(([ax, ay], k) => ({ ax, ay, bx: from[k][0], by: from[k][1] })),
    ),
  );
  const usable = planes
    .map((plane, k) => ({ quad: plane.to, back: backs[k] }))
    .filter((plane): plane is { quad: Quad; back: Homography } => !!plane.back);
  if (!usable.length) return null;
  const out = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    const py = y + 0.5;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      let back = usable.find(({ quad }) => inside(quad, px, py))?.back;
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
