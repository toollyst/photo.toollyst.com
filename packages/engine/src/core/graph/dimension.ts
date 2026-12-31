import { arcCubics } from '../path/arcs';
import type { PathData, PathPoint } from '../path/vector-path';
import { DEFAULT_PPI, fromPixels, type Unit } from './units';

/*
 * Illustrator's Dimension tool, as plain geometry: a linear dimension
 * (aligned with what it measures, or only across or down) with extension
 * lines, an angular one (an arc between two edges, round where they meet)
 * and a radial one (a radius or a diameter), each with its ends and its
 * measurement written along it. In pixels of the picture; pure.
 */

export const DIMENSION_KINDS = ['linear', 'angular', 'radial'] as const;
export type DimensionKind = (typeof DIMENSION_KINDS)[number];

export const DIMENSION_ENDS = ['arrow', 'open', 'tick', 'dot', 'none'] as const;
export type DimensionEnd = (typeof DIMENSION_ENDS)[number];

/** The units a length is written in: the rulers' own, and those of rooms and houses. */
export const DIMENSION_UNITS = [
  'px',
  'pt',
  'pc',
  'in',
  'cm',
  'mm',
  'ft',
  'm',
] as const;
export type DimensionUnit = (typeof DIMENSION_UNITS)[number];

const INCHES: Partial<Record<DimensionUnit, number>> = {
  ft: 12,
  m: 1 / 0.0254,
};

/** So many pixels in a unit. */
export function pixelsIn(
  value: number,
  unit: DimensionUnit,
  ppi: number,
): number {
  const inches = INCHES[unit];
  return inches
    ? value / (ppi || DEFAULT_PPI) / inches
    : (fromPixels(value, unit as Unit, ppi || DEFAULT_PPI) ?? value);
}

type XY = { x: number; y: number };
export type Segment = { x1: number; y1: number; x2: number; y2: number };

export type DimensionSettings = {
  kind: DimensionKind;
  /** Linear: the two points measured; angular: one edge; radial: the middle, then a point on the circle. */
  line: Segment;
  /** Angular: the other edge. */
  arm: Segment;
  /** Linear: how far out the dimension line is (+ to the left of `line`'s direction); angular: the arc's radius. */
  offset: number;
  direction: 'aligned' | 'horizontal' | 'vertical';
  measure: 'radius' | 'diameter';
  ends: DimensionEnd;
  endSize: number;
  lineWidth: number;
  /** Linear: lines from what is measured out to the dimension line. */
  extensions: boolean;
  fontPx: number;
  textPosition: 'above' | 'below';
  /** About how wide its words are: an angle's level words stand clear of its arc by it. */
  textWidth?: number;
};

/** A measurement's words, where they go: their middle at (x, y), turned by `angle` (radians). */
export type DimensionLabel = { x: number; y: number; angle: number };

export type DimensionLayout = {
  /** Lines stroked in the dimension's color and width. */
  strokes: PathData;
  /** Arrowheads and dots, filled in its color. */
  fills: PathData;
  label: DimensionLabel;
  /** What it measures: pixels, or degrees for an angle. */
  value: number;
};

const sub = (a: XY, b: XY): XY => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: XY, k: number): XY => ({ x: a.x * k, y: a.y * k });
const dot = (a: XY, b: XY) => a.x * b.x + a.y * b.y;
const len = (a: XY) => Math.hypot(a.x, a.y);
const unit = (a: XY): XY => {
  const l = len(a);
  return l > 1e-9 ? { x: a.x / l, y: a.y / l } : { x: 1, y: 0 };
};
/** To the left of `u` as the picture shows it (y down): up for a line going right. */
const left = (u: XY): XY => ({ x: u.y, y: -u.x });
const turn = (u: XY, angle: number): XY => ({
  x: u.x * Math.cos(angle) - u.y * Math.sin(angle),
  y: u.x * Math.sin(angle) + u.y * Math.cos(angle),
});

const startOf = (s: Segment): XY => ({ x: s.x1, y: s.y1 });
const endOf = (s: Segment): XY => ({ x: s.x2, y: s.y2 });

const open = (...points: XY[]) => ({ closed: false, points });
const closed = (...points: XY[]) => ({ closed: true, points });

/** A circle's outline, as four curves. */
function circle(c: XY, r: number) {
  const curves = arcCubics(c.x, c.y, r, r, 0, Math.PI * 2);
  const points: PathPoint[] = [{ x: c.x + r, y: c.y }];
  curves.forEach(([ax, ay, bx, by, x, y], i) => {
    points[points.length - 1].out = { x: ax, y: ay };
    if (i < curves.length - 1) points.push({ x, y, in: { x: bx, y: by } });
    else points[0].in = { x: bx, y: by };
  });
  return { closed: true, points };
}

/**
 * The marks at a line's end at `at`, the line coming in along `toward`
 * (pointing out of the line): where the line stops short of it, and the
 * strokes and fills it adds.
 */
function endMarks(
  at: XY,
  toward: XY,
  s: DimensionSettings,
  strokes: PathData,
  fills: PathData,
): XY {
  const size = s.endSize;
  const back = mul(toward, -1);
  const side = left(toward);
  switch (s.ends) {
    case 'arrow': {
      const base = add(at, mul(back, size));
      fills.push(
        closed(
          at,
          add(base, mul(side, size * 0.35)),
          add(base, mul(side, -size * 0.35)),
        ),
      );
      // The line stops inside the head, so its square end never shows past the tip.
      return add(at, mul(back, size * 0.5));
    }
    case 'open': {
      const base = add(at, mul(back, size));
      strokes.push(
        open(
          add(base, mul(side, size * 0.35)),
          at,
          add(base, mul(side, -size * 0.35)),
        ),
      );
      return at;
    }
    case 'tick': {
      const across = mul(unit(add(toward, side)), size * 0.5);
      strokes.push(open(sub(at, across), add(at, across)));
      return at;
    }
    case 'dot':
      fills.push(circle(at, size * 0.25));
      return at;
    default:
      return at;
  }
}

/** Words along a line from a to b: kept upright, hung above or below it. */
function labelAlong(a: XY, b: XY, s: DimensionSettings): DimensionLabel {
  let u = unit(sub(b, a));
  // Upright: words never read upside down.
  if (u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y > 0)) u = mul(u, -1);
  const up = left(u);
  const away = s.lineWidth / 2 + s.fontPx * 0.25 + s.fontPx / 2;
  const middle = mul(add(a, b), 0.5);
  const at = add(middle, mul(up, s.textPosition === 'below' ? -away : away));
  return { x: at.x, y: at.y, angle: Math.atan2(u.y, u.x) };
}

/** A line from p1 to p2 with its two ends. */
function dimensionLine(
  p1: XY,
  p2: XY,
  s: DimensionSettings,
  strokes: PathData,
  fills: PathData,
) {
  const u = unit(sub(p2, p1));
  const from = endMarks(p1, mul(u, -1), s, strokes, fills);
  const to = endMarks(p2, u, s, strokes, fills);
  strokes.push(open(from, to));
}

/** Where a linear dimension's line runs: its two ends, and which way is out. */
function linearFeet(s: DimensionSettings) {
  const a = startOf(s.line);
  const b = endOf(s.line);
  const along =
    s.direction === 'horizontal'
      ? { x: b.x >= a.x ? 1 : -1, y: 0 }
      : s.direction === 'vertical'
        ? { x: 0, y: b.y >= a.y ? 1 : -1 }
        : unit(sub(b, a));
  const n = left(along);
  // The line runs at `offset` past the outer of the two points.
  const levels = [dot(a, n), dot(b, n)];
  const level =
    (s.offset >= 0 ? Math.max(...levels) : Math.min(...levels)) + s.offset;
  const p1 = add(a, mul(n, level - levels[0]));
  const p2 = add(b, mul(n, level - levels[1]));
  return { a, b, along, n, levels, level, p1, p2 };
}

function linear(s: DimensionSettings): DimensionLayout {
  const { a, b, along, n, levels, level, p1, p2 } = linearFeet(s);
  const value =
    s.direction === 'aligned'
      ? len(sub(b, a))
      : Math.abs(dot(sub(b, a), along));
  const strokes: PathData = [];
  const fills: PathData = [];
  if (s.extensions) {
    const gap = s.endSize * 0.25;
    const over = s.endSize * 0.5;
    for (const [point, foot, from] of [
      [a, p1, levels[0]],
      [b, p2, levels[1]],
    ] as const) {
      const reach = level - from;
      if (Math.abs(reach) <= gap) continue;
      const out = mul(n, Math.sign(reach));
      strokes.push(open(add(point, mul(out, gap)), add(foot, mul(out, over))));
    }
  }
  dimensionLine(p1, p2, s, strokes, fills);
  return { strokes, fills, label: labelAlong(p1, p2, s), value };
}

/** Where two lines meet; null when they run the same way. */
function meet(a: Segment, b: Segment): XY | null {
  const p = startOf(a);
  const r = sub(endOf(a), p);
  const q = startOf(b);
  const t = sub(endOf(b), q);
  const cross = r.x * t.y - r.y * t.x;
  if (Math.abs(cross) < 1e-9 * Math.max(1, len(r) * len(t))) return null;
  const k = ((q.x - p.x) * t.y - (q.y - p.y) * t.x) / cross;
  return add(p, mul(r, k));
}

/** From `vertex` toward the end of an edge farther from it. */
const outward = (vertex: XY, edge: Segment) => {
  const a = startOf(edge);
  const b = endOf(edge);
  return unit(sub(len(sub(b, vertex)) >= len(sub(a, vertex)) ? b : a, vertex));
};

/** The angle between the edges: where they meet, where it starts and how far it goes. */
function angleOf(s: DimensionSettings) {
  const vertex = meet(s.line, s.arm) ?? startOf(s.line);
  const d1 = outward(vertex, s.line);
  const d2 = outward(vertex, s.arm);
  const from = Math.atan2(d1.y, d1.x);
  let sweep = Math.atan2(d2.y, d2.x) - from;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;
  return { vertex, from, sweep };
}

function angular(s: DimensionSettings): DimensionLayout {
  const { vertex, from, sweep } = angleOf(s);
  const value = (Math.abs(sweep) * 180) / Math.PI;
  const r = Math.max(Math.abs(s.offset), s.endSize);
  const strokes: PathData = [];
  const fills: PathData = [];
  const at = (angle: number) => ({
    x: vertex.x + r * Math.cos(angle),
    y: vertex.y + r * Math.sin(angle),
  });
  // Each end points along the arc, out of it.
  const sign = Math.sign(sweep) || 1;
  const tangent = (angle: number, out: number) =>
    mul(
      turn({ x: Math.cos(angle), y: Math.sin(angle) }, (sign * Math.PI) / 2),
      out,
    );
  const end = from + sweep;
  // The arc is drawn between where the ends leave it (the heads stand off along their tangents).
  const trimmed = (point: XY, angle: number) => {
    const back = len(sub(point, at(angle)));
    return Math.min(back / r, Math.abs(sweep) / 2);
  };
  const p1 = endMarks(at(from), tangent(from, -1), s, strokes, fills);
  const p2 = endMarks(at(end), tangent(end, 1), s, strokes, fills);
  const a = from + sign * trimmed(p1, from);
  const b = end - sign * trimmed(p2, end);
  const curves = arcCubics(vertex.x, vertex.y, r, r, a, b - a);
  const points: PathPoint[] = [at(a)];
  for (const [ax, ay, bx, by, x, y] of curves) {
    points[points.length - 1].out = { x: ax, y: ay };
    points.push({ x, y, in: { x: bx, y: by } });
  }
  strokes.push({ closed: false, points });
  const middle = from + sweep / 2;
  // Level words, clear of the arc by half their extent that way.
  const half =
    (Math.abs(Math.cos(middle)) * (s.textWidth ?? s.fontPx)) / 2 +
    (Math.abs(Math.sin(middle)) * s.fontPx) / 2;
  const away = s.lineWidth / 2 + s.fontPx * 0.25 + half;
  const label = at(middle);
  const out = s.textPosition === 'below' ? -away : away;
  return {
    strokes,
    fills,
    label: {
      x: label.x + Math.cos(middle) * out,
      y: label.y + Math.sin(middle) * out,
      angle: 0,
    },
    value,
  };
}

function radial(s: DimensionSettings): DimensionLayout {
  const c = startOf(s.line);
  const e = endOf(s.line);
  const r = len(sub(e, c));
  const strokes: PathData = [];
  const fills: PathData = [];
  if (s.measure === 'diameter') {
    const far = sub(c, sub(e, c));
    dimensionLine(far, e, s, strokes, fills);
    return { strokes, fills, label: labelAlong(far, e, s), value: r * 2 };
  }
  const u = unit(sub(e, c));
  const to = endMarks(e, u, s, strokes, fills);
  strokes.push(open(c, to));
  return { strokes, fills, label: labelAlong(c, e, s), value: r };
}

/**
 * Where a hand takes a dimension's line to pull it farther out or nearer:
 * its middle; null for a radius, which lies where it is measured.
 */
export function dimensionGrip(s: DimensionSettings): XY | null {
  if (s.kind === 'linear') {
    const { p1, p2 } = linearFeet(s);
    return mul(add(p1, p2), 0.5);
  }
  if (s.kind === 'radial') return null;
  const { vertex, from, sweep } = angleOf(s);
  const r = Math.max(Math.abs(s.offset), s.endSize);
  const middle = from + sweep / 2;
  return add(vertex, mul({ x: Math.cos(middle), y: Math.sin(middle) }, r));
}

/** How far out (`offset`) a dimension's line is when it is pulled to a place. */
export function offsetTo(s: DimensionSettings, at: XY): number {
  if (s.kind === 'angular') return len(sub(at, angleOf(s).vertex));
  const { n, levels } = linearFeet(s);
  const level = dot(at, n);
  const [near, far] = [Math.min(...levels), Math.max(...levels)];
  // To the side it is on; between the two places, on the nearer one.
  return level >= (near + far) / 2
    ? Math.max(0, level - far)
    : Math.min(0, level - near);
}

/** A dimension's lines, ends and where its words go. */
export function dimensionLayout(s: DimensionSettings): DimensionLayout {
  return s.kind === 'angular'
    ? angular(s)
    : s.kind === 'radial'
      ? radial(s)
      : linear(s);
}

export type DimensionFormat = {
  kind: DimensionKind;
  /** Units it is written in (an angle is in degrees). */
  unit: DimensionUnit;
  ppi: number;
  /** Decimals. */
  precision: number;
  /** Real units for each one drawn: a plan at 1:100 is 100. */
  scale: number;
  showUnit: boolean;
  prefix: string;
  suffix: string;
};

/** What a dimension writes: its value in its units, `pixels` (degrees for an angle) measured. */
export function formatDimension(value: number, f: DimensionFormat): string {
  const angle = f.kind === 'angular';
  const amount = angle ? value : pixelsIn(value, f.unit, f.ppi) * f.scale;
  const digits = Math.max(0, Math.min(4, Math.round(f.precision)));
  let text = amount.toFixed(digits);
  // No "-0" for a value that rounds to nothing.
  if (/^-0(\.0*)?$/.test(text)) text = text.slice(1);
  const unitText = !f.showUnit ? '' : angle ? '°' : ` ${f.unit}`;
  return `${f.prefix}${text}${unitText}${f.suffix}`;
}
