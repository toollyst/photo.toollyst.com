import type { PathXY } from '../core/path/vector-path';

/*
 * What of a traced line is an ellipse, or a part of a circle, drawn as one
 * and not as the line's points happen to lie: a JPEG leaves them a
 * fraction of a pixel to one side, then to the other. Pure.
 */

export type Curve = [PathXY, PathXY, PathXY, PathXY];

/** How far a point may lie off, in pixels, and all of them together; of a rough line, but no more than this of its size. */
const OFF = 0.45;
const OFF_ROUGH = 2.4;
const TOGETHER = 0.2;
const TOGETHER_ROUGH = 0.8;
const OF_SIZE = 0.035;
/** The least a part of a circle turns, and is long (pixels), to be one. */
const LEAST_TURN = Math.PI / 5;
const LEAST_LONG = 12;
/** How near its ends its points are not looked at, in pixels. */
const ENDS = 3;
const ENDS_ROUGH = 6;

/** Whether points that far off a round line are on it, but for what the pixels do to them. */
function isOn(offs: readonly number[], size: number, rough: boolean): boolean {
  const most = Math.min(rough ? OFF_ROUGH : OFF, size * OF_SIZE);
  if (offs.some((off) => off > most)) return false;
  const together = Math.sqrt(
    offs.reduce((sum, off) => sum + off * off, 0) / offs.length,
  );
  return together <= (rough ? TOGETHER_ROUGH : TOGETHER);
}

/** Curves from angle `from` over `by` of a circle, which `at` puts in its place. */
function arc(
  from: number,
  by: number,
  at: (x: number, y: number) => PathXY,
): Curve[] {
  const count = Math.max(1, Math.ceil(Math.abs(by) / (Math.PI / 2) - 1e-6));
  const step = by / count;
  const reach = (4 / 3) * Math.tan(step / 4);
  return Array.from({ length: count }, (_, i): Curve => {
    const [a, b] = [from + i * step, from + (i + 1) * step];
    const [ca, sa, cb, sb] = [
      Math.cos(a),
      Math.sin(a),
      Math.cos(b),
      Math.sin(b),
    ];
    return [
      at(ca, sa),
      at(ca - reach * sa, sa + reach * ca),
      at(cb + reach * sb, sb - reach * cb),
      at(cb, sb),
    ];
  });
}

/** A closed line as an ellipse, if it is one: of the same middle, area and spread. */
export function ellipseOf(
  points: readonly PathXY[],
  rough: boolean,
): Curve[] | null {
  const n = points.length;
  const o = points[0];
  let [area, x, y, xx, xy, yy] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const p = { x: points[i].x - o.x, y: points[i].y - o.y };
    const q = {
      x: points[(i + 1) % n].x - o.x,
      y: points[(i + 1) % n].y - o.y,
    };
    const cross = p.x * q.y - q.x * p.y;
    area += cross / 2;
    x += ((p.x + q.x) * cross) / 6;
    y += ((p.y + q.y) * cross) / 6;
    xx += ((p.x * p.x + p.x * q.x + q.x * q.x) * cross) / 12;
    yy += ((p.y * p.y + p.y * q.y + q.y * q.y) * cross) / 12;
    xy +=
      ((2 * p.x * p.y + p.x * q.y + q.x * p.y + 2 * q.x * q.y) * cross) / 24;
  }
  if (Math.abs(area) < 12) return null;
  const middle = { x: o.x + x / area, y: o.y + y / area };
  xx = xx / area - (x / area) ** 2;
  yy = yy / area - (y / area) ** 2;
  xy = xy / area - (x * y) / area ** 2;
  // Of a whole ellipse, the spread along each axis is a quarter of its square.
  const half = Math.hypot((xx - yy) / 2, xy);
  const mean = (xx + yy) / 2;
  if (mean - half <= 0) return null;
  let a = 2 * Math.sqrt(mean + half);
  let b = 2 * Math.sqrt(mean - half);
  let turn = Math.atan2(2 * xy, xx - yy) / 2;
  if (a - b < Math.max(rough ? 1 : 0.3, a * 0.01)) {
    a = Math.sqrt(a * b);
    b = a;
    turn = 0;
  }
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const offs = points.map((p) => {
    const d = { x: p.x - middle.x, y: p.y - middle.y };
    const u = d.x * c + d.y * s;
    const v = d.y * c - d.x * s;
    return Math.abs(1 - 1 / Math.hypot(u / a, v / b)) * Math.hypot(u, v);
  });
  if (!isOn(offs, 2 * b, rough)) return null;
  return arc(0, area > 0 ? 2 * Math.PI : -2 * Math.PI, (u, v) => ({
    x: middle.x + a * u * c - b * v * s,
    y: middle.y + a * u * s + b * v * c,
  }));
}

/** A line between two points as a part of a circle through both, if it is one. */
export function arcOf(
  points: readonly PathXY[],
  rough: boolean,
): Curve[] | null {
  const n = points.length;
  const [a, d] = [points[0], points[n - 1]];
  const chord = Math.hypot(d.x - a.x, d.y - a.y);
  if (n < 8 || chord < 2) return null;
  // Along the way between the two, and off it to its left.
  const way = { x: (d.x - a.x) / chord, y: (d.y - a.y) / chord };
  const half = chord / 2;
  let [up, down, long] = [0, 0, 0];
  const own = points.map((p, i) => {
    if (i) long += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    const e = { x: p.x - a.x, y: p.y - a.y };
    return {
      u: e.x * way.x + e.y * way.y - half,
      v: way.x * e.y - way.y * e.x,
    };
  });
  if (long < LEAST_LONG) return null;
  // Where it ends the points round the corner off.
  const ends = rough ? ENDS_ROUGH : ENDS;
  const inner = own.filter(
    ({ u, v }) =>
      long < 5 * ends ||
      Math.min(Math.hypot(u + half, v), Math.hypot(u - half, v)) > ends,
  );
  // The middle is on the line across both: at `h` of it, u² + v² − 2vh = half².
  for (const { u, v } of inner) {
    up += v * (u * u + v * v - half * half);
    down += 2 * v * v;
  }
  if (!down) return null;
  const h = up / down;
  const r = Math.hypot(half, h);
  const offs = inner.map(({ u, v }) => Math.abs(Math.hypot(u, v - h) - r));
  if (!isOn(offs, long, rough)) return null;
  const side = own.reduce((sum, { v }) => sum + v, 0) > 0 ? 1 : -1;
  const from = Math.atan2(-h, -half);
  const to = Math.atan2(-h, half);
  let by = to - from;
  // Round the side the points are on: to the left, the angles go down.
  if (side > 0) while (by >= 0) by -= 2 * Math.PI;
  else while (by <= 0) by += 2 * Math.PI;
  if (Math.abs(by) < LEAST_TURN || Math.abs(Math.abs(by) * r - long) > long / 5)
    return null;
  return arc(from, by, (x, y) => {
    const [u, v] = [half + r * x, h + r * y];
    return { x: a.x + way.x * u - way.y * v, y: a.y + way.y * u + way.x * v };
  });
}
