import type { PathData, PathXY } from '../path/vector-path';

/*
 * A path as the fine polylines a 3D object is built from: curves cut so
 * finely that no step shows, each point with the way the outline comes in
 * and goes out there, so a surface along it is lit as the curve turns and
 * only a real corner shows as an edge. Pure.
 */

/** A point of an outline, and the outline's direction before and after it. */
export type OutlinePoint = PathXY & {
  /** Unit directions the outline comes in by and goes out by. */
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  /** Whether the two meet at a corner, which shows as an edge. */
  corner: boolean;
};

export type Outline = { points: OutlinePoint[]; closed: boolean };

/** How far a step of a curve may be from it, in pixels. */
const FINE = 0.08;
/** The most steps one curve is cut in. */
const MOST = 240;
/** A turn sharper than this (its cosine: 20°) is a corner. */
const CORNER = Math.cos((20 * Math.PI) / 180);

const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

const slope = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * (b - a) + 2 * u * t * (c - b) + t * t * (d - c);
};

type Step = PathXY & {
  /** The way out of the point before, and into this one. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
};

const unit = (x: number, y: number, orX: number, orY: number) => {
  const length = Math.hypot(x, y);
  if (length > 1e-9) return [x / length, y / length] as const;
  const other = Math.hypot(orX, orY) || 1;
  return [orX / other, orY / other] as const;
};

/**
 * `path` as fine polylines (`Outline`); a closed one doesn't repeat its
 * first point, and begins at a corner when it has one.
 */
export function outlinesOf(path: PathData): Outline[] {
  return path.flatMap(({ points, closed }): Outline[] => {
    if (points.length < 2) return [];
    const start = points[0];
    const steps: Step[] = [];
    const segments = closed ? points.length : points.length - 1;
    let last: PathXY = start;
    for (let index = 0; index < segments; index++) {
      const a = points[index];
      const d = points[(index + 1) % points.length];
      const b = a.out ?? a;
      const c = d.in ?? d;
      const bend = Math.max(
        Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y),
        Math.hypot(b.x - 2 * c.x + d.x, b.y - 2 * c.y + d.y),
      );
      const count =
        a.out || d.in
          ? Math.min(
              MOST,
              Math.max(4, Math.ceil(Math.sqrt((0.75 * bend) / FINE))),
            )
          : 1;
      let from: readonly [number, number] | null = null;
      for (let i = 1; i <= count; i++) {
        const t = i / count;
        const at = {
          x: cubic(a.x, b.x, c.x, d.x, t),
          y: cubic(a.y, b.y, c.y, d.y, t),
        };
        const [dx, dy] = [at.x - last.x, at.y - last.y];
        // A stretch with no length says nothing of which way it goes.
        if (Math.hypot(dx, dy) < 1e-6) continue;
        const along = (k: number) =>
          count === 1
            ? unit(dx, dy, dx, dy)
            : unit(
                slope(a.x, b.x, c.x, d.x, k),
                slope(a.y, b.y, c.y, d.y, k),
                dx,
                dy,
              );
        const [fromX, fromY]: readonly [number, number] =
          from ?? along((i - 1) / count);
        const [toX, toY] = along(t);
        steps.push({ ...at, fromX, fromY, toX, toY });
        from = [toX, toY];
        last = at;
      }
    }
    if (!steps.length) return [];
    const ends = closed && steps.length > 1;
    const made: OutlinePoint[] = [];
    for (let i = ends ? 0 : -1; i < steps.length; i++) {
      // The point step `i` ends at; −1 the first point of an open line.
      const into = steps[i] ?? steps[0];
      const out = steps[i + 1] ?? (ends ? steps[0] : into);
      const first = i < 0;
      const inX = first ? out.fromX : into.toX;
      const inY = first ? out.fromY : into.toY;
      const outX = i + 1 < steps.length || ends ? out.fromX : inX;
      const outY = i + 1 < steps.length || ends ? out.fromY : inY;
      made.push({
        x: first ? start.x : into.x,
        y: first ? start.y : into.y,
        inX,
        inY,
        outX,
        outY,
        corner: inX * outX + inY * outY < CORNER,
      });
    }
    const corner = closed ? made.findIndex((point) => point.corner) : 0;
    return [
      {
        points:
          corner > 0 ? [...made.slice(corner), ...made.slice(0, corner)] : made,
        closed,
      },
    ];
  });
}
