import {
  applyHomography,
  isConvexQuad,
  normalizeWarp,
  squareToQuad,
  warpPoint,
} from './placement';
import type { Size, WarpMesh } from './types';
import { bendPath, type PathData } from './vector-path';
import { type WarpMap, type WarpStyle, warpMap } from './warp-styles';

/*
 * Illustrator's Envelope Distort on vector artwork: its outline bent
 * through a ready-made warp (Make with Warp: the styles text bends by,
 * `warpMap`), a mesh (Make with Mesh: `WarpMesh`, as pictures bend) or
 * four corners seen in perspective (a projective map: the perspective
 * grid's planes, `core/perspective-grid.ts`), the
 * curves cut finely and kept curves (`bendPath`, as bent text is). Both are
 * maps of the layer's box, 0–1 across and down; the outline stays vector
 * and the envelope stays values on the layer, to change or take off.
 */

/** What bends a layer: a style with its bend and distortions, or a mesh. */
export type Envelope =
  | {
      style: WarpStyle;
      bend: number;
      horizontal?: number;
      vertical?: number;
      axis?: 'horizontal' | 'vertical';
    }
  | { mesh: WarpMesh }
  /** Where the box's corners go: top left, top right, bottom right, bottom left, 0–1 of it. */
  | { corners: number[] };

/** The four corners of a mesh, in the order `corners` takes them. */
export function meshCorners(mesh: WarpMesh): number[] | null {
  const { columns, rows, points } = mesh;
  if (points.length !== columns * rows * 2) return null;
  const at = (i: number) => [points[i * 2], points[i * 2 + 1]];
  return [
    ...at(0),
    ...at(columns - 1),
    ...at(columns * rows - 1),
    ...at(columns * (rows - 1)),
  ];
}

/**
 * The box's square seen in perspective, its corners at `corners`: a
 * projective map, straight lines staying straight. Null when the corners
 * are the box's own or make no quad that bulges out.
 */
export function cornersMap(corners: readonly number[]): WarpMap | null {
  if (corners.length !== 8 || !corners.every(Number.isFinite)) return null;
  if (
    corners.every((n, i) => Math.abs(n - [0, 0, 1, 0, 1, 1, 0, 1][i]) < 1e-9)
  ) {
    return null;
  }
  const m = isConvexQuad(corners) ? squareToQuad(corners) : null;
  return m ? (s, t) => applyHomography(m, s, t) : null;
}

/**
 * A mesh as a map of its box that goes on straight past the edges (the way
 * the mesh runs at its edge), so outlines reaching out of the box (an
 * offset, a copy moved) bend on with it rather than flattening there.
 */
export function meshMap(mesh: WarpMesh): WarpMap {
  const e = 1e-3;
  return (s, t) => {
    const cs = Math.min(1, Math.max(0, s));
    const ct = Math.min(1, Math.max(0, t));
    let [x, y] = warpPoint(mesh, cs, ct);
    if (s !== cs) {
      const back = cs === 1 ? 1 - e : e;
      const [bx, by] = warpPoint(mesh, back, ct);
      const k = (s - cs) / (cs - back);
      x += (x - bx) * k;
      y += (y - by) * k;
    }
    if (t !== ct) {
      const back = ct === 1 ? 1 - e : e;
      const [bx, by] = warpPoint(mesh, cs, back);
      const k = (t - ct) / (ct - back);
      x += (x - bx) * k;
      y += (y - by) * k;
    }
    return [x, y];
  };
}

/**
 * The map of the box an envelope bends by, for a box `aspect` wide per 1
 * high; null when it leaves the box as it is (no bend, a flat mesh).
 */
export function envelopeMap(
  envelope: Envelope,
  aspect: number,
): WarpMap | null {
  if ('corners' in envelope) return cornersMap(envelope.corners);
  if ('mesh' in envelope) {
    const mesh = normalizeWarp(envelope.mesh);
    return mesh ? meshMap(mesh) : null;
  }
  const { style, bend, horizontal = 0, vertical = 0, axis } = envelope;
  if (!bend && !horizontal && !vertical) return null;
  return warpMap(style, bend, { horizontal, vertical, axis, aspect });
}

/**
 * An outline in pixels around the middle of a box `box` big, bent by
 * `map` (of the box, 0–1): its curves cut into pieces of about a 40th of
 * the box, each bent, so lines bend too.
 */
export function envelopePath(
  path: PathData,
  map: WarpMap,
  box: Size,
): PathData {
  const w = box.width || 1;
  const h = box.height || 1;
  return bendPath(
    path,
    (point) => {
      const [s, t] = map(point.x / w + 0.5, point.y / h + 0.5);
      return { x: (s - 0.5) * w, y: (t - 0.5) * h };
    },
    Math.max(w, h) / 40,
  );
}
