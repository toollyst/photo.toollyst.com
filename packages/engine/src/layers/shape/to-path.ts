import {
  type PathData,
  type PathPoint,
  type PathXY,
  pathInto,
  type Subpath,
} from '../../core/vector-path';
import { type ShapeTracer, traceShape } from './geometry';

/*
 * A shape as a vector path: traceShape's outline, the one the canvas draws
 * and SVG writes, recorded as anchor points with curve handles. Arcs (round
 * corners, ellipses) become cubic curves.
 */

const EPSILON = 1e-9;
const same = (a: PathXY, b: PathXY) =>
  Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON;

/** Records the calls a canvas path takes as path data, around 0,0. */
export class PathRecorder implements ShapeTracer {
  readonly subpaths: Subpath[] = [];
  private current: Subpath | null = null;
  private at: PathXY = { x: 0, y: 0 };

  moveTo(x: number, y: number) {
    this.current = { closed: false, points: [{ x, y }] };
    this.subpaths.push(this.current);
    this.at = { x, y };
  }

  lineTo(x: number, y: number) {
    if (!this.current) {
      this.moveTo(x, y);
      return;
    }
    if (same(this.at, { x, y })) return;
    this.current.points.push({ x, y });
    this.at = { x, y };
  }

  bezierCurveTo(
    cx1: number,
    cy1: number,
    cx2: number,
    cy2: number,
    x: number,
    y: number,
  ) {
    if (!this.current) this.moveTo(this.at.x, this.at.y);
    const points = (this.current as Subpath).points;
    const last = points[points.length - 1] as PathPoint;
    last.out = { x: cx1, y: cy1 };
    points.push({ x, y, in: { x: cx2, y: cy2 } });
    this.at = { x, y };
  }

  /** Part of an ellipse around cx, cy, from angle `start` turning by `sweep`, as curves. */
  private arc(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    start: number,
    sweep: number,
  ) {
    // A cubic curve follows a quarter circle closely (within 0.03%).
    const count = Math.max(
      1,
      Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9),
    );
    const step = sweep / count;
    const k = (4 / 3) * Math.tan(step / 4);
    for (let index = 0; index < count; index++) {
      const a = start + index * step;
      const b = a + step;
      const from = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
      const to = { x: cx + rx * Math.cos(b), y: cy + ry * Math.sin(b) };
      this.bezierCurveTo(
        from.x - k * rx * Math.sin(a),
        from.y + k * ry * Math.cos(a),
        to.x + k * rx * Math.sin(b),
        to.y - k * ry * Math.cos(b),
        to.x,
        to.y,
      );
    }
  }

  /** A corner rounded with radius r, as canvas arcTo draws it. */
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    const ax = this.at.x - x1;
    const ay = this.at.y - y1;
    const bx = x2 - x1;
    const by = y2 - y1;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (!la || !lb || r <= 0) {
      this.lineTo(x1, y1);
      return;
    }
    const ux = ax / la;
    const uy = ay / la;
    const vx = bx / lb;
    const vy = by / lb;
    const angle = Math.acos(Math.max(-1, Math.min(1, ux * vx + uy * vy)));
    if (angle < 1e-6 || Math.PI - angle < 1e-6) {
      this.lineTo(x1, y1);
      return;
    }
    const reach = r / Math.tan(angle / 2);
    const start = { x: x1 + ux * reach, y: y1 + uy * reach };
    const end = { x: x1 + vx * reach, y: y1 + vy * reach };
    // The centre sits on the corner's bisector, r from both lines.
    const bisector = Math.hypot(ux + vx, uy + vy);
    const away = r / Math.sin(angle / 2);
    const cx = x1 + ((ux + vx) / bisector) * away;
    const cy = y1 + ((uy + vy) / bisector) * away;
    this.lineTo(start.x, start.y);
    const from = Math.atan2(start.y - cy, start.x - cx);
    let sweep = Math.atan2(end.y - cy, end.x - cx) - from;
    // The short way round: a corner's arc is less than half a turn.
    if (sweep > Math.PI) sweep -= Math.PI * 2;
    if (sweep < -Math.PI) sweep += Math.PI * 2;
    this.arc(cx, cy, r, r, from, sweep);
  }

  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    _rotation: number,
    start: number,
    end: number,
  ) {
    const first = {
      x: x + rx * Math.cos(start),
      y: y + ry * Math.sin(start),
    };
    if (this.current) this.lineTo(first.x, first.y);
    else this.moveTo(first.x, first.y);
    const whole = end - start >= Math.PI * 2 - 1e-9;
    this.arc(x, y, rx, ry, start, whole ? Math.PI * 2 : end - start);
    // A whole ellipse is a closed shape of its own.
    if (whole) this.closePath();
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number) {
    const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  }

  closePath() {
    const subpath = this.current;
    if (!subpath) return;
    const { points } = subpath;
    const first = points[0];
    const last = points[points.length - 1];
    // Back where it began: the end and the start are one point.
    if (points.length > 1 && first && last && same(first, last)) {
      if (last.in) first.in = last.in;
      else delete first.in;
      points.pop();
    }
    subpath.closed = true;
    this.current = null;
    if (first) this.at = { x: first.x, y: first.y };
  }
}

/**
 * The outline of a shape layer as path data in 0–1 units of its box, the
 * box `size` pixels big (corners and arrow heads depend on its proportions).
 * A line is an open path across the middle; everything else is closed.
 */
export function shapePath(
  props: { shape: string; points: number; depth: number; radius: number },
  size: { width: number; height: number },
): PathData {
  if (props.shape === 'line') {
    return [
      {
        closed: false,
        points: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
      },
    ];
  }
  const w = size.width || 1;
  const h = size.height || 1;
  const recorder = new PathRecorder();
  const corner = (props.radius / 100) * Math.min(w, h);
  traceShape(recorder, props, w, h, corner);
  const recorded = recorder.subpaths.filter(
    (subpath) => subpath.points.length > 1,
  );
  return pathInto(recorded, { x: -w / 2, y: -h / 2, width: w, height: h });
}
