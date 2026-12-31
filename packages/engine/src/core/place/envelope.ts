import { bendPath, type PathData, type PathXY } from '../path/vector-path';
import type { Size, WarpMesh } from '../types';
import { type PuppetMode, pinnedPoint } from './mls';
import {
  applyHomography,
  isConvexQuad,
  normalizeWarp,
  squareToQuad,
  warpPoint,
} from './placement';
import { type WarpMap, type WarpStyle, warpMap } from './warp-styles';

/*
 * Illustrator's Envelope Distort on vector artwork: its outline bent
 * through a ready-made warp (Make with Warp: the styles text bends by,
 * `warpMap`), a mesh (Make with Mesh: `WarpMesh`, as pictures bend),
 * four corners seen in perspective (a projective map: the perspective
 * grid's planes, `core/place/perspective-grid.ts`) or another object's outline
 * (Make with Top Object: a Coons patch over its four sides) or pins
 * (Illustrator's Puppet Warp: moving least squares, `core/place/mls.ts`), the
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
  | { corners: number[] }
  /**
   * Into an outline (Make with Top Object), in 0–1 units of the envelope's
   * box. Several things bend in one envelope as one: `within` is where this
   * one's box sits in the envelope's (a 2 × 2 mesh: its corners there);
   * the envelope's own box when left out.
   */
  | { outline: PathData; within?: WarpMesh }
  /**
   * Puppet Warp: pins put on it (`from`, 0–1 of the box) and where they
   * are now (`to`); the rest bends round them, `mode` how freely.
   */
  | { pins: EnvelopePin[]; mode: PuppetMode; reach?: number };

/** A puppet pin: where it was put and where it is, 0–1 of the box. */
export type EnvelopePin = { from: [number, number]; to: [number, number] };

/**
 * The map pins make of a box `aspect` wide per 1 high (moving least
 * squares in its true proportions); null when no pin moved.
 */
export function pinsMap(
  pins: readonly EnvelopePin[],
  mode: PuppetMode,
  reach: number,
  aspect: number,
): WarpMap | null {
  const moved = pins.some(
    ({ from, to }) =>
      Math.abs(from[0] - to[0]) > 1e-9 || Math.abs(from[1] - to[1]) > 1e-9,
  );
  if (!moved) return null;
  const a = aspect > 0 ? aspect : 1;
  const p = pins.map(({ from }): [number, number] => [from[0] * a, from[1]]);
  const q = pins.map(({ to }): [number, number] => [to[0] * a, to[1]]);
  return (s, t) => {
    const [x, y] = pinnedPoint([s * a, t], p, q, mode, reach);
    return [x / a, y];
  };
}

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
export const meshMap = (mesh: WarpMesh): WarpMap =>
  pastEdges((s, t) => warpPoint(mesh, s, t));

/** A map of the box (0–1) that goes on straight past its edges, the way it runs there. */
function pastEdges(at: WarpMap): WarpMap {
  const e = 1e-3;
  return (s, t) => {
    const cs = Math.min(1, Math.max(0, s));
    const ct = Math.min(1, Math.max(0, t));
    let [x, y] = at(cs, ct);
    if (s !== cs) {
      const back = cs === 1 ? 1 - e : e;
      const [bx, by] = at(back, ct);
      const k = (s - cs) / (cs - back);
      x += (x - bx) * k;
      y += (y - by) * k;
    }
    if (t !== ct) {
      const back = ct === 1 ? 1 - e : e;
      const [bx, by] = at(cs, back);
      const k = (t - ct) / (ct - back);
      x += (x - bx) * k;
      y += (y - by) * k;
    }
    return [x, y];
  };
}

/** Pieces each curve of an outline is cut into, to walk it. */
const OUTLINE_PIECES = 24;

/** An outline's first closed part as points along it, curves cut fine. */
function outlinePoints(
  path: PathData,
): { points: PathXY[]; anchors: number[] } | null {
  const part = path.find((each) => each.closed && each.points.length >= 3);
  if (!part) return null;
  const { points } = part;
  const out: PathXY[] = [];
  const anchors: number[] = [];
  for (let index = 0; index < points.length; index++) {
    anchors.push(out.length);
    const from = points[index];
    const to = points[(index + 1) % points.length];
    const c1 = from.out ?? from;
    const c2 = to.in ?? to;
    const curved = !!(from.out || to.in);
    const count = curved ? OUTLINE_PIECES : 1;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const u = 1 - t;
      out.push({
        x:
          u * u * u * from.x +
          3 * u * u * t * c1.x +
          3 * u * t * t * c2.x +
          t * t * t * to.x,
        y:
          u * u * u * from.y +
          3 * u * u * t * c1.y +
          3 * u * t * t * c2.y +
          t * t * t * to.y,
      });
    }
  }
  return { points: out, anchors };
}

/** A side of the outline walked by its length: 0 at its first point, 1 at its last. */
function sideWalk(points: PathXY[]): (u: number) => PathXY {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    lengths.push(lengths[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengths[lengths.length - 1] || 1;
  return (u) => {
    const at = Math.min(1, Math.max(0, u)) * total;
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < at) i++;
    const span = lengths[i] - lengths[i - 1] || 1;
    const k = (at - lengths[i - 1]) / span;
    const a = points[i - 1];
    const b = points[i];
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };
}

/**
 * The box (0–1) bent into an outline, as Illustrator's Make with Top
 * Object: the outline's points nearest its bounds' corners split it into
 * four sides, and a Coons patch between them fills it, the box's edges
 * going along the sides. Null when the outline has no closed part with
 * four corners in order.
 */
export function outlineMap(
  outline: PathData,
  within?: WarpMesh,
): WarpMap | null {
  const found = outlinePoints(outline);
  if (!found) return null;
  let { points } = found;
  const n = points.length;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  if (!(right - left > 1e-6 && bottom - top > 1e-6)) return null;
  // The points nearest the bounds' corners, of `among`.
  const corners = (among: number[]) =>
    [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ].map(([x, y]) => {
      let best = among[0];
      let far = Infinity;
      for (const i of among) {
        const d = Math.hypot(points[i].x - x, points[i].y - y);
        if (d < far) [best, far] = [i, d];
      }
      return best;
    });
  const inOrder = (at: number[]) => {
    const ahead = at.map((i) => (i - at[0] + n) % n);
    return ahead[1] > 0 && ahead[1] < ahead[2] && ahead[2] < ahead[3];
  };
  const every = points.map((_, i) => i);
  const BOUNDS = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
  const diagonal = Math.hypot(right - left, bottom - top);
  // Whether each corner has one anchor clearly nearest it (an ellipse's
  // corners have two, its top and its left alike).
  const clear = (anchors: number[]) =>
    anchors.length >= 4 &&
    BOUNDS.every(([x, y]) => {
      const [first, second] = anchors
        .map((i) => Math.hypot(points[i].x - x, points[i].y - y))
        .sort((a, b) => a - b);
      return second - first > diagonal * 0.02;
    });
  // Its anchor points, as Illustrator takes them, when they mark the
  // corners; else the points along it nearest them.
  const pick = (anchors: number[]) => {
    const anchored = corners(anchors);
    if (clear(anchors) && inOrder(anchored)) return anchored;
    const near = corners(every);
    return inOrder(near) ? near : null;
  };
  let at = pick(found.anchors);
  if (!at) {
    points = [...points].reverse();
    at = pick(found.anchors.map((i) => n - 1 - i));
    if (!at) return null;
  }
  const corner = at;
  const walk = (from: number, to: number) => {
    const list: PathXY[] = [];
    for (let i = from; ; i = (i + 1) % n) {
      list.push(points[i]);
      if (i === to) break;
    }
    return list;
  };
  const [tl, tr, br, bl] = corner.map((i) => points[i]);
  const topSide = sideWalk(walk(corner[0], corner[1]));
  const rightSide = sideWalk(walk(corner[1], corner[2]));
  const bottomSide = sideWalk(walk(corner[2], corner[3]).reverse());
  const leftSide = sideWalk(walk(corner[3], corner[0]).reverse());
  const coons: WarpMap = (s, t) => {
    const a = topSide(s);
    const b = bottomSide(s);
    const l = leftSide(t);
    const r = rightSide(t);
    const x =
      (1 - t) * a.x +
      t * b.x +
      (1 - s) * l.x +
      s * r.x -
      ((1 - s) * (1 - t) * tl.x +
        s * (1 - t) * tr.x +
        s * t * br.x +
        (1 - s) * t * bl.x);
    const y =
      (1 - t) * a.y +
      t * b.y +
      (1 - s) * l.y +
      s * r.y -
      ((1 - s) * (1 - t) * tl.y +
        s * (1 - t) * tr.y +
        s * t * br.y +
        (1 - s) * t * bl.y);
    return [x, y];
  };
  const map = pastEdges(coons);
  const place = within ? withinMap(within) : null;
  if (!place) return map;
  // This box's points in the envelope's, bent, and back in this box's.
  return (s, t) => {
    const [u, v] = place.to(s, t);
    const [x, y] = map(u, v);
    return place.from(x, y);
  };
}

/** A box's place in another as an affine map there and back, from its corners (a 2 × 2 mesh). */
function withinMap(within: WarpMesh): { to: WarpMap; from: WarpMap } | null {
  const mesh = normalizeWarp(within);
  if (mesh?.columns !== 2 || mesh.rows !== 2) return null;
  const [ox, oy, rx, ry, dx, dy] = mesh.points;
  const [ax, ay] = [rx - ox, ry - oy];
  const [bx, by] = [dx - ox, dy - oy];
  const det = ax * by - ay * bx;
  if (Math.abs(det) < 1e-12) return null;
  return {
    to: (s, t) => [ox + s * ax + t * bx, oy + s * ay + t * by],
    from: (x, y) => {
      const [px, py] = [x - ox, y - oy];
      return [(px * by - py * bx) / det, (ax * py - ay * px) / det];
    },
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
  if ('pins' in envelope) {
    return pinsMap(envelope.pins, envelope.mode, envelope.reach ?? 1, aspect);
  }
  if ('outline' in envelope) {
    return outlineMap(envelope.outline, envelope.within);
  }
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
