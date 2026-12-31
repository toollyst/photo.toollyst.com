/*
 * Arcs as cubic curves, worked out once for every writer of outlines that
 * has no arcs of its own (path data, PDF): the round corners canvas `arcTo`
 * draws, parts of ellipses, and `roundRect` in `arcTo` calls. Plain math.
 */

type XY = { x: number; y: number };

/** A cubic curve: its two handles, then where it ends. */
export type Cubic = [number, number, number, number, number, number];

/**
 * Part of an ellipse around cx, cy, from angle `start` turning by `sweep`
 * (radians), as cubic curves of at most a quarter turn each: one follows a
 * quarter circle within 0.03%.
 */
export function arcCubics(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  start: number,
  sweep: number,
): Cubic[] {
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / count;
  const k = (4 / 3) * Math.tan(step / 4);
  const curves: Cubic[] = [];
  for (let index = 0; index < count; index++) {
    const a = start + index * step;
    const b = a + step;
    const from = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
    const to = { x: cx + rx * Math.cos(b), y: cy + ry * Math.sin(b) };
    curves.push([
      from.x - k * rx * Math.sin(a),
      from.y + k * ry * Math.cos(a),
      to.x + k * rx * Math.sin(b),
      to.y - k * ry * Math.cos(b),
      to.x,
      to.y,
    ]);
  }
  return curves;
}

/**
 * The corner canvas `arcTo(x1, y1, x2, y2, r)` rounds from `at`: the point
 * the straight line before it runs to, and the curves around it. Null when
 * canvas draws a straight line to (x1, y1) instead (no radius, a point on
 * the corner, or lines that don't turn).
 */
export function cornerArc(
  at: XY,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: number,
): { start: XY; curves: Cubic[] } | null {
  const ax = at.x - x1;
  const ay = at.y - y1;
  const bx = x2 - x1;
  const by = y2 - y1;
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (!la || !lb || r <= 0) return null;
  const ux = ax / la;
  const uy = ay / la;
  const vx = bx / lb;
  const vy = by / lb;
  const angle = Math.acos(Math.max(-1, Math.min(1, ux * vx + uy * vy)));
  if (angle < 1e-6 || Math.PI - angle < 1e-6) return null;
  const reach = r / Math.tan(angle / 2);
  const start = { x: x1 + ux * reach, y: y1 + uy * reach };
  const end = { x: x1 + vx * reach, y: y1 + vy * reach };
  // The centre sits on the corner's bisector, r from both lines.
  const bisector = Math.hypot(ux + vx, uy + vy);
  const away = r / Math.sin(angle / 2);
  const cx = x1 + ((ux + vx) / bisector) * away;
  const cy = y1 + ((uy + vy) / bisector) * away;
  const from = Math.atan2(start.y - cy, start.x - cx);
  let sweep = Math.atan2(end.y - cy, end.x - cx) - from;
  // The short way round: a corner's arc is less than half a turn.
  if (sweep > Math.PI) sweep -= Math.PI * 2;
  if (sweep < -Math.PI) sweep += Math.PI * 2;
  return { start, curves: arcCubics(cx, cy, r, r, from, sweep) };
}

/** What `traceRoundRect` draws with. */
type CornerTracer = {
  moveTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  closePath(): void;
};

/**
 * A rectangle with corners rounded by `radius` (at most half its shorter
 * side), as canvas `roundRect` draws it: from the top edge, clockwise.
 */
export function traceRoundRect(
  to: CornerTracer,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
  to.moveTo(x + r, y);
  to.arcTo(x + w, y, x + w, y + h, r);
  to.arcTo(x + w, y + h, x, y + h, r);
  to.arcTo(x, y + h, x, y, r);
  to.arcTo(x, y, x + w, y, r);
  to.closePath();
}
