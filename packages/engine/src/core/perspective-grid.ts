import {
  applyHomography,
  type Homography,
  invertHomography,
} from './placement';
import type { Size } from './types';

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
};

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
  return {
    points,
    left,
    ...(points >= 2 && right ? { right } : {}),
    ...(points === 3 && vertical ? { vertical } : {}),
    origin,
    cell,
    ...(finite(extent) && extent > 0 ? { extent } : {}),
  };
}

/**
 * Illustrator's ready grids on a canvas `size` big: the horizon a little
 * above the middle, the vanishing points near the sides (two-point), in
 * the middle (one-point), far above (three-point, looking up), the near
 * corner low, a cell a 20th of the shorter side.
 */
export function perspectivePreset(points: 1 | 2 | 3, size: Size) {
  const { width: w, height: h } = size;
  const horizon = h * 0.45;
  const cell = Math.min(w, h) / 20;
  if (points === 1) {
    return {
      points,
      left: { x: w * 0.5, y: horizon },
      origin: { x: w * 0.25, y: h * 0.85 },
      cell,
    } satisfies PerspectiveGrid;
  }
  return {
    points,
    left: { x: w * 0.05, y: horizon },
    right: { x: w * 0.95, y: horizon },
    ...(points === 3 ? { vertical: { x: w * 0.5, y: -h * 1.5 } } : {}),
    origin: { x: w * 0.5, y: h * 0.85 },
    cell,
  } satisfies PerspectiveGrid;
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

/**
 * A plane's grid lines in canvas pixels, a cell apart, out to its extent
 * from the origin: what a screen draws. Each line is x1, y1, x2, y2.
 */
export function planeLines(
  grid: PerspectiveGrid,
  plane: PerspectivePlane,
): number[][] {
  const m = planeMap(grid, plane);
  if (!m) return [];
  const n = grid.extent ?? PERSPECTIVE_EXTENT;
  // Toward the vanishing point: the side where the map's weight grows.
  const toward = (weight: number): [number, number] =>
    weight < -1e-12 ? [-n, 0] : [0, n];
  const xs = toward(m[6]);
  const ys = plane === 'floor' ? toward(m[7]) : [0, n];
  const lines: number[][] = [];
  const line = (u0: number, v0: number, u1: number, v1: number) => {
    if (!inFront(m, u0, v0) || !inFront(m, u1, v1)) return;
    lines.push([...applyHomography(m, u0, v0), ...applyHomography(m, u1, v1)]);
  };
  for (let u = xs[0]; u <= xs[1]; u++) line(u, ys[0], u, ys[1]);
  for (let v = ys[0]; v <= ys[1]; v++) line(xs[0], v, xs[1], v);
  return lines;
}
