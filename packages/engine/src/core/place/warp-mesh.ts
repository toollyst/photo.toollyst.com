import type { Placement, WarpMesh } from '../types';
import { identityWarp, warpPoint } from './placement';

/*
 * A warp's mesh as a hand works on it: in 0–1 of the box before the warp
 * (`WarpMesh.frame` says how the box grew), its points or any place between
 * them pulled, its grid another. Pure.
 */

/** A box's warp in 0–1 of the box as it was before it, as `withWarp` takes one; null without one. */
export function warpOf({ warp }: Placement): WarpMesh | null {
  if (!warp) return null;
  const { frame, ...mesh } = warp;
  if (!frame) return mesh;
  return {
    ...mesh,
    points: mesh.points.map((n, i) =>
      i % 2 ? (n - frame.y) / frame.height : (n - frame.x) / frame.width,
    ),
  };
}

/** How much each of `count` points in a row has of the place `at` (0–1) along it: a Catmull-Rom line through them, straight past its ends. */
function along(count: number, at: number): number[] {
  const place = Math.min(1, Math.max(0, at)) * (count - 1);
  const i = Math.min(Math.floor(place), count - 2);
  const u = place - i;
  const out = new Array<number>(count).fill(0);
  const add = (k: number, by: number) => {
    // The line through the last two goes on.
    if (k < 0) {
      out[0] += 2 * by;
      out[1] -= by;
    } else if (k >= count) {
      out[count - 1] += 2 * by;
      out[count - 2] -= by;
    } else out[k] += by;
  };
  add(i - 1, -0.5 * u + u ** 2 - 0.5 * u ** 3);
  add(i, 1 - 2.5 * u ** 2 + 1.5 * u ** 3);
  add(i + 1, 0.5 * u + 2 * u ** 2 - 1.5 * u ** 3);
  add(i + 2, -0.5 * u ** 2 + 0.5 * u ** 3);
  return out;
}

/** The mesh with the place (s, t) of the picture moved by so much, its points moved as little as does that: those near it the most. */
export function pulledWarp(
  mesh: WarpMesh,
  at: { s: number; t: number },
  by: { x: number; y: number },
): WarpMesh {
  const { columns, rows, points } = mesh;
  const across = along(columns, at.s);
  const down = along(rows, at.t);
  const all = down.flatMap((v) => across.map((u) => u * v));
  const sum = all.reduce((total, w) => total + w * w, 0);
  return {
    columns,
    rows,
    points: points.map((n, k) => {
      const share = all[k >> 1] / sum;
      return n + share * (k % 2 ? by.y : by.x);
    }),
  };
}

/** One of its points put somewhere else. */
export const putWarpPoint = (
  { columns, rows, points }: WarpMesh,
  index: number,
  { x, y }: { x: number; y: number },
): WarpMesh => ({
  columns,
  rows,
  points: points.map((n, k) => (k >> 1 === index ? (k % 2 ? y : x) : n)),
});

/** The same bend, as near as so many points have it; flat when there is none. */
export function regridWarp(
  mesh: WarpMesh | null,
  columns: number,
  rows: number,
): WarpMesh {
  if (!mesh) return identityWarp(columns, rows);
  if (mesh.columns === columns && mesh.rows === rows) return mesh;
  const points: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      points.push(...warpPoint(mesh, i / (columns - 1), j / (rows - 1)));
    }
  }
  return { columns, rows, points };
}

/** Places looked at along each side of the picture for the one nearest. */
const LOOKED = 24;

/** Which place (s, t) of the picture a mesh has at a point; null where the picture isn't. */
export function warpPlace(
  mesh: WarpMesh,
  x: number,
  y: number,
): { s: number; t: number } | null {
  const { s, t, off } = nearestPlace(mesh, x, y);
  return off < 0.01 ? { s, t } : null;
}

/** The place of the picture a mesh has nearest a point, and how far from it that is. */
export function nearestPlace(
  mesh: WarpMesh,
  x: number,
  y: number,
): { s: number; t: number; off: number } {
  const off = (s: number, t: number) => {
    const [u, v] = warpPoint(mesh, s, t);
    return [u - x, v - y];
  };
  let best = { s: 0, t: 0, far: Number.POSITIVE_INFINITY };
  for (let j = 0; j <= LOOKED; j++) {
    for (let i = 0; i <= LOOKED; i++) {
      const [s, t] = [i / LOOKED, j / LOOKED];
      const far = Math.hypot(...off(s, t));
      if (far < best.far) best = { s, t, far };
    }
  }
  // Newton's steps from there, kept on the picture.
  let { s, t } = best;
  const D = 1e-4;
  for (let k = 0; k < 12; k++) {
    const [ex, ey] = off(s, t);
    if (Math.hypot(ex, ey) < 1e-6) break;
    const hs = s > 0.5 ? -D : D;
    const ht = t > 0.5 ? -D : D;
    const [ax, ay] = off(s + hs, t);
    const [bx, by] = off(s, t + ht);
    const [a, c] = [(ax - ex) / hs, (ay - ey) / hs];
    const [b, d] = [(bx - ex) / ht, (by - ey) / ht];
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-9) break;
    s = Math.min(1, Math.max(0, s - (d * ex - b * ey) / det));
    t = Math.min(1, Math.max(0, t - (a * ey - c * ex) / det));
  }
  return { s, t, off: Math.hypot(...off(s, t)) };
}
