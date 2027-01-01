import type { PathPoint, PathXY, Subpath } from '../core/path/vector-path';

/*
 * The lines of a drawing as paths, in its own units with up as up: arcs as
 * curves of a quarter turn at most, splines span by span. Pure.
 */

const QUARTER = Math.PI / 2;

/** An ellipse's arc: round `center`, from `start` to `end` (radians of its own turn), by its two half axes. */
export function arcPoints(
  center: PathXY,
  major: PathXY,
  minor: PathXY,
  start: number,
  end: number,
): PathPoint[] {
  const span = end - start;
  const count = Math.max(1, Math.ceil(Math.abs(span) / QUARTER - 1e-9));
  const step = span / count;
  const reach = (4 / 3) * Math.tan(step / 4);
  const at = (angle: number) => ({
    x: center.x + major.x * Math.cos(angle) + minor.x * Math.sin(angle),
    y: center.y + major.y * Math.cos(angle) + minor.y * Math.sin(angle),
  });
  const way = (angle: number) => ({
    x: -major.x * Math.sin(angle) + minor.x * Math.cos(angle),
    y: -major.y * Math.sin(angle) + minor.y * Math.cos(angle),
  });
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = start + step * i;
    const point = at(angle);
    const d = way(angle);
    return {
      ...point,
      ...(i
        ? { in: { x: point.x - d.x * reach, y: point.y - d.y * reach } }
        : {}),
      ...(i < count
        ? { out: { x: point.x + d.x * reach, y: point.y + d.y * reach } }
        : {}),
    };
  });
}

/** Points run together where one ends and the next begins; `closed` when the last is the first. */
export function joined(runs: readonly PathPoint[][], closed: boolean): Subpath {
  const out: PathPoint[] = [];
  for (const run of runs) {
    for (const [i, point] of run.entries()) {
      const last = out.at(-1);
      if (!i && last) {
        if (point.out) last.out = point.out;
        continue;
      }
      out.push({ ...point });
    }
  }
  const [first, last] = [out[0], out.at(-1)];
  if (
    closed &&
    first &&
    last &&
    out.length > 2 &&
    Math.hypot(first.x - last.x, first.y - last.y) <=
      1e-9 * (1 + Math.abs(first.x) + Math.abs(first.y))
  ) {
    if (last.in) first.in = last.in;
    out.pop();
  }
  return { closed, points: out };
}

/** A whole circle or ellipse. */
export const roundPath = (
  center: PathXY,
  major: PathXY,
  minor: PathXY,
): Subpath => joined([arcPoints(center, major, minor, 0, Math.PI * 2)], true);

export type Vertex = PathXY & { bulge: number };

/** From one vertex to the next: straight, or the arc its bulge (the tangent of a quarter of its turn) makes. */
export function bulged(a: Vertex, b: PathXY): PathPoint[] {
  const straight = [
    { x: a.x, y: a.y },
    { x: b.x, y: b.y },
  ];
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  if (Math.abs(a.bulge) < 1e-9 || !long) return straight;
  const turn = 4 * Math.atan(a.bulge);
  const radius = long / 2 / Math.sin(turn / 2);
  const off = radius * Math.cos(turn / 2);
  const center = {
    x: (a.x + b.x) / 2 - ((b.y - a.y) / long) * off,
    y: (a.y + b.y) / 2 + ((b.x - a.x) / long) * off,
  };
  const start = Math.atan2(a.y - center.y, a.x - center.x);
  const r = Math.abs(radius);
  return arcPoints(center, { x: r, y: 0 }, { x: 0, y: r }, start, start + turn);
}

/** A polyline of straight and bulged stretches. */
export function polyline(
  vertices: readonly Vertex[],
  closed: boolean,
): Subpath {
  const count = closed ? vertices.length : vertices.length - 1;
  return joined(
    Array.from({ length: Math.max(0, count) }, (_, i) =>
      bulged(vertices[i], vertices[(i + 1) % vertices.length]),
    ),
    closed,
  );
}

type Homogeneous = [x: number, y: number, w: number];

/** Where a spline is at `u` and how it goes there. */
function splineAt(
  degree: number,
  knots: readonly number[],
  control: readonly Homogeneous[],
  span: number,
  u: number,
): { at: PathXY; way: PathXY } {
  const d = Array.from({ length: degree + 1 }, (_, j) => [
    ...control[span - degree + j],
  ]) as Homogeneous[];
  let before: [Homogeneous, Homogeneous] = [d[0], d[degree]];
  for (let r = 1; r <= degree; r++) {
    if (r === degree) before = [[...d[degree - 1]], [...d[degree]]];
    for (let j = degree; j >= r; j--) {
      const low = knots[j + span - degree];
      const high = knots[j + 1 + span - r];
      const t = high > low ? (u - low) / (high - low) : 0;
      for (let k = 0; k < 3; k++) {
        d[j][k] = (1 - t) * d[j - 1][k] + t * d[j][k];
      }
    }
  }
  const [x, y, w] = d[degree];
  const wide = knots[span + 1] - knots[span] || 1;
  const dot = before[1].map((v, k) => ((v - before[0][k]) * degree) / wide);
  return {
    at: { x: x / w, y: y / w },
    way: {
      x: (dot[0] - (x / w) * dot[2]) / w,
      y: (dot[1] - (y / w) * dot[2]) / w,
    },
  };
}

/** A spline of any degree, weighted or not; exact up to the third without weights. */
export function splinePath(
  degree: number,
  knots: readonly number[],
  points: readonly PathXY[],
  weights: readonly number[],
  closed: boolean,
): Subpath | null {
  const n = points.length;
  if (n <= degree || knots.length < n + degree + 1 || degree < 1) return null;
  const control = points.map(({ x, y }, i): Homogeneous => {
    const w = weights[i] || 1;
    return [x * w, y * w, w];
  });
  const plain = degree <= 3 && control.every(([, , w]) => w === control[0][2]);
  const parts = plain ? 1 : 8;
  const runs: PathPoint[][] = [];
  for (let span = degree; span < n; span++) {
    const [from, to] = [knots[span], knots[span + 1]];
    if (!(to > from)) continue;
    const step = (to - from) / parts;
    for (let i = 0; i < parts; i++) {
      const a = splineAt(degree, knots, control, span, from + step * i);
      const b = splineAt(degree, knots, control, span, from + step * (i + 1));
      runs.push([
        {
          ...a.at,
          out: {
            x: a.at.x + (a.way.x * step) / 3,
            y: a.at.y + (a.way.y * step) / 3,
          },
        },
        {
          ...b.at,
          in: {
            x: b.at.x - (b.way.x * step) / 3,
            y: b.at.y - (b.way.y * step) / 3,
          },
        },
      ]);
    }
  }
  return runs.length ? joined(runs, closed) : null;
}

/** A smooth line through places, when a spline says only those. */
export function throughPath(
  places: readonly PathXY[],
  closed: boolean,
): Subpath | null {
  const n = places.length;
  if (n < 2) return null;
  const long = places
    .slice(1)
    .map(({ x, y }, i) => Math.hypot(x - places[i].x, y - places[i].y) || 1e-9);
  const ways = (axis: 'x' | 'y') => {
    // The natural spline's slopes: a tridiagonal system, swept once each way.
    const low = new Array<number>(n).fill(0);
    const high = new Array<number>(n).fill(0);
    const main = new Array<number>(n).fill(2);
    const right = new Array<number>(n).fill(0);
    const rise = (i: number) =>
      (places[i + 1][axis] - places[i][axis]) / long[i];
    high[0] = 1;
    right[0] = 3 * rise(0);
    low[n - 1] = 1;
    right[n - 1] = 3 * rise(n - 2);
    for (let i = 1; i < n - 1; i++) {
      const whole = long[i - 1] + long[i];
      low[i] = long[i] / whole;
      high[i] = long[i - 1] / whole;
      right[i] = 3 * (low[i] * rise(i - 1) + high[i] * rise(i));
    }
    for (let i = 1; i < n; i++) {
      const k = low[i] / main[i - 1];
      main[i] -= k * high[i - 1];
      right[i] -= k * right[i - 1];
    }
    const out = new Array<number>(n);
    out[n - 1] = right[n - 1] / main[n - 1];
    for (let i = n - 2; i >= 0; i--) {
      out[i] = (right[i] - high[i] * out[i + 1]) / main[i];
    }
    return out;
  };
  const [dx, dy] = [ways('x'), ways('y')];
  return joined(
    long.map((l, i) => [
      {
        ...places[i],
        out: {
          x: places[i].x + (dx[i] * l) / 3,
          y: places[i].y + (dy[i] * l) / 3,
        },
      },
      {
        ...places[i + 1],
        in: {
          x: places[i + 1].x - (dx[i + 1] * l) / 3,
          y: places[i + 1].y - (dy[i + 1] * l) / 3,
        },
      },
    ]),
    closed,
  );
}
