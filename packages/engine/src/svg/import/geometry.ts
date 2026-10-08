import type {
  PathData,
  PathPoint,
  PathXY,
  Subpath,
} from '../../core/vector-path';

/*
 * SVG geometry for reading files: transforms as matrices, and path data
 * (`d`) as anchor points with curve handles, arcs and quadratic curves as
 * cubic ones.
 */

/** [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `m` after `n`: a point goes through `n` first. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export const applyMatrix = (m: Matrix, { x, y }: PathXY): PathXY => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
});

/** How much a matrix scales lengths, on average: for stroke widths and font sizes. */
export const matrixScale = (m: Matrix) =>
  Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/**
 * A matrix as a box's turn and its sides' scales, when it has no skew
 * (its two axes stay square to each other); null otherwise.
 */
export function decompose(
  m: Matrix,
): { rotation: number; sx: number; sy: number } | null {
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  if (!sx || !sy) return null;
  const dot = (m[0] * m[2] + m[1] * m[3]) / (sx * sy);
  // A mirror (negative determinant) can't be a box's turn either.
  if (Math.abs(dot) > 1e-6 || m[0] * m[3] - m[1] * m[2] < 0) return null;
  return { rotation: Math.atan2(m[1], m[0]), sx, sy };
}

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi;

/** The numbers in a list like `10, 20 -5e2`. */
export const numbersOf = (text: string) =>
  (text.match(NUMBER) ?? []).map(Number);

/** A `transform` attribute as one matrix. */
export function parseTransform(value: string | undefined): Matrix {
  let matrix = IDENTITY;
  if (!value) return matrix;
  for (const [, name, args] of value.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const n = numbersOf(args);
    let next: Matrix | null = null;
    switch (name) {
      case 'matrix':
        if (n.length === 6) next = n as Matrix;
        break;
      case 'translate':
        next = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
        break;
      case 'scale':
        next = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
        break;
      case 'rotate': {
        const angle = ((n[0] ?? 0) * Math.PI) / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const [cx = 0, cy = 0] = n.slice(1);
        next = multiply(
          multiply([1, 0, 0, 1, cx, cy], [cos, sin, -sin, cos, 0, 0]),
          [1, 0, 0, 1, -cx, -cy],
        );
        break;
      }
      case 'skewX':
        next = [1, 0, Math.tan(((n[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
        break;
      case 'skewY':
        next = [1, Math.tan(((n[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
        break;
    }
    if (next) matrix = multiply(matrix, next);
  }
  return matrix;
}

/** A path with every point and handle put through `m`. */
export function transformPath(path: PathData, m: Matrix): PathData {
  const map = (p: PathXY) => applyMatrix(m, p);
  return path.map(({ closed, points }) => ({
    closed,
    points: points.map((point) => ({
      ...map(point),
      ...(point.in ? { in: map(point.in) } : {}),
      ...(point.out ? { out: map(point.out) } : {}),
    })),
  }));
}

const near = (a: PathXY, b: PathXY) =>
  Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;

/** Builds path data from pen moves, as a canvas path takes them. */
class Builder {
  readonly path: PathData = [];
  private current: Subpath | null = null;
  at: PathXY = { x: 0, y: 0 };
  start: PathXY = { x: 0, y: 0 };

  moveTo(p: PathXY) {
    this.current = { closed: false, points: [{ ...p }] };
    this.path.push(this.current);
    this.at = p;
    this.start = p;
  }

  private ensure() {
    if (!this.current) this.moveTo(this.at);
    return this.current as Subpath;
  }

  lineTo(p: PathXY) {
    this.ensure().points.push({ ...p });
    this.at = p;
  }

  curveTo(c1: PathXY, c2: PathXY, p: PathXY) {
    const points = this.ensure().points;
    const last = points[points.length - 1];
    if (!near(c1, last)) last.out = { ...c1 };
    const next: PathPoint = { ...p };
    if (!near(c2, p)) next.in = { ...c2 };
    points.push(next);
    this.at = p;
  }

  close() {
    const subpath = this.current;
    if (!subpath) return;
    const { points } = subpath;
    const first = points[0];
    const last = points[points.length - 1];
    // Back where it began: the end and the start are one point.
    if (points.length > 1 && near(first, last)) {
      if (last.in) first.in = last.in;
      points.pop();
    }
    subpath.closed = true;
    this.current = null;
    this.at = this.start;
  }
}

/** An elliptical arc, from the pen's place to `to`, as cubic curves (SVG's arc rules). */
function arcTo(
  builder: Builder,
  rxIn: number,
  ryIn: number,
  rotationDeg: number,
  large: boolean,
  sweep: boolean,
  to: PathXY,
) {
  const from = builder.at;
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (!rx || !ry || near(from, to)) {
    builder.lineTo(to);
    return;
  }
  const phi = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const sign = large === sweep ? -1 : 1;
  const numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = sign * Math.sqrt(Math.max(0, numerator / denominator));
  const cxp = (k * rx * y1) / ry;
  const cyp = (-k * ry * x1) / rx;
  const cx = cos * cxp - sin * cyp + (from.x + to.x) / 2;
  const cy = sin * cxp + cos * cyp + (from.y + to.y) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta = angle(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
  let delta = angle(
    (x1 - cxp) / rx,
    (y1 - cyp) / ry,
    (-x1 - cxp) / rx,
    (-y1 - cyp) / ry,
  );
  if (!sweep && delta > 0) delta -= Math.PI * 2;
  if (sweep && delta < 0) delta += Math.PI * 2;
  const count = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / count;
  const t = (4 / 3) * Math.tan(step / 4);
  const at = (a: number) => ({
    x: cx + rx * Math.cos(a) * cos - ry * Math.sin(a) * sin,
    y: cy + rx * Math.cos(a) * sin + ry * Math.sin(a) * cos,
  });
  const tangent = (a: number) => ({
    x: -rx * Math.sin(a) * cos - ry * Math.cos(a) * sin,
    y: -rx * Math.sin(a) * sin + ry * Math.cos(a) * cos,
  });
  for (let i = 0; i < count; i++) {
    const a = theta + i * step;
    const b = a + step;
    const p0 = at(a);
    const p3 = i === count - 1 ? to : at(b);
    const d0 = tangent(a);
    const d1 = tangent(b);
    builder.curveTo(
      { x: p0.x + t * d0.x, y: p0.y + t * d0.y },
      { x: p3.x - t * d1.x, y: p3.y - t * d1.y },
      p3,
    );
  }
}

/** How many numbers each path command takes. */
const ARGS: Record<string, number> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

/** Path data (`d`) as anchor points and handles, in the units it is written in. */
export function parsePathData(d: string): PathData {
  const builder = new Builder();
  // The previous curve's last control, for S and T to mirror.
  let lastCubic: PathXY | null = null;
  let lastQuad: PathXY | null = null;
  const tokens = d.match(/[a-df-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi);
  if (!tokens) return [];
  let i = 0;
  let command = '';
  while (i < tokens.length) {
    const token = tokens[i];
    if (/^[a-z]$/i.test(token)) {
      command = token;
      i++;
      if (command.toLowerCase() === 'z') {
        builder.close();
        lastCubic = null;
        lastQuad = null;
        continue;
      }
    } else if (!command) {
      break;
    }
    const lower = command.toLowerCase();
    const count = ARGS[lower];
    if (count === undefined) break;
    const n: number[] = [];
    // Arc flags may be written without separators: "a1 1 0 00 10 10".
    while (n.length < count && i < tokens.length) {
      const next = tokens[i];
      if (/^[a-z]$/i.test(next)) break;
      if (
        lower === 'a' &&
        (n.length === 3 || n.length === 4) &&
        /^[01]./.test(next)
      ) {
        n.push(Number(next[0]));
        tokens[i] = next.slice(1);
        continue;
      }
      n.push(Number(next));
      i++;
    }
    if (n.length < count) break;
    const relative = command !== command.toUpperCase();
    const base = relative ? builder.at : { x: 0, y: 0 };
    const pt = (x: number, y: number): PathXY => ({
      x: base.x + x,
      y: base.y + y,
    });
    let cubic: PathXY | null = null;
    let quad: PathXY | null = null;
    switch (lower) {
      case 'm':
        builder.moveTo(pt(n[0], n[1]));
        // More pairs after a move are lines.
        command = relative ? 'l' : 'L';
        break;
      case 'l':
        builder.lineTo(pt(n[0], n[1]));
        break;
      case 'h':
        builder.lineTo({
          x: relative ? builder.at.x + n[0] : n[0],
          y: builder.at.y,
        });
        break;
      case 'v':
        builder.lineTo({
          x: builder.at.x,
          y: relative ? builder.at.y + n[0] : n[0],
        });
        break;
      case 'c': {
        const c2 = pt(n[2], n[3]);
        builder.curveTo(pt(n[0], n[1]), c2, pt(n[4], n[5]));
        cubic = c2;
        break;
      }
      case 's': {
        const from = builder.at;
        const c1 = lastCubic
          ? { x: from.x * 2 - lastCubic.x, y: from.y * 2 - lastCubic.y }
          : from;
        const c2 = pt(n[0], n[1]);
        builder.curveTo(c1, c2, pt(n[2], n[3]));
        cubic = c2;
        break;
      }
      case 'q':
      case 't': {
        const from = builder.at;
        const control: PathXY =
          lower === 'q'
            ? pt(n[0], n[1])
            : lastQuad
              ? { x: from.x * 2 - lastQuad.x, y: from.y * 2 - lastQuad.y }
              : from;
        const to = lower === 'q' ? pt(n[2], n[3]) : pt(n[0], n[1]);
        builder.curveTo(
          {
            x: from.x + ((control.x - from.x) * 2) / 3,
            y: from.y + ((control.y - from.y) * 2) / 3,
          },
          {
            x: to.x + ((control.x - to.x) * 2) / 3,
            y: to.y + ((control.y - to.y) * 2) / 3,
          },
          to,
        );
        quad = control;
        break;
      }
      case 'a':
        arcTo(
          builder,
          n[0],
          n[1],
          n[2],
          n[3] !== 0,
          n[4] !== 0,
          pt(n[5], n[6]),
        );
        break;
    }
    lastCubic = cubic;
    lastQuad = quad;
  }
  return builder.path.filter((subpath) => subpath.points.length > 1);
}

/** A rectangle with corners rounded by rx, ry, as path data. */
export function rectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  rxIn = 0,
  ryIn = 0,
): PathData {
  const rx = Math.min(Math.abs(rxIn), w / 2);
  const ry = Math.min(Math.abs(ryIn), h / 2);
  if (!rx || !ry) {
    return [
      {
        closed: true,
        points: [
          { x, y },
          { x: x + w, y },
          { x: x + w, y: y + h },
          { x, y: y + h },
        ],
      },
    ];
  }
  return parsePathData(
    `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`,
  );
}

/** An ellipse as path data: four quarter curves. */
export function ellipsePath(cx: number, cy: number, rx: number, ry: number) {
  return parsePathData(
    `M${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy + ry}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy - ry}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}Z`,
  );
}
