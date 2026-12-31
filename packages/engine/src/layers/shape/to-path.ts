import {
  arcCubics,
  type Cubic,
  cornerArc,
  traceRoundRect,
} from '../../core/path/arcs';
import {
  type PathData,
  type PathPoint,
  type PathXY,
  pathInto,
  type Subpath,
} from '../../core/path/vector-path';
import {
  type ShapeOutlineProps,
  type ShapeTracer,
  traceShape,
} from './geometry';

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

  /** Cubic curves from where the path is. */
  private curves(curves: readonly Cubic[]) {
    for (const curve of curves) this.bezierCurveTo(...curve);
  }

  /** A corner rounded with radius r, as canvas arcTo draws it. */
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    const corner = cornerArc(this.at, x1, y1, x2, y2, r);
    if (!corner) {
      this.lineTo(x1, y1);
      return;
    }
    this.lineTo(corner.start.x, corner.start.y);
    this.curves(corner.curves);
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
    this.curves(
      arcCubics(x, y, rx, ry, start, whole ? Math.PI * 2 : end - start),
    );
    // A whole ellipse is a closed shape of its own.
    if (whole) this.closePath();
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number) {
    traceRoundRect(this, x, y, w, h, radius);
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
  props: ShapeOutlineProps & { radius: number },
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
