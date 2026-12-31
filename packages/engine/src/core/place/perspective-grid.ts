import type { Size } from '../types';
import {
  applyHomography,
  type Homography,
  invertHomography,
} from './placement';

/*
 * Illustrator's Perspective Grid: one-, two- or three-point perspective,
 * as vanishing points and the near corner where the planes meet on the
 * ground, all in canvas pixels, and the size of a cell there. Each plane
 * (the left and right walls and the floor) is a projective map from its
 * own cells to the canvas, built as a camera would see three axes: the
 * ground's two and up. A box on a plane is four points of the canvas, so
 * whatever is put on it is drawn in perspective (pictures by their
 * corners, outlines and text by a perspective envelope). Plain math.
 */

export type PerspectivePoint = { x: number; y: number };

/** The planes a grid has: two walls and the ground. */
export const PERSPECTIVE_PLANES = ['left', 'right', 'floor'] as const;
export type PerspectivePlane = (typeof PERSPECTIVE_PLANES)[number];

export type PerspectiveGrid = {
  /** One-, two- or three-point perspective. */
  points: 1 | 2 | 3;
  /**
   * Where lines going away meet, in canvas pixels: one-point has `left`
   * alone (its one vanishing point), two-point `left` and `right` (on the
   * horizon), three-point `vertical` too (where uprights meet).
   */
  left: PerspectivePoint;
  right?: PerspectivePoint;
  vertical?: PerspectivePoint;
  /** Where the planes meet on the ground, nearest the viewer: canvas pixels. */
  origin: PerspectivePoint;
  /** A cell's side, in pixels at the origin. */
  cell: number;
  /** How many cells each plane's grid shows out from the origin. */
  extent?: number;
  /** The same of each wall and up, where a hand put their corners. */
  reach?: PerspectiveReach;
};

/** How far a grid's walls are shown, in cells: the left one, the right one, and up. */
export type PerspectiveReach = { left: number; right: number; up: number };

/** A box on a plane, in its cells: `x` across (right on the canvas), `y` up (or away, on the floor). */
export type PlaneRect = { x: number; y: number; width: number; height: number };

/** A grid's planes show this many cells when it doesn't say. */
export const PERSPECTIVE_EXTENT = 10;

/** A homogeneous point or direction. */
type H3 = [number, number, number];

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const pointOf = (value: unknown): PerspectivePoint | null => {
  const p = value as Partial<PerspectivePoint> | null;
  return p && finite(p.x) && finite(p.y) ? { x: p.x, y: p.y } : null;
};

/** A grid as kept, the parts that read; null when it is no grid. */
export function perspectiveGridOf(kept: unknown): PerspectiveGrid | null {
  if (!kept || typeof kept !== 'object') return null;
  const value = kept as Record<string, unknown>;
  const points = value.points;
  const left = pointOf(value.left);
  const right = pointOf(value.right);
  const vertical = pointOf(value.vertical);
  const origin = pointOf(value.origin);
  const cell = value.cell;
  if (points !== 1 && points !== 2 && points !== 3) return null;
  if (!left || !origin || !finite(cell) || cell <= 0) return null;
  if (points >= 2 && !right) return null;
  if (points === 3 && !vertical) return null;
  const extent = value.extent;
  const reach = value.reach as Partial<PerspectiveReach> | undefined;
  const cells = [reach?.left, reach?.right, reach?.up];
  return {
    points,
    left,
    ...(points >= 2 && right ? { right } : {}),
    ...(points === 3 && vertical ? { vertical } : {}),
    origin,
    cell,
    ...(finite(extent) && extent > 0 ? { extent } : {}),
    ...(cells.every((n) => finite(n) && n > 0)
      ? {
          reach: {
            left: cells[0] as number,
            right: cells[1] as number,
            up: cells[2] as number,
          },
        }
      : {}),
  };
}

/**
 * Illustrator's ready grids on a canvas `size` big: the horizon a little
 * above the middle, the vanishing points near the sides (two-point), in
 * the middle (one-point), far above (three-point, looking up), the near
 * corner low, a cell a 20th of the shorter side.
 */
export function perspectivePreset(
  points: 1 | 2 | 3,
  size: Size,
): PerspectiveGrid {
  const { width: w, height: h } = size;
  const horizon = h * 0.45;
  const cell = Math.min(w, h) / 20;
  if (points === 1) {
    return {
      points,
      left: { x: w * 0.5, y: horizon },
      origin: { x: w * 0.25, y: h * 0.85 },
      cell,
    };
  }
  return {
    points,
    left: { x: w * 0.05, y: horizon },
    right: { x: w * 0.95, y: horizon },
    ...(points === 3 ? { vertical: { x: w * 0.5, y: -h * 1.5 } } : {}),
    origin: { x: w * 0.5, y: h * 0.85 },
    cell,
  };
}

/** An axis as a camera sees it: the column of its unit step. */
function axisColumn(
  vanish: PerspectivePoint | null,
  direction: [number, number],
  origin: PerspectivePoint,
  cell: number,
): H3 | null {
  if (!vanish) return [direction[0] * cell, direction[1] * cell, 0];
  const length = Math.hypot(vanish.x - origin.x, vanish.y - origin.y);
  // A vanishing point on the origin draws nothing going away.
  if (length < 1e-9) return null;
  const s = cell / length;
  return [vanish.x * s, vanish.y * s, s];
}

/** The three axes (the ground's two, then up) as columns, and the origin. */
function axes(grid: PerspectiveGrid): { columns: H3[]; origin: H3 } | null {
  const { origin, cell } = grid;
  const up = axisColumn(grid.vertical ?? null, [0, -1], origin, cell);
  const ground =
    grid.points === 1
      ? [
          axisColumn(null, [1, 0], origin, cell),
          axisColumn(grid.left, [0, 0], origin, cell),
        ]
      : [
          axisColumn(grid.right ?? null, [1, 0], origin, cell),
          axisColumn(grid.left, [0, 0], origin, cell),
        ];
  const [x, y] = ground;
  if (!x || !y || !up) return null;
  return { columns: [x, y, up], origin: [origin.x, origin.y, 1] };
}

/**
 * Which axes span a plane, across and up, and which one it moves along:
 * two-point walls go to their vanishing points; one-point's left plane
 * faces the viewer and its right one goes to the vanishing point.
 */
function planeAxes(points: 1 | 2 | 3, plane: PerspectivePlane) {
  if (plane === 'floor') return { across: 0, up: 1, along: 2 };
  if (points === 1) {
    return plane === 'left'
      ? { across: 0, up: 2, along: 1 }
      : { across: 1, up: 2, along: 0 };
  }
  return plane === 'left'
    ? { across: 1, up: 2, along: 0 }
    : { across: 0, up: 2, along: 1 };
}

/** How a column moves a point at the origin on the canvas: its first step's direction. */
function stepAt(column: H3, origin: H3): [number, number] {
  return [column[0] - column[2] * origin[0], column[1] - column[2] * origin[1]];
}

/**
 * The projective map of a plane, from its cells (x across, rightward on
 * the canvas at the origin; y up, or away on the floor) to canvas pixels,
 * the plane moved `depth` cells along the axis it doesn't hold (a wall
 * slid back, the floor raised). Null when the grid is flat.
 */
export function planeMap(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
  depth = 0,
): Homography | null {
  const made = axes(grid);
  if (!made) return null;
  const { columns, origin } = made;
  const { across, up, along } = planeAxes(grid.points, plane);
  const corner: H3 = [
    origin[0] + depth * columns[along][0],
    origin[1] + depth * columns[along][1],
    origin[2] + depth * columns[along][2],
  ];
  if (corner[2] <= 1e-9) return null;
  const a = columns[across];
  const b = columns[up];
  // Across runs rightward on the canvas; up runs up, or away on the floor.
  const sa = stepAt(a, origin)[0] < -1e-9 ? -1 : 1;
  const sb = plane !== 'floor' && stepAt(b, origin)[1] > 1e-9 ? -1 : 1;
  return [
    sa * a[0],
    sb * b[0],
    corner[0],
    sa * a[1],
    sb * b[1],
    corner[1],
    sa * a[2],
    sb * b[2],
    corner[2],
  ];
}

/** Whether a point of a plane is in front of the viewer, not behind. */
const inFront = (m: Homography, x: number, y: number) =>
  m[6] * x + m[7] * y + m[8] > 1e-6;

/**
 * A box on a plane as four canvas points (top left, top right, bottom
 * right, bottom left: its top is up the wall, or away on the floor), as
 * flat x, y pairs in pixels. Null when part of it is behind the viewer.
 */
export function planeQuad(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
  rect: PlaneRect,
  depth = 0,
): number[] | null {
  const m = planeMap(grid, plane, depth);
  if (!m) return null;
  const { x, y, width, height } = rect;
  const corners: [number, number][] = [
    [x, y + height],
    [x + width, y + height],
    [x + width, y],
    [x, y],
  ];
  if (!corners.every(([u, v]) => inFront(m, u, v))) return null;
  return corners.flatMap(([u, v]) => applyHomography(m, u, v));
}

/** Where a canvas point lies on a plane, in its cells; null when off it (past the horizon). */
export function planePoint(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
  point: PerspectivePoint,
  depth = 0,
): PerspectivePoint | null {
  const m = planeMap(grid, plane, depth);
  const inverse = m ? invertHomography(m) : null;
  if (!m || !inverse) return null;
  const [x, y] = applyHomography(inverse, point.x, point.y);
  return inFront(m, x, y) ? { x, y } : null;
}

/** How far a grid's walls are shown, said or not. */
export function reachOf(grid: PerspectiveGrid): PerspectiveReach {
  const n = grid.extent ?? PERSPECTIVE_EXTENT;
  return grid.reach ?? { left: n, right: n, up: n };
}

/** Toward the vanishing point: the side where the map's weight grows. */
const toward = (weight: number) => (weight < -1e-12 ? -1 : 1);

/** Where a plane ends, in its cells from the origin: across, and up (or away on the floor). */
function planeEnds(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
  m: Homography,
): [number, number] {
  const { left, right, up } = reachOf(grid);
  if (plane !== 'floor') {
    return [toward(m[6]) * (plane === 'left' ? left : right), up];
  }
  // The floor lies between the two walls.
  const [across, away] = grid.points === 1 ? [left, right] : [right, left];
  return [toward(m[6]) * across, toward(m[7]) * away];
}

/** The part of a plane that is shown, as four canvas points; null when flat. */
export function planeFace(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
): number[] | null {
  const m = planeMap(grid, plane);
  if (!m) return null;
  const [x, y] = planeEnds(grid, plane, m);
  return planeQuad(grid, plane, {
    x: Math.min(0, x),
    y: Math.min(0, y),
    width: Math.abs(x),
    height: Math.abs(y),
  });
}

/** No plane is drawn in more lines than this each way: then every few cells. */
const MOST_LINES = 40;

/** The cells a line is drawn at from 0 to `end`, and its end. */
function linesTo(end: number): number[] {
  const count = Math.abs(end);
  const every = Math.max(1, Math.ceil(count / MOST_LINES));
  const at: number[] = [];
  for (let n = 0; n < count - 1e-6; n += every) at.push(n * Math.sign(end));
  return [...at, end];
}

/**
 * A plane's grid lines in canvas pixels, a cell apart, out to where it is
 * shown: what a screen draws. Each line is x1, y1, x2, y2.
 */
export function planeLines(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
): number[][] {
  const m = planeMap(grid, plane);
  if (!m) return [];
  const [x, y] = planeEnds(grid, plane, m);
  const lines: number[][] = [];
  const line = (u0: number, v0: number, u1: number, v1: number) => {
    if (!inFront(m, u0, v0) || !inFront(m, u1, v1)) return;
    lines.push([...applyHomography(m, u0, v0), ...applyHomography(m, u1, v1)]);
  };
  for (const u of linesTo(x)) line(u, 0, u, y);
  for (const v of linesTo(y)) line(0, v, x, v);
  return lines;
}

/**
 * The box a quad of the canvas (top left, top right, bottom right, bottom
 * left, in pixels) is on a plane, in its cells; null when it is none there:
 * not drawn in that plane's perspective.
 */
export function rectOnPlane(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
  quad: readonly number[],
): PlaneRect | null {
  const at = [0, 1, 2, 3].map((i) =>
    planePoint(grid, plane, { x: quad[i * 2], y: quad[i * 2 + 1] }),
  );
  if (!at.every((p) => p !== null)) return null;
  const [tl, tr, br, bl] = at as PerspectivePoint[];
  const width = br.x - bl.x;
  const height = tl.y - bl.y;
  if (!(width > 0 && height > 0)) return null;
  const near = Math.max(width, height) * 0.01;
  const same = (a: number, b: number) => Math.abs(a - b) <= near;
  return same(tl.x, bl.x) &&
    same(tr.x, br.x) &&
    same(tl.y, tr.y) &&
    same(bl.y, br.y)
    ? { x: bl.x, y: bl.y, width, height }
    : null;
}

/* Fitted to a photo by the corners of its walls */

/**
 * The corners of the walls as shown: where they meet on the ground and at
 * the top, and the far end of each at its foot and its top. Of a one-point
 * grid the left wall faces the viewer, and the right one goes away.
 */
export const WALL_CORNERS = [
  'foot',
  'top',
  'leftFoot',
  'leftTop',
  'rightFoot',
  'rightTop',
] as const;
export type WallCorner = (typeof WALL_CORNERS)[number];
export type WallCorners = Record<WallCorner, PerspectivePoint>;

export function wallCorners(grid: PerspectiveGrid): WallCorners | null {
  const left = planeMap(grid, 'left');
  const right = planeMap(grid, 'right');
  if (!left || !right) return null;
  const [l, up] = planeEnds(grid, 'left', left);
  const [r] = planeEnds(grid, 'right', right);
  const at = (m: Homography, u: number, v: number) => {
    const [x, y] = applyHomography(m, u, v);
    return { x, y };
  };
  if (![inFront(left, l, up), inFront(right, r, up)].every(Boolean)) {
    return null;
  }
  return {
    foot: at(left, 0, 0),
    top: at(left, 0, up),
    leftFoot: at(left, l, 0),
    leftTop: at(left, l, up),
    rightFoot: at(right, r, 0),
    rightTop: at(right, r, up),
  };
}

/** Lines that hardly meet, meet this many times as far off as they are long. */
const FAR = 1e4;

/**
 * Where the lines from `a` through `b` and from `c` through `d` meet, going
 * that way; null when they part instead. Side by side they meet very far off.
 */
function meet(
  a: PerspectivePoint,
  b: PerspectivePoint,
  c: PerspectivePoint,
  d: PerspectivePoint,
): PerspectivePoint | null {
  const [ux, uy] = [b.x - a.x, b.y - a.y];
  const [vx, vy] = [d.x - c.x, d.y - c.y];
  const cross = ux * vy - uy * vx;
  const long = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (long < 1e-6) return null;
  const t =
    Math.abs(cross) < long / FAR
      ? FAR
      : ((c.x - a.x) * vy - (c.y - a.y) * vx) / cross;
  // Past the wall's far end, or the wall would close before it.
  return t > 1.001 ? { x: a.x + ux * t, y: a.y + uy * t } : null;
}

/**
 * A grid with one of its walls' corners put elsewhere (canvas pixels), the
 * others staying where they are: the vanishing points follow from where the
 * walls' edges meet, so none has to be found off the canvas. Uprights stay
 * upright but in a three-point grid. Null when no walls look like that.
 */
export function gridByCorner(
  grid: PerspectiveGrid,
  corner: WallCorner,
  to: PerspectivePoint,
): PerspectiveGrid | null {
  const was = wallCorners(grid);
  if (!was) return null;
  const now = { ...was, [corner]: to };
  const onLine = (a: PerspectivePoint, b: PerspectivePoint, x: number) => ({
    x,
    y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x || 1e-9),
  });
  if (grid.points < 3) {
    // Its upright goes along, on the edges it ends.
    const { x } = to;
    if (corner === 'foot') now.top = { x, y: was.top.y };
    if (corner === 'top') now.top = { x: was.foot.x, y: to.y };
    if (corner === 'leftFoot') now.leftTop = onLine(was.top, was.leftTop, x);
    if (corner === 'leftTop') now.leftFoot = onLine(was.foot, was.leftFoot, x);
    if (corner === 'rightFoot') now.rightTop = onLine(was.top, was.rightTop, x);
    if (corner === 'rightTop')
      now.rightFoot = onLine(was.foot, was.rightFoot, x);
  }
  const { foot, top } = now;
  const side = meet(foot, now.rightFoot, top, now.rightTop);
  const other = meet(foot, now.leftFoot, top, now.leftTop);
  if (!side || (grid.points > 1 && !other)) return null;
  const uprights =
    grid.points === 3 && corner !== 'rightFoot' && corner !== 'rightTop'
      ? meet(foot, top, now.leftFoot, now.leftTop)
      : (grid.vertical ?? null);
  if (grid.points === 3 && !uprights) return null;
  const next: PerspectiveGrid = {
    points: grid.points,
    ...(grid.points === 1
      ? { left: side }
      : { left: other as PerspectivePoint, right: side }),
    ...(grid.points === 3 && uprights ? { vertical: uprights } : {}),
    origin: foot,
    cell: grid.cell,
  };
  const cellsTo = (plane: PerspectivePlane, point: PerspectivePoint) =>
    planePoint(next, plane, point);
  const left = cellsTo('left', now.leftFoot);
  // Of the far right upright, the end that is held: the other follows it.
  const right = cellsTo(
    'right',
    corner === 'rightTop' ? now.rightTop : now.rightFoot,
  );
  const up = cellsTo('left', top);
  if (!left || !right || !up) return null;
  const reach = {
    left: Math.abs(left.x),
    right: Math.abs(right.x),
    up: up.y,
  };
  if (!Object.values(reach).every((n) => n > 0.2 && n < 1e5)) return null;
  return { ...next, reach };
}

/** A grid with cells of another size, its walls as large as they are. */
export function gridWithCell(
  grid: PerspectiveGrid,
  cell: number,
): PerspectiveGrid {
  const by = grid.cell / cell;
  const { left, right, up } = reachOf(grid);
  return {
    ...grid,
    cell,
    reach: { left: left * by, right: right * by, up: up * by },
  };
}
