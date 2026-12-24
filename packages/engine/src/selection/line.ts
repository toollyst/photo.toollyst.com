/*
 * Lines of many points with those that hardly bend them left out
 * (Douglas–Peucker): what a hand or a live wire draws, as few points as
 * draw the same to the eye. Pure.
 */

type XY = { x: number; y: number };

/** How far `p` is from the segment `a`–`b`. */
export function fromSegment(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length > 0
      ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
      : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Marks in `keep` the points of a line its spans need to stay within `tolerance`. */
function keepBends(
  line: readonly XY[],
  spans: [number, number][],
  tolerance: number,
  keep: Uint8Array,
) {
  while (spans.length) {
    const [from, to] = spans.pop() as [number, number];
    let most = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const d = fromSegment(line[i], line[from], line[to]);
      if (d > most) {
        most = d;
        at = i;
      }
    }
    if (at >= 0 && most > tolerance) {
      keep[at] = 1;
      spans.push([from, at], [at, to]);
    }
  }
}

/** An open line, its ends kept, no more than `tolerance` from where it was. */
export function thinLine(points: readonly XY[], tolerance: number): XY[] {
  if (points.length < 3) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  keepBends(points, [[0, points.length - 1]], tolerance, keep);
  return points.filter((_, i) => keep[i]);
}

/** A line that closes on its first point, no more than `tolerance` from where it was. */
export function thinRing(points: XY[], tolerance: number): XY[] {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length + 1);
  const ring = [...points, points[0]];
  keep[0] = 1;
  keep[ring.length - 1] = 1;
  // The farthest point from the first splits the ring in two.
  let far = 1;
  for (let i = 1; i < points.length; i++) {
    if (
      Math.hypot(ring[i].x - ring[0].x, ring[i].y - ring[0].y) >
      Math.hypot(ring[far].x - ring[0].x, ring[far].y - ring[0].y)
    ) {
      far = i;
    }
  }
  keep[far] = 1;
  const spans: [number, number][] = [
    [0, far],
    [far, ring.length - 1],
  ];
  keepBends(ring, spans, tolerance, keep);
  return points.filter((_, i) => keep[i]);
}
