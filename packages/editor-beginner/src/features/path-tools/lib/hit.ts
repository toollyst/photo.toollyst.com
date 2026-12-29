import {
  nearestOnPath,
  openEnds,
  type PathData,
  type PathEnd,
  type PathPlaceAt,
  type PathPoint,
  type PathXY,
} from '@photo/engine';

/** A curve handle that shows. */
export type Handle = { place: PathPlaceAt; part: 'in' | 'out' };

export type Hit =
  | ({ kind: 'handle' } & Handle)
  | { kind: 'point'; place: PathPlaceAt }
  | { kind: 'line'; subpath: number; segment: number; t: number };

export const placeKey = ({ subpath, point }: PathPlaceAt) =>
  `${subpath}-${point}`;

export const samePlace = (a: PathPlaceAt, b: PathPlaceAt) =>
  a.subpath === b.subpath && a.point === b.point;

export const isAmong = (all: readonly PathPlaceAt[], place: PathPlaceAt) =>
  all.some((each) => samePlace(each, place));

const away = (a: PathXY, b: PathXY) => Math.hypot(a.x - b.x, a.y - b.y);

export const pointIn = (
  path: PathData,
  { subpath, point }: PathPlaceAt,
): PathPoint | undefined => path[subpath]?.points[point];

/** Every place of a path that is still there. */
export const placesIn = (path: PathData): PathPlaceAt[] =>
  path.flatMap(({ points }, subpath) =>
    points.map((_, point) => ({ subpath, point })),
  );

/**
 * The handles that show: those of the points picked, and those of their
 * neighbours that shape a line which ends at one.
 */
export function shownHandles(
  path: PathData,
  picked: readonly PathPlaceAt[],
): Handle[] {
  const shown = new Map<string, Handle>();
  const add = (place: PathPlaceAt, part: Handle['part']) => {
    if (!pointIn(path, place)?.[part]) return;
    shown.set(`${placeKey(place)}-${part}`, { place, part });
  };
  for (const place of picked) {
    const { subpath, point } = place;
    const own = path[subpath];
    if (!own) continue;
    add(place, 'in');
    add(place, 'out');
    const count = own.points.length;
    const beside = (at: number) => (own.closed ? (at + count) % count : at);
    add({ subpath, point: beside(point - 1) }, 'out');
    add({ subpath, point: beside(point + 1) }, 'in');
  }
  return [...shown.values()];
}

/**
 * What of a path is under a press at `at`, within `reach`, all in pixels of
 * the picture: a point or a handle that shows, whichever is nearer (a point
 * its handle lies on is the point), else the line.
 */
export function hitOn(
  path: PathData,
  at: PathXY,
  reach: number,
  handles: readonly Handle[],
): Hit | null {
  let best: { hit: Hit; far: number } | null = null;
  path.forEach(({ points }, subpath) => {
    points.forEach((each, point) => {
      const far = away(each, at);
      if (far <= reach && (!best || far < best.far)) {
        best = { hit: { kind: 'point', place: { subpath, point } }, far };
      }
    });
  });
  for (const { place, part } of handles) {
    const to = pointIn(path, place)?.[part];
    const far = to ? away(to, at) : Number.POSITIVE_INFINITY;
    if (far <= reach && (!best || far < best.far)) {
      best = { hit: { kind: 'handle', place, part }, far };
    }
  }
  const found = best as { hit: Hit; far: number } | null;
  if (found) return found.hit;
  const line = nearestOnPath(path, at);
  return line && line.distance <= reach
    ? {
        kind: 'line',
        subpath: line.subpath,
        segment: line.segment,
        t: line.t,
      }
    : null;
}

/** The open end of a path under a press. */
export function endUnder(
  path: PathData,
  at: PathXY,
  reach: number,
): { subpath: number; end: PathEnd; point: PathPoint } | null {
  const near = openEnds(path)
    .map((each) => ({ ...each, far: away(each.point, at) }))
    .filter(({ far }) => far <= reach)
    .sort((a, b) => a.far - b.far)[0];
  return near
    ? { subpath: near.subpath, end: near.end, point: near.point }
    : null;
}
