import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Editing a path's points, as Illustrator's pen and scissors do: add a point
 * on a segment (the curve keeps its shape), delete one (the curve around it
 * kept as close as one segment can), cut a path at a point, join two open
 * ends, reverse, close and open. Pure functions on path data: each returns
 * new data, or null when there is nothing to do.
 */

/** Which end of an open subpath. */
export type PathEnd = 'start' | 'end';

/** A segment as a cubic curve: from, its two controls, to. A line has its controls on its ends. */
export type Cubic = [PathXY, PathXY, PathXY, PathXY];

const EPSILON = 1e-6;

const lerp = (a: PathXY, b: PathXY, t: number): PathXY => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

const same = (a: PathXY, b: PathXY, tolerance = EPSILON) =>
  Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;

const xy = ({ x, y }: PathXY): PathXY => ({ x, y });

/** A point with its handles set; a handle on its anchor is no handle. */
function point(
  at: PathXY,
  handleIn?: PathXY | null,
  handleOut?: PathXY | null,
) {
  const made: PathPoint = xy(at);
  if (handleIn && !same(handleIn, at)) made.in = xy(handleIn);
  if (handleOut && !same(handleOut, at)) made.out = xy(handleOut);
  return made;
}

/** How many segments a subpath has: one fewer than its points when open. */
export const segmentCount = ({ closed, points }: Subpath) =>
  points.length < 2 ? 0 : closed ? points.length : points.length - 1;

/** Segment `index` of a subpath (from point `index` to the next) as a cubic. */
export function segmentOf(subpath: Subpath, index: number): Cubic | null {
  const { points } = subpath;
  if (index < 0 || index >= segmentCount(subpath)) return null;
  const from = points[index];
  const to = points[(index + 1) % points.length];
  return [from, from.out ?? from, to.in ?? to, to];
}

/** Whether a segment is straight: neither end has a handle on its side. */
export function isStraight(subpath: Subpath, index: number) {
  const { points } = subpath;
  const from = points[index];
  const to = points[(index + 1) % points.length];
  return !from?.out && !to?.in;
}

/** The point at `t` (0–1) along a cubic. */
export function cubicAt([p0, c1, c2, p3]: Cubic, t: number): PathXY {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  };
}

/** A cubic split at `t` (de Casteljau): the two halves draw the same curve. */
export function splitCubic(curve: Cubic, t: number): [Cubic, Cubic] {
  const [p0, c1, c2, p3] = curve;
  const a = lerp(p0, c1, t);
  const b = lerp(c1, c2, t);
  const c = lerp(c2, p3, t);
  const d = lerp(a, b, t);
  const e = lerp(b, c, t);
  const f = lerp(d, e, t);
  return [
    [p0, a, d, f],
    [f, e, c, p3],
  ];
}

const withSubpath = (
  path: PathData,
  index: number,
  replace: (subpath: Subpath) => Subpath[],
): PathData =>
  path.flatMap((each, i) => (i === index ? replace(each) : [each]));

/**
 * A point added on segment `segment` of subpath `subpath` at `t` (0–1). On a
 * curve its handles split the curve so it draws the same; on a straight
 * segment it is a corner. Null when there is no such segment.
 */
export function addPoint(
  path: PathData,
  subpath: number,
  segment: number,
  t: number,
): PathData | null {
  const target = path[subpath];
  const curve = target ? segmentOf(target, segment) : null;
  if (!target || !curve) return null;
  const at = Math.min(1 - 1e-4, Math.max(1e-4, t));
  const { points } = target;
  const fromIndex = segment;
  const toIndex = (segment + 1) % points.length;
  const from = points[fromIndex];
  const to = points[toIndex];
  if (isStraight(target, segment)) {
    const added = xy(lerp(from, to, at));
    const next = [...points];
    next.splice(segment + 1, 0, added);
    return withSubpath(path, subpath, () => [{ ...target, points: next }]);
  }
  const [first, second] = splitCubic(curve, at);
  const next = points.map((each, i) => {
    if (i === fromIndex) return point(each, each.in, first[1]);
    if (i === toIndex) return point(each, second[2], each.out);
    return each;
  });
  next.splice(segment + 1, 0, point(first[3], first[2], second[1]));
  return withSubpath(path, subpath, () => [{ ...target, points: next }]);
}

/**
 * Illustrator's Add Anchor Points: a point in the middle of every segment
 * of every subpath, the path drawing the same (a curve split in two).
 */
export function addMidpoints(path: PathData): PathData {
  let next = path;
  path.forEach((subpath, index) => {
    // From the last segment, so the ones before keep their places.
    for (let segment = segmentCount(subpath) - 1; segment >= 0; segment--) {
      next = addPoint(next, index, segment, 0.5) ?? next;
    }
  });
  return next;
}

/**
 * The points `at` (subpath, point) moved to `to`: across only (`x`), up
 * and down only (`y`), or both; their handles go with them. Illustrator's
 * Average puts them where they are on average.
 */
export function movePoints(
  path: PathData,
  at: readonly { subpath: number; point: number }[],
  to: { x?: number; y?: number },
): PathData {
  return path.map((subpath, s) => ({
    ...subpath,
    points: subpath.points.map((each, p) => {
      if (!at.some((one) => one.subpath === s && one.point === p)) return each;
      const dx = to.x === undefined ? 0 : to.x - each.x;
      const dy = to.y === undefined ? 0 : to.y - each.y;
      const by = (handle: PathXY) => ({ x: handle.x + dx, y: handle.y + dy });
      return {
        ...each,
        x: each.x + dx,
        y: each.y + dy,
        ...(each.in ? { in: by(each.in) } : {}),
        ...(each.out ? { out: by(each.out) } : {}),
      };
    }),
  }));
}

/** Where on a path a point is closest: its subpath, segment and `t`, and how far. */
export type PathHit = {
  subpath: number;
  segment: number;
  t: number;
  distance: number;
};

/**
 * The place on `path` closest to `target`, measured after `map` (e.g. box
 * units to pixels, so distances are even both ways). Null for an empty path.
 */
export function nearestOnPath(
  path: PathData,
  target: PathXY,
  map: (point: PathXY) => PathXY = (p) => p,
): PathHit | null {
  let best: PathHit | null = null;
  const at = map(target);
  const distanceTo = (curve: Cubic, t: number) => {
    const p = cubicAt(curve, t);
    return Math.hypot(p.x - at.x, p.y - at.y);
  };
  path.forEach((subpath, s) => {
    const count = segmentCount(subpath);
    for (let segment = 0; segment < count; segment++) {
      const raw = segmentOf(subpath, segment) as Cubic;
      // An affine map keeps a cubic a cubic: map its four points.
      const curve = raw.map(map) as Cubic;
      const SAMPLES = 24;
      let bestT = 0;
      let bestD = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= SAMPLES; i++) {
        const t = i / SAMPLES;
        const d = distanceTo(curve, t);
        if (d < bestD) {
          bestD = d;
          bestT = t;
        }
      }
      // Narrow down around the best sample.
      let step = 1 / SAMPLES;
      for (let round = 0; round < 12; round++) {
        step /= 2;
        for (const t of [bestT - step, bestT + step]) {
          if (t < 0 || t > 1) continue;
          const d = distanceTo(curve, t);
          if (d < bestD) {
            bestD = d;
            bestT = t;
          }
        }
      }
      if (!best || bestD < best.distance) {
        best = { subpath: s, segment, t: bestT, distance: bestD };
      }
    }
  });
  return best;
}

/** Samples of a cubic, with their place (0–1) by length along the samples. */
function samples(curves: Cubic[], count: number) {
  const points: PathXY[] = [];
  for (const curve of curves) {
    for (let i = points.length ? 1 : 0; i <= count; i++) {
      points.push(cubicAt(curve, i / count));
    }
  }
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(
      lengths[i - 1] +
        Math.hypot(
          points[i].x - points[i - 1].x,
          points[i].y - points[i - 1].y,
        ),
    );
  }
  const total = lengths.at(-1) || 1;
  return points.map((p, i) => ({ p, u: lengths[i] / total }));
}

const unit = (from: PathXY, to: PathXY): PathXY | null => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return length > EPSILON ? { x: dx / length, y: dy / length } : null;
};

/**
 * One cubic from `p0` to `p3` that follows `curves` (which run from p0 to
 * p3) as closely as it can, leaving each end in the direction it left
 * before (least squares on the handles' lengths, as Schneider's fit).
 */
function fitCubic(
  p0: PathXY,
  p3: PathXY,
  t1: PathXY,
  t2: PathXY,
  curves: Cubic[],
): Cubic {
  const data = samples(curves, 16);
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  for (const { p, u } of data) {
    const v = 1 - u;
    const b0 = v * v * v;
    const b1 = 3 * v * v * u;
    const b2 = 3 * v * u * u;
    const b3 = u * u * u;
    const a1 = { x: t1.x * b1, y: t1.y * b1 };
    const a2 = { x: t2.x * b2, y: t2.y * b2 };
    c00 += a1.x * a1.x + a1.y * a1.y;
    c01 += a1.x * a2.x + a1.y * a2.y;
    c11 += a2.x * a2.x + a2.y * a2.y;
    const rest = {
      x: p.x - (p0.x * (b0 + b1) + p3.x * (b2 + b3)),
      y: p.y - (p0.y * (b0 + b1) + p3.y * (b2 + b3)),
    };
    x0 += rest.x * a1.x + rest.y * a1.y;
    x1 += rest.x * a2.x + rest.y * a2.y;
  }
  const det = c00 * c11 - c01 * c01;
  const chord = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  let alpha1 = det ? (x0 * c11 - x1 * c01) / det : 0;
  let alpha2 = det ? (c00 * x1 - c01 * x0) / det : 0;
  // A fit that turns a handle back on itself is worse than a plain one.
  if (!(alpha1 > EPSILON) || !(alpha2 > EPSILON)) {
    alpha1 = chord / 3;
    alpha2 = chord / 3;
  }
  return [
    p0,
    { x: p0.x + t1.x * alpha1, y: p0.y + t1.y * alpha1 },
    { x: p3.x + t2.x * alpha2, y: p3.y + t2.y * alpha2 },
    p3,
  ];
}

/**
 * Point `index` of subpath `subpath` taken out. Between two curves the
 * segment that replaces them keeps the curve as close as one cubic can;
 * between straight segments it is straight. An open subpath's end just
 * goes. A subpath left with one point goes whole; null when the path would
 * have nothing left.
 */
export function deletePoint(
  path: PathData,
  subpath: number,
  index: number,
): PathData | null {
  const target = path[subpath];
  if (!target || index < 0 || index >= target.points.length) return null;
  const { points, closed } = target;
  const minimum = closed ? 3 : 2;
  if (points.length <= minimum) {
    const rest = path.filter((_, i) => i !== subpath);
    return rest.length ? rest : null;
  }
  if (!closed && (index === 0 || index === points.length - 1)) {
    const next = points.filter((_, i) => i !== index);
    // The new end has no curve on its outer side.
    const end = index === 0 ? 0 : next.length - 1;
    next[end] =
      index === 0
        ? point(next[end], null, next[end].out)
        : point(next[end], next[end].in, null);
    return withSubpath(path, subpath, () => [{ ...target, points: next }]);
  }
  const before = (index - 1 + points.length) % points.length;
  const after = (index + 1) % points.length;
  const prev = points[before];
  const gone = points[index];
  const next = points[after];
  const straight = !prev.out && !gone.in && !gone.out && !next.in;
  let prevOut: PathXY | null = null;
  let nextIn: PathXY | null = null;
  if (!straight) {
    const curves = [
      [prev, prev.out ?? prev, gone.in ?? gone, gone],
      [gone, gone.out ?? gone, next.in ?? next, next],
    ] as Cubic[];
    // Each end leaves the way it did: along its handle, else toward the point that goes.
    const t1 = unit(prev, prev.out ?? gone.in ?? gone) ??
      unit(prev, next) ?? {
        x: 1,
        y: 0,
      };
    const t2 = unit(next, next.in ?? gone.out ?? gone) ??
      unit(next, prev) ?? {
        x: -1,
        y: 0,
      };
    const fitted = fitCubic(xy(prev), xy(next), t1, t2, curves);
    prevOut = fitted[1];
    nextIn = fitted[2];
  }
  const kept = points.map((each, i) => {
    if (i === before) return point(each, each.in, prevOut);
    if (i === after) return point(each, nextIn, each.out);
    return each;
  });
  return withSubpath(path, subpath, () => [
    { ...target, points: kept.filter((_, i) => i !== index) },
  ]);
}

/**
 * A path cut at point `index` of subpath `subpath`, as the scissors do: a
 * closed subpath opens there (it starts and ends at that point), an open one
 * becomes two that meet there. Null at an open subpath's end, where there is
 * nothing to cut.
 */
export function cutPath(
  path: PathData,
  subpath: number,
  index: number,
): PathData | null {
  const target = path[subpath];
  if (!target || index < 0 || index >= target.points.length) return null;
  const { points, closed } = target;
  const at = points[index];
  const head = point(at, null, at.out);
  const tail = point(at, at.in, null);
  if (closed) {
    const around = [...points.slice(index + 1), ...points.slice(0, index)];
    return withSubpath(path, subpath, () => [
      { closed: false, points: [head, ...around, tail] },
    ]);
  }
  if (index === 0 || index === points.length - 1) return null;
  return withSubpath(path, subpath, () => [
    { closed: false, points: [...points.slice(0, index), tail] },
    { closed: false, points: [head, ...points.slice(index + 1)] },
  ]);
}

/** A subpath the other way round: its points reversed, each one's handles swapped. */
export function reverseSubpath({ closed, points }: Subpath): Subpath {
  const swapped = points.map((each) => point(each, each.out, each.in));
  // A closed one keeps where it starts.
  const reversed = closed
    ? [swapped[0], ...swapped.slice(1).reverse()]
    : swapped.reverse();
  return { closed, points: reversed };
}

/** The path, or one subpath of it, reversed. */
export function reversePath(path: PathData, subpath: number | null = null) {
  if (subpath !== null && !path[subpath]) return null;
  return path.map((each, i) =>
    subpath === null || i === subpath ? reverseSubpath(each) : each,
  );
}

/** How close two ends must be (in path units) to become one point when joined. */
const MEET = 1e-4;

/**
 * Two open ends joined, as Illustrator's Join does: a subpath's own two ends
 * close it, ends of two subpaths make them one (the second's points follow
 * the first's). Ends on the same spot become one point; else a segment
 * joins them. `meet`: how near, in the path's units, is the same spot. Null
 * when an end is not an open subpath's or both are the same.
 */
export function joinEnds(
  path: PathData,
  a: { subpath: number; end: PathEnd },
  b: { subpath: number; end: PathEnd },
  meet = MEET,
): PathData | null {
  const first = path[a.subpath];
  const second = path[b.subpath];
  if (!first || !second || first.closed || second.closed) return null;
  if (a.subpath === b.subpath) {
    if (a.end === b.end || first.points.length < 2) return null;
    const points = [...first.points];
    const start = points[0];
    const last = points[points.length - 1];
    if (points.length > 2 && same(start, last, meet)) {
      points[0] = point(start, last.in, start.out);
      points.pop();
    }
    return withSubpath(path, a.subpath, () => [{ closed: true, points }]);
  }
  // The first ends at the join, the second starts there.
  const lead = a.end === 'end' ? first : reverseSubpath(first);
  const follow = b.end === 'start' ? second : reverseSubpath(second);
  const left = lead.points;
  const right = follow.points;
  const meeting = left[left.length - 1];
  const joined = same(meeting, right[0], meet)
    ? [
        ...left.slice(0, -1),
        point(meeting, meeting.in, right[0].out),
        ...right.slice(1),
      ]
    : [...left, ...right];
  const merged: Subpath = { closed: false, points: joined };
  return path.flatMap((each, i) =>
    i === a.subpath ? [merged] : i === b.subpath ? [] : [each],
  );
}

/**
 * A subpath closed (its ends joined, as `joinEnds`) or opened (its closing
 * segment taken away). Null when it already is that way.
 */
export function setSubpathClosed(
  path: PathData,
  subpath: number,
  closed: boolean,
): PathData | null {
  const target = path[subpath];
  if (!target || target.closed === closed) return null;
  if (closed) {
    return joinEnds(path, { subpath, end: 'start' }, { subpath, end: 'end' });
  }
  const { points } = target;
  const opened = points.map((each, i) =>
    i === 0
      ? point(each, null, each.out)
      : i === points.length - 1
        ? point(each, each.in, null)
        : each,
  );
  return withSubpath(path, subpath, () => [{ closed: false, points: opened }]);
}

/** The ends of the path's open subpaths, where a pen can carry on. */
export function openEnds(
  path: PathData,
): { subpath: number; end: PathEnd; point: PathPoint }[] {
  return path.flatMap(({ closed, points }, subpath) => {
    if (closed || points.length < 1) return [];
    const first = points[0];
    const last = points[points.length - 1];
    return points.length === 1
      ? [{ subpath, end: 'end' as const, point: last }]
      : [
          { subpath, end: 'start' as const, point: first },
          { subpath, end: 'end' as const, point: last },
        ];
  });
}

/**
 * An open subpath carried on from one end, as the pen does: `points` start
 * at that end (the first one replaces it, with the handles the pen gave it)
 * and go on from there. With `close`, the last point joins the subpath's
 * other end. Null when that end is not an open subpath's.
 */
export function extendSubpath(
  path: PathData,
  subpath: number,
  end: PathEnd,
  points: PathPoint[],
  close = false,
): PathData | null {
  const target = path[subpath];
  if (!target || target.closed || !points.length) return null;
  const lead = end === 'end' ? target : reverseSubpath(target);
  const kept = lead.points.slice(0, -1);
  const extended: Subpath = {
    closed: false,
    points: [...kept, ...points.map((each) => point(each, each.in, each.out))],
  };
  const next = withSubpath(path, subpath, () => [extended]);
  return close ? (setSubpathClosed(next, subpath, true) ?? next) : next;
}

const length = (a: PathXY, b: PathXY) => Math.hypot(b.x - a.x, b.y - a.y);

/** `at` moved `distance` along the unit way `d`. */
const along = (at: PathXY, d: PathXY, distance: number): PathXY => ({
  x: at.x + d.x * distance,
  y: at.y + d.y * distance,
});

/**
 * Point `index` of subpath `subpath` made a corner (its handles taken away:
 * the segments either side come in straight, as Illustrator's anchor point
 * tool clicks one) or smooth (its handles in one line through it, so the
 * curve passes it without a kink: the line halfway between the ways in and
 * out, handles it has keeping their lengths, a handle it lacks reaching a
 * third of the way to the point on its side). Null when it already is, or
 * has nothing on one side (an open subpath's end can't be smooth).
 */
export function setPointSmooth(
  path: PathData,
  subpath: number,
  index: number,
  smooth: boolean,
): PathData | null {
  const target = path[subpath];
  const at = target?.points[index];
  if (!target || !at) return null;
  const replace = (made: PathPoint) =>
    withSubpath(path, subpath, () => [
      {
        ...target,
        points: target.points.map((each, i) => (i === index ? made : each)),
      },
    ]);
  if (!smooth) {
    return at.in || at.out ? replace(point(at)) : null;
  }
  const { points, closed } = target;
  const count = points.length;
  const before =
    index > 0 ? points[index - 1] : closed ? points[count - 1] : undefined;
  const after =
    index < count - 1 ? points[index + 1] : closed ? points[0] : undefined;
  if (!before || !after || count < 2) return null;
  const inLength = at.in ? length(at, at.in) : length(before, at) / 3;
  const outLength = at.out ? length(at, at.out) : length(at, after) / 3;
  // The way through: halfway between the way in and the way out (from its
  // handles, or its neighbours where it has none).
  const from = at.in ?? before;
  const to = at.out ?? after;
  const comeIn = length(from, at);
  const goOut = length(at, to);
  if (comeIn < EPSILON || goOut < EPSILON) return null;
  const sum = {
    x: (at.x - from.x) / comeIn + (to.x - at.x) / goOut,
    y: (at.y - from.y) / comeIn + (to.y - at.y) / goOut,
  };
  const way = Math.hypot(sum.x, sum.y);
  if (way < EPSILON) return null;
  const d = { x: sum.x / way, y: sum.y / way };
  const handleIn = along(at, d, -inLength);
  const handleOut = along(at, d, outLength);
  if (at.in && at.out && same(at.in, handleIn) && same(at.out, handleOut)) {
    return null;
  }
  return replace(point(at, handleIn, handleOut));
}

/* ---------- Several points at once, and by hand (in units even both ways: pixels) ---------- */

/** A point of a path: which subpath, and which of its points. */
export type PathPlaceAt = { subpath: number; point: number };

/** Which of its points of each subpath are among `at`. */
function placesBySubpath(at: readonly PathPlaceAt[]) {
  const by = new Map<number, Set<number>>();
  for (const { subpath, point: index } of at) {
    by.set(subpath, (by.get(subpath) ?? new Set()).add(index));
  }
  return by;
}

/** The points `at` moved by (dx, dy), their handles with them. */
export function shiftPoints(
  path: PathData,
  at: readonly PathPlaceAt[],
  dx: number,
  dy: number,
): PathData {
  const by = placesBySubpath(at);
  const move = ({ x, y }: PathXY) => ({ x: x + dx, y: y + dy });
  return path.map((subpath, s) => {
    const moved = by.get(s);
    if (!moved) return subpath;
    return {
      ...subpath,
      points: subpath.points.map((each, p) =>
        moved.has(p)
          ? {
              ...each,
              ...move(each),
              ...(each.in ? { in: move(each.in) } : {}),
              ...(each.out ? { out: move(each.out) } : {}),
            }
          : each,
      ),
    };
  });
}

/** Less than this off a straight line (the sine of it), a point's handles are one line through it. */
const STRAIGHT = 0.02;

/** Whether the line passes a point without a kink: its two handles are one line through it. */
export function isSmooth(at: PathPoint): boolean {
  if (!at.in || !at.out) return false;
  const a = unit(at.in, at);
  const b = unit(at, at.out);
  return (
    !!a &&
    !!b &&
    Math.abs(a.x * b.y - a.y * b.x) < STRAIGHT &&
    a.x * b.x + a.y * b.y > 0
  );
}

/**
 * A handle of a point put at `to`. Where the point is smooth the other
 * handle turns with it, as long as it was, unless it is moved `alone`: the
 * point becomes a corner of two curves. Put on the point itself, it goes.
 */
export function withHandle(
  at: PathPoint,
  part: 'in' | 'out',
  to: PathXY,
  alone = false,
): PathPoint {
  const other = part === 'in' ? 'out' : 'in';
  const across = at[other];
  const way = unit(to, at);
  const turned =
    !alone && across && way && isSmooth(at)
      ? along(at, way, length(at, across))
      : across;
  return part === 'in' ? point(at, to, turned) : point(at, turned, to);
}

/**
 * Segment `segment` bent so that what is at `t` along it comes to `to`: its
 * ends stay, their handles move, the nearer end's the more. A smooth end
 * stays smooth. A straight segment becomes a curve.
 */
export function bendSegment(
  path: PathData,
  subpath: number,
  segment: number,
  t: number,
  to: PathXY,
): PathData | null {
  const target = path[subpath];
  const curve = target ? segmentOf(target, segment) : null;
  if (!target || !curve) return null;
  const at = Math.min(0.95, Math.max(0.05, t));
  const u = 1 - at;
  // A straight one has its handles on its ends: a third of the way, it is the same line.
  const [p0, , , p3] = curve;
  const [c1, c2] = isStraight(target, segment)
    ? [lerp(p0, p3, 1 / 3), lerp(p0, p3, 2 / 3)]
    : [curve[1], curve[2]];
  const was = cubicAt([p0, c1, c2, p3], at);
  const by = { x: to.x - was.x, y: to.y - was.y };
  const second =
    at <= 1 / 6
      ? 0
      : at <= 0.5
        ? ((6 * at - 1) / 2) ** 3 / 2
        : at <= 5 / 6
          ? (1 - ((6 * u - 1) / 2) ** 3) / 2 + 0.5
          : 1;
  const a = (1 - second) / (3 * at * u * u);
  const b = second / (3 * at * at * u);
  const from = segment;
  const into = (segment + 1) % target.points.length;
  const outTo = { x: c1.x + by.x * a, y: c1.y + by.y * a };
  const inTo = { x: c2.x + by.x * b, y: c2.y + by.y * b };
  return withSubpath(path, subpath, () => [
    {
      ...target,
      points: target.points.map((each, i) => {
        if (i !== from && i !== into) return each;
        const left = i === from ? withHandle(each, 'out', outTo) : each;
        return i === into ? withHandle(left, 'in', inTo) : left;
      }),
    },
  ]);
}

/** A subpath without some of its points; null when a single point would be left. */
function withoutPoints(
  subpath: Subpath,
  gone: ReadonlySet<number>,
): Subpath | null {
  let left = subpath;
  /** Which point each one left was. */
  const was = subpath.points.map((_, index) => index);
  for (const index of gone) {
    const at = was.indexOf(index);
    if (at < 0) continue;
    if (left.points.length <= 2) return null;
    if (left.closed && left.points.length === 3) {
      // Two points go round nothing: the line between them stays.
      const [a, b] = [(at + 1) % 3, (at + 2) % 3];
      const [from, to] = [left.points[a], left.points[b]];
      left = {
        closed: false,
        points: [point(from, null, from.out), point(to, to.in, null)],
      };
      was.splice(0, 3, was[a], was[b]);
      continue;
    }
    left = deletePoint([left], 0, at)?.[0] ?? left;
    was.splice(at, 1);
  }
  return left;
}

/**
 * The points `at` taken out, each as `deletePoint` does. A closed subpath
 * of three keeps the line between the two left; one with a single point
 * left goes. Null when nothing would be left.
 */
export function deletePoints(
  path: PathData,
  at: readonly PathPlaceAt[],
): PathData | null {
  const by = placesBySubpath(at);
  const left = path.flatMap((subpath, s) => {
    const gone = by.get(s);
    return gone ? (withoutPoints(subpath, gone) ?? []) : subpath;
  });
  return left.length ? left : null;
}

/** The path cut at each of the points `at`, as `cutPath` does. Null when none can be cut. */
export function cutPoints(
  path: PathData,
  at: readonly PathPlaceAt[],
): PathData | null {
  const by = placesBySubpath(at);
  let cut = false;
  const pieces = path.flatMap((subpath, s) => {
    const places = [...(by.get(s) ?? [])].sort((a, b) => a - b);
    if (!places.length) return [subpath];
    let open = subpath;
    let along = places;
    if (subpath.closed) {
      // Opened at the first, the others are so much nearer its new start.
      const [first, ...rest] = places;
      const opened = cutPath([subpath], 0, first);
      if (!opened) return [subpath];
      cut = true;
      [open] = opened;
      along = rest.map((index) => index - first);
    }
    const made: Subpath[] = [];
    for (const index of along.reverse()) {
      const two = cutPath([open], 0, index);
      if (!two) continue;
      cut = true;
      made.unshift(two[1]);
      [open] = two;
    }
    return [open, ...made];
  });
  return cut ? pieces : null;
}

/**
 * The open ends among the points `at` joined: two of them to each other, or
 * a subpath closed when one of its ends, or any point of it, is all there
 * is. Null when they say neither.
 */
export function joinPoints(
  path: PathData,
  at: readonly PathPlaceAt[],
  meet = MEET,
): PathData | null {
  const ends: { subpath: number; end: PathEnd }[] = [];
  for (const { subpath, point: index } of at) {
    const target = path[subpath];
    if (!target || target.closed || target.points.length < 2) continue;
    if (index === 0) ends.push({ subpath, end: 'start' });
    if (index === target.points.length - 1) ends.push({ subpath, end: 'end' });
  }
  if (ends.length === 2) return joinEnds(path, ends[0], ends[1], meet);
  const [only, ...others] = placesBySubpath(at).keys();
  if (only === undefined || others.length || path[only]?.closed) return null;
  return joinEnds(
    path,
    { subpath: only, end: 'end' },
    { subpath: only, end: 'start' },
    meet,
  );
}
