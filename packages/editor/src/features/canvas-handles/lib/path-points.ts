import type { PathData, PathPoint, PathXY } from '@photo/engine';

/** A point of a path: which line, and which of its points. */
export type PathPlace = { subpath: number; point: number };

export const pointAt = (
  path: PathData,
  { subpath, point }: PathPlace,
): PathPoint | undefined => path[subpath]?.points[point];

/** The path with one point replaced. */
export const withPoint = (
  path: PathData,
  place: PathPlace,
  change: (point: PathPoint) => PathPoint,
): PathData =>
  path.map((subpath, s) =>
    s !== place.subpath
      ? subpath
      : {
          ...subpath,
          points: subpath.points.map((point, p) =>
            p === place.point ? change(point) : point,
          ),
        },
  );

/** A point moved with its handles. */
export function shifted(point: PathPoint, dx: number, dy: number): PathPoint {
  const shift = (handle: PathXY | null | undefined) =>
    handle ? { x: handle.x + dx, y: handle.y + dy } : handle;
  return {
    ...point,
    x: point.x + dx,
    y: point.y + dy,
    in: shift(point.in),
    out: shift(point.out),
  };
}

export const isRound = (point: PathPoint | undefined) =>
  !!(point?.in || point?.out);

/** A corner made round, or a round point a corner (⌥-click). */
export const turnPoint = (path: PathData, place: PathPlace): PathData =>
  withPoint(path, place, (point) => {
    if (isRound(point)) return { x: point.x, y: point.y };
    const { points } = path[place.subpath];
    const before = points[place.point - 1] ?? points.at(-1) ?? point;
    const after = points[place.point + 1] ?? points[0] ?? point;
    const dx = (after.x - before.x) / 4;
    const dy = (after.y - before.y) / 4;
    return {
      ...point,
      in: { x: point.x - dx, y: point.y - dy },
      out: { x: point.x + dx, y: point.y + dy },
    };
  });
