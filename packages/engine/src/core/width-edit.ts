import { type Polyline, polylineOf, walkLine } from './path-walk';
import {
  isLeaning,
  leaning,
  MAX_WIDTH_SHARE,
  sidesOf,
  type WidthPoint,
  type WidthProfile,
  widthShare,
} from './variable-stroke';
import type { PathData, PathXY } from './vector-path';

/*
 * Changing a line's width by hand: where along it a hand is, how wide it is
 * there, and its width points put in, moved and taken out. A place put in
 * comes with one on either side of it, as far off as the hand says
 * (`reach`), which hold the line as it was: what is changed there fades out
 * by then. Where the line turns corners or ends is never asked (what a live
 * patent does: docs/build/05-release.md, R-14): near an end the change goes
 * on over it. Plain math, in pixels.
 */

/** Place and width are kept to a hundredth of a percent. */
const fine = (value: number) => Math.round(value * 100) / 100;
const within = (value: number, most: number) =>
  fine(Math.min(most, Math.max(0, value)));

/** A profile as width points to go on from by hand; the line keeps about the shape it had. */
export function pointsOfProfile(
  profile: WidthProfile,
  points: readonly WidthPoint[],
): WidthPoint[] {
  const of = (...pairs: [number, number][]) =>
    pairs.map(([at, width]) => ({ at, width }));
  switch (profile) {
    case 'lens':
      return of([0, 0], [50, 100], [100, 0]);
    case 'taper-start':
      return of([0, 0], [100, 100]);
    case 'taper-end':
      return of([0, 100], [100, 0]);
    case 'pinch':
      return of([0, 100], [50, 20], [100, 100]);
    case 'custom':
      return points.map((point) => ({ ...point }));
    default:
      return [];
  }
}

/** A path's parts, ready to be asked where along them a place is; those of no length are null. */
export const linesOf = (path: PathData): (Polyline | null)[] =>
  path.map((subpath) => polylineOf(subpath));

/** Whether every part goes round: the width does too, with no end to it. */
export const goesRound = (lines: readonly (Polyline | null)[]): boolean =>
  lines.length > 0 && lines.every((line) => !line || line.closed);

/** A place on a line: on which part, how far along (0–100), the point there, and across the line (radians). */
export type OnLine = {
  part: number;
  at: number;
  point: PathXY;
  across: number;
  /** How far the place asked about is from it. */
  away: number;
};

/** The place on the lines nearest `to`; null when there is none. `part`: on that part alone. */
export function nearestOnLines(
  lines: readonly (Polyline | null)[],
  to: PathXY,
  part?: number,
): OnLine | null {
  let best: OnLine | null = null;
  lines.forEach((line, index) => {
    if (!line || (part !== undefined && index !== part)) return;
    const { xs, ys, sums } = line;
    const length = sums[sums.length - 1];
    for (let i = 1; i < xs.length; i++) {
      const dx = xs[i] - xs[i - 1];
      const dy = ys[i] - ys[i - 1];
      const size = dx * dx + dy * dy;
      const t = Math.min(
        1,
        Math.max(0, ((to.x - xs[i - 1]) * dx + (to.y - ys[i - 1]) * dy) / size),
      );
      const point = { x: xs[i - 1] + dx * t, y: ys[i - 1] + dy * t };
      const away = Math.hypot(to.x - point.x, to.y - point.y);
      if (best && away >= best.away) continue;
      const along = sums[i - 1] + (sums[i] - sums[i - 1]) * t;
      best = {
        part: index,
        at: (100 * along) / length,
        point,
        across: Math.atan2(dy, dx) + Math.PI / 2,
        away,
      };
    }
  });
  return best;
}

/** The place `at` (0–100) along a part. */
export function placeOnLine(
  line: Polyline,
  part: number,
  at: number,
): Omit<OnLine, 'away'> {
  const { sums } = line;
  // Its very end is its last step's, not past it.
  const along = (Math.min(100, Math.max(0, at)) / 100) * sums[sums.length - 1];
  const { x, y, angle } = walkLine({ ...line, closed: false }).at(along);
  return { part, at, point: { x, y }, across: angle + Math.PI / 2 };
}

/**
 * Width points with one more at `at`, as wide as the line is there, and
 * which it is; one that `near` already is it. Where no other is within
 * `reach` on a side, one is put that far off too, and the line keeps its
 * width from there on; past the end of a line there is none to put.
 */
export function withWidthPoint(
  points: readonly WidthPoint[],
  at: number,
  {
    near = 0,
    reach = 0,
    closed = false,
  }: { near?: number; reach?: number; closed?: boolean } = {},
): { points: WidthPoint[]; index: number } {
  const there = points.findIndex((point) => Math.abs(point.at - at) <= near);
  if (there >= 0) return { points: [...points], index: there };
  const share = widthShare('custom', points, closed);
  const put = (place: number): WidthPoint => {
    const [one, other] = sidesOf(share(place / 100));
    return leaning(
      within(place, 100),
      within(100 * (one + other), MAX_WIDTH_SHARE),
      isLeaning(points) ? 100 * one : null,
    );
  };
  const held = [...points];
  for (const way of reach > 0 ? [-1, 1] : []) {
    const near = held.some((point) => {
      const off = (point.at - at) * way;
      return closed ? (off + 100) % 100 <= reach : off > 0 && off <= reach;
    });
    const place = closed ? (at + way * reach + 100) % 100 : at + way * reach;
    if (!near && (closed || (place > 0 && place < 100))) held.push(put(place));
  }
  const added = put(at);
  const all = [...held, added].sort((a, b) => a.at - b.at);
  return { points: all, index: all.indexOf(added) };
}

/**
 * Width points with one of them elsewhere or as wide as said; it stays
 * between those beside it, so none is lost. With `width` alone each side
 * keeps its share of it; with `one` or `other`, that side alone is as wide
 * as said, and the other's edge stays.
 */
export function withWidthAt(
  points: readonly WidthPoint[],
  index: number,
  change: { at?: number; width?: number; one?: number; other?: number },
): WidthPoint[] {
  const least = points[index - 1]?.at ?? 0;
  const most = points[index + 1]?.at ?? 100;
  return points.map((point, i) => {
    if (i !== index) return point;
    const at = fine(Math.min(most, Math.max(least, change.at ?? point.at)));
    const { width } = point;
    const one = point.one ?? width / 2;
    if (change.one !== undefined) {
      const other = width - one;
      const now = within(change.one, MAX_WIDTH_SHARE - other);
      return leaning(at, fine(now + other), now);
    }
    if (change.other !== undefined) {
      const now = within(change.other, MAX_WIDTH_SHARE - one);
      return leaning(at, fine(one + now), one);
    }
    const next = within(change.width ?? width, MAX_WIDTH_SHARE);
    return leaning(
      at,
      next,
      point.one === undefined || !width ? null : (one * next) / width,
    );
  });
}

/** Places about `step` apart along each part, for `widthEdges`: the same however wide it is there. */
export type EdgePlaces = {
  closed: boolean;
  parts: { t: number; point: PathXY; x: number; y: number }[][];
};

export function edgePlaces(
  lines: readonly (Polyline | null)[],
  step: number,
): EdgePlaces {
  const parts = lines.flatMap((line, part) => {
    if (!line) return [];
    const length = line.sums[line.sums.length - 1];
    const count = Math.max(2, Math.ceil(length / Math.max(0.5, step)));
    return [
      Array.from({ length: count + 1 }, (_, i) => {
        const { point, across } = placeOnLine(line, part, (100 * i) / count);
        return {
          t: i / count,
          point,
          x: Math.cos(across),
          y: Math.sin(across),
        };
      }),
    ];
  });
  return { closed: goesRound(lines), parts };
}

/** Both edges of a line whose width changes, `width` wide at 100 %, through its places: what a hand sees of it as it changes. */
export const widthEdges = (
  { closed, parts }: EdgePlaces,
  width: number,
  points: readonly WidthPoint[],
): PathXY[][] => {
  const share = widthShare('custom', points, closed);
  return parts.flatMap((places) => {
    const sides = places.map(({ t }) => sidesOf(share(t)));
    return ([0, 1] as const).map((side) =>
      places.map(({ point, x, y }, i) => {
        const off = width * sides[i][side] * (side ? -1 : 1);
        return { x: point.x + x * off, y: point.y + y * off };
      }),
    );
  });
};
