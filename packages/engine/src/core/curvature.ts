import type { PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Illustrator's Curvature tool (and Photoshop's Curvature Pen): the points
 * clicked, and a smooth path through them that the tool works out. A
 * smooth point's way through is halfway between the ways to its two
 * neighbours; its handles lie along it, as long as a circle's arc through
 * that span would want them (so points clicked round a circle draw a
 * circle). An open path's smooth end turns as its neighbour does, mirrored
 * across their span, like the end of an arc. A corner point has no handles:
 * the path breaks there. Pure, in whatever units the points are.
 */

export type CurvaturePoint = PathXY & {
  /** A corner, where the path breaks (Illustrator: double-click or Alt). */
  corner?: boolean;
};

const EPSILON = 1e-9;

const unit = (from: PathXY, to: PathXY) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return length < EPSILON ? null : { x: dx / length, y: dy / length };
};

/**
 * A handle's length for a span `chord` long that its point leaves
 * `angle` (radians) off: a circle's arc for that turn.
 */
const reach = (chord: number, angle: number) =>
  (chord * (2 / 3)) / (1 + Math.cos(Math.min(Math.abs(angle), Math.PI / 2)));

const angleBetween = (a: PathXY, b: PathXY) =>
  Math.acos(Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y)));

/** The path the Curvature tool draws through `points`. */
export function curvaturePath(
  points: readonly CurvaturePoint[],
  closed: boolean,
): Subpath {
  const kept: CurvaturePoint[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < EPSILON) {
      // The same point again makes it a corner.
      kept[kept.length - 1] = { ...last, corner: true };
    } else kept.push(point);
  }
  const count = kept.length;
  const shut = closed && count > 2;
  const neighbour = (index: number, step: 1 | -1) => {
    const at = index + step;
    if (at >= 0 && at < count) return kept[at];
    return shut ? kept[(at + count) % count] : undefined;
  };
  // Each smooth point's way through, where it has two neighbours.
  const ways = kept.map((point, index) => {
    if (point.corner) return null;
    const before = neighbour(index, -1);
    const after = neighbour(index, 1);
    if (!before || !after) return null;
    const comeIn = unit(before, point);
    const goOut = unit(point, after);
    if (!comeIn || !goOut) return null;
    return unit(
      { x: 0, y: 0 },
      {
        x: comeIn.x + goOut.x,
        y: comeIn.y + goOut.y,
      },
    );
  });
  // An open path's smooth ends: the neighbour's way mirrored across their span.
  if (!shut && count > 2) {
    for (const [end, next] of [
      [0, 1],
      [count - 1, count - 2],
    ] as const) {
      const way = ways[next];
      const span = unit(kept[end], kept[next]);
      if (kept[end].corner || !way || !span) continue;
      // Reflect across the span's perpendicular: keep the part along it, flip the rest.
      const along = way.x * span.x + way.y * span.y;
      const mirrored = {
        x: 2 * along * span.x - way.x,
        y: 2 * along * span.y - way.y,
      };
      // The span's sign flips with the end, so either way this is the way along the path.
      ways[end] = mirrored;
    }
  }
  const made: PathPoint[] = kept.map((point, index) => {
    const way = ways[index];
    const made: PathPoint = { x: point.x, y: point.y };
    if (!way) return made;
    const before = neighbour(index, -1);
    const after = neighbour(index, 1);
    if (before) {
      const span = unit(point, before);
      const chord = Math.hypot(before.x - point.x, before.y - point.y);
      if (span) {
        const length = reach(
          chord,
          angleBetween({ x: -way.x, y: -way.y }, span),
        );
        made.in = { x: point.x - way.x * length, y: point.y - way.y * length };
      }
    }
    if (after) {
      const span = unit(point, after);
      const chord = Math.hypot(after.x - point.x, after.y - point.y);
      if (span) {
        const length = reach(chord, angleBetween(way, span));
        made.out = { x: point.x + way.x * length, y: point.y + way.y * length };
      }
    }
    return made;
  });
  return { closed: shut, points: made };
}
