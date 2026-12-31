import type { PathData, PathPoint, PathXY } from '../path/vector-path';

/*
 * A stroke as thick as a pen pressed at each place, as filled pieces: a
 * capsule from one place to the next, each end as round and as thick as the
 * pen was there. Few of them, so that joining them into one outline is
 * quick: only the places the line or its thickness turns at. In pixels.
 */

/** A place a pen passed, and half as thick as it drew there. */
export type PressedPoint = PathXY & { r: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** How far a place is from the straight stretch between two, its thickness counted as a way of its own. */
function off(p: PressedPoint, a: PressedPoint, b: PressedPoint) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const t = long
    ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long))
    : 0;
  return Math.hypot(
    p.x - lerp(a.x, b.x, t),
    p.y - lerp(a.y, b.y, t),
    p.r - lerp(a.r, b.r, t),
  );
}

/** The places without those a straight stretch comes within `tolerance` of (Douglas and Peucker's). */
function fewest(line: readonly PressedPoint[], tolerance: number) {
  const kept = new Set([0, line.length - 1]);
  const spans: [number, number][] = [[0, line.length - 1]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span;
    let far = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const away = off(line[i], line[from], line[to]);
      if (away <= far) continue;
      far = away;
      at = i;
    }
    if (at < 0) continue;
    kept.add(at);
    spans.push([from, at], [at, to]);
  }
  return line.filter((_, i) => kept.has(i));
}

/** An arc round `at`, from one angle on by `turn`, as curves of a quarter at most. */
function arc(at: PressedPoint, from: number, turn: number): PathPoint[] {
  const count = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9));
  const step = turn / count;
  const reach = (4 / 3) * Math.tan(step / 4) * at.r;
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = from + step * i;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const point: PathPoint = { x: at.x + at.r * cos, y: at.y + at.r * sin };
    if (i) point.in = { x: point.x + sin * reach, y: point.y - cos * reach };
    if (i < count) {
      point.out = { x: point.x - sin * reach, y: point.y + cos * reach };
    }
    return point;
  });
}

const circle = (at: PressedPoint): PathPoint[] => {
  const [first, ...rest] = arc(at, 0, 2 * Math.PI);
  const last = rest.pop();
  return [{ ...first, in: last?.in }, ...rest];
};

/** Both places' circles and all between them. */
function capsule(a: PressedPoint, b: PressedPoint): PathPoint[] {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  if (long <= Math.abs(a.r - b.r) + 1e-6) return circle(a.r > b.r ? a : b);
  const way = Math.atan2(b.y - a.y, b.x - a.x);
  // Where the line that touches both circles does.
  const side = Math.acos((a.r - b.r) / long);
  return [
    ...arc(b, way - side, 2 * side),
    ...arc(a, way + side, 2 * (Math.PI - side)),
  ];
}

/**
 * A stroke through `line`, `2 r` thick at each place, its ends round: its
 * pieces, all wound the same way, to be filled nonzero or joined into one
 * outline (`cleanOutline`). It keeps within `tolerance` pixels of the line
 * and its thickness.
 */
export function pressedStroke(
  line: readonly PressedPoint[],
  tolerance: number,
): PathData {
  const seen = line.filter(({ r }) => r > 0);
  if (!seen.length) return [];
  const places = fewest(seen, tolerance);
  const pieces =
    places.length < 2 || seen.length < 2
      ? [circle(places[0])]
      : places.slice(1).map((place, i) => capsule(places[i], place));
  return pieces.map((points) => ({ closed: true, points }));
}
