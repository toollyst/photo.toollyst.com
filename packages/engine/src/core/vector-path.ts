import { applyAffine, invertAffine, placementAffine } from './placement';
import type { Placement, Rect, Size } from './types';

/*
 * Vector paths, as a pen tool draws them: anchor points with optional
 * curve handles, in subpaths that are open or closed. Coordinates are in
 * 0–1 units of the box the path sits in (its layer's placement), so moving,
 * resizing and turning the box moves the path with it. A point's handles
 * are absolute positions in the same units, not offsets.
 */

export type PathXY = { x: number; y: number };

export type PathPoint = PathXY & {
  /** The handle on the side the curve comes in from; none for a corner. */
  in?: PathXY | null;
  /** The handle on the side the curve goes out to. */
  out?: PathXY | null;
};

export type Subpath = { closed: boolean; points: PathPoint[] };

export type PathData = Subpath[];

/** Enough for real artwork (an imported logo, a heading as letters), bounded for storage. */
export const MAX_SUBPATHS = 1000;
export const MAX_POINTS = 16000;

const round5 = (n: number) => Math.round(n * 100000) / 100000;
const finite = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n);

function xy(value: unknown): PathXY | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as Record<string, unknown>;
  if (!finite(x) || !finite(y)) return null;
  // A little room past the box: curve handles often reach outside it.
  const keep = (n: number) => round5(Math.min(4, Math.max(-3, n)));
  return { x: keep(x), y: keep(y) };
}

/** A stored or given path, made valid: null when nothing in it is. */
export function normalizePath(value: unknown): PathData | null {
  if (!Array.isArray(value)) return null;
  let budget = MAX_POINTS;
  const subpaths: PathData = [];
  for (const raw of value.slice(0, MAX_SUBPATHS)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const { closed, points } = raw as Record<string, unknown>;
    if (!Array.isArray(points)) continue;
    const kept: PathPoint[] = [];
    for (const point of points.slice(0, budget)) {
      const at = xy(point);
      if (!at) continue;
      const { in: handleIn, out: handleOut } = point as Record<string, unknown>;
      const inXY = xy(handleIn);
      const outXY = xy(handleOut);
      kept.push({
        ...at,
        ...(inXY ? { in: inXY } : {}),
        ...(outXY ? { out: outXY } : {}),
      });
    }
    budget -= kept.length;
    if (kept.length) subpaths.push({ closed: closed === true, points: kept });
  }
  return subpaths.length ? subpaths : null;
}

/** What a canvas context and Path2D both have. */
type Tracer = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(
    cx1: number,
    cy1: number,
    cx2: number,
    cy2: number,
    x: number,
    y: number,
  ): void;
  closePath(): void;
};

/** Traces a path, each point placed by `map` (box units to drawing units). */
export function tracePath(
  target: Tracer,
  path: PathData,
  map: (point: PathXY) => PathXY,
) {
  for (const { closed, points } of path) {
    if (!points.length) continue;
    const first = map(points[0]);
    target.moveTo(first.x, first.y);
    const segments = closed ? points.length : points.length - 1;
    for (let index = 0; index < segments; index++) {
      const from = points[index];
      const to = points[(index + 1) % points.length];
      const end = map(to);
      if (from.out || to.in) {
        const c1 = map(from.out ?? from);
        const c2 = map(to.in ?? to);
        target.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
      } else {
        target.lineTo(end.x, end.y);
      }
    }
    if (closed) target.closePath();
  }
}

/** Every point and handle of a path, for its extent. */
const everyPoint = (path: PathData) =>
  path.flatMap(({ points }) =>
    points.flatMap((point) => [
      point,
      ...(point.in ? [point.in] : []),
      ...(point.out ? [point.out] : []),
    ]),
  );

/** The box around a path's points and handles (a curve stays inside it). */
export function pathExtent(path: PathData): Rect {
  const all = everyPoint(path);
  const xs = all.map((point) => point.x);
  const ys = all.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
  };
}

/** A point moved by `map`, its curve handles with it. */
export const mapPoint = (
  point: PathPoint,
  map: (point: PathXY) => PathXY,
): PathPoint => ({
  ...map(point),
  ...(point.in ? { in: map(point.in) } : {}),
  ...(point.out ? { out: map(point.out) } : {}),
});

/** Every point of a path moved by `map` (into other units, another box), handles and all. */
export const mapPath = (
  path: PathData,
  map: (point: PathXY) => PathXY,
): PathData =>
  path.map(({ closed, points }) => ({
    closed,
    points: points.map((point) => mapPoint(point, map)),
  }));

/** A path given in some units, put in 0–1 units of `rect` (in those units). */
export function pathInto(path: PathData, rect: Rect): PathData {
  const w = rect.width || 1;
  const h = rect.height || 1;
  return mapPath(path, (point) => ({
    x: round5((point.x - rect.x) / w),
    y: round5((point.y - rect.y) / h),
  }));
}

/**
 * A point in a layer's box (0–1, turned, slanted and mirrored with the box)
 * in 0–1 units of the image.
 */
export function boxToImage(point: PathXY, box: Placement, image: Size): PathXY {
  const [x, y] = applyAffine(placementAffine(box, image), point.x, point.y);
  return { x: x / image.width, y: y / image.height };
}

/** A point in 0–1 units of the image in a layer's box (0–1, as `boxToImage` takes it). */
export function imageToBox(point: PathXY, box: Placement, image: Size): PathXY {
  const inverse = invertAffine(placementAffine(box, image));
  if (!inverse) return { x: 0.5, y: 0.5 };
  const [x, y] = applyAffine(
    inverse,
    point.x * image.width,
    point.y * image.height,
  );
  return { x: round5(x), y: round5(y) };
}
