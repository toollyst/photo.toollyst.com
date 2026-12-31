import { followsSwatch } from '../paint/paint-geometry';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Illustrator's Live Paint as a pure function: paths, open or closed, cut
 * the plane into faces (the regions any of them close off, where they
 * cross too) and edges (the lines between crossings). A face is filled by
 * a color kept at a point inside it, an edge stroked by one kept at a point
 * on it, so when the paths move, what is painted stays with the face or
 * edge that still holds its point.
 *
 * The faces are found on the curves themselves: crossings are found on a
 * fine polyline and made exact on the curves (Newton), the curves cut
 * there (de Casteljau), and the faces walked round the planar graph they
 * make. What comes out is curves again, so a face fills exactly what its
 * paths bound, on the canvas and in a vector file alike. Units are any one
 * set, the same both ways (best: equal along x and y); tolerances follow
 * the drawing's size, so a drawing scaled finds the same faces.
 */

/** A color kept at a point: a face's fill, or an edge's stroke and its width. */
export type LivePaintMark = {
  x: number;
  y: number;
  color: string;
  /** An edge's width (the layer's units); 0 hides it. Left out: the layer's own. */
  width?: number;
  /** The global swatch its color follows. */
  swatch?: string;
  /**
   * A face filled with more than its color: a gradient or a pattern, by a
   * shape's fill values (`fillStyle` and what that uses) but `fill`, which
   * is the color. It runs across the face's own box.
   */
  fill?: Record<string, unknown>;
};

/** What of a face's fill is kept: a shape's fill values, each as those are (`schema` makes them valid). */
export type FaceFillReader = (
  given: Record<string, unknown>,
) => Record<string, unknown> | null;

/**
 * Gap Options' sizes, in % of the picture's shorter side: how far apart
 * the ends of paths may be and still close a face (Illustrator's 3, 6 and
 * 12 points on a letter page).
 */
export const LIVE_PAINT_GAPS = {
  none: 0,
  small: 0.5,
  medium: 1,
  large: 2,
} as const;

export type LivePaintGap = keyof typeof LIVE_PAINT_GAPS;

/** The widest gap a Live Paint closes, in % of the picture's shorter side. */
export const MAX_LIVE_PAINT_GAP = 5;

const HEX = /^#[0-9a-f]{6}$/i;
const round5 = (n: number) => Math.round(n * 100000) / 100000;

/** Stored or given colors at points, made valid; `edges` keeps their widths. */
export function normalizeLivePaints(
  value: unknown,
  edges: boolean,
  readFill?: FaceFillReader,
): LivePaintMark[] {
  if (!Array.isArray(value)) return [];
  const out: LivePaintMark[] = [];
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue;
    const { x, y, color, width, swatch, fill } = raw as Record<string, unknown>;
    if (typeof x !== 'number' || !Number.isFinite(x)) continue;
    if (typeof y !== 'number' || !Number.isFinite(y)) continue;
    if (typeof color !== 'string' || !HEX.test(color)) continue;
    const keep = (n: number) => round5(Math.min(4, Math.max(-3, n)));
    const mark: LivePaintMark = {
      x: keep(x),
      y: keep(y),
      color,
      ...followsSwatch(swatch),
    };
    if (edges && typeof width === 'number' && Number.isFinite(width)) {
      // As a crop leaves it: more than any it is given.
      mark.width = Math.round(Math.max(0, width) * 1e6) / 1e6;
    }
    if (!edges && readFill && typeof fill === 'object' && fill !== null) {
      const kept = readFill(fill as Record<string, unknown>);
      if (kept) mark.fill = kept;
    }
    out.push(mark);
  }
  return out;
}

/* ---------- curves ---------- */

type XY = PathXY;
type Cubic = readonly [XY, XY, XY, XY];

const lerp = (a: XY, b: XY, t: number): XY => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

function pointAt([p0, p1, p2, p3]: Cubic, t: number): XY {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

function slopeAt([p0, p1, p2, p3]: Cubic, t: number): XY {
  const u = 1 - t;
  const a = 3 * u * u;
  const b = 6 * u * t;
  const c = 3 * t * t;
  return {
    x: a * (p1.x - p0.x) + b * (p2.x - p1.x) + c * (p3.x - p2.x),
    y: a * (p1.y - p0.y) + b * (p2.y - p1.y) + c * (p3.y - p2.y),
  };
}

function bendAt([p0, p1, p2, p3]: Cubic, t: number): XY {
  const u = 1 - t;
  return {
    x: 6 * u * (p2.x - 2 * p1.x + p0.x) + 6 * t * (p3.x - 2 * p2.x + p1.x),
    y: 6 * u * (p2.y - 2 * p1.y + p0.y) + 6 * t * (p3.y - 2 * p2.y + p1.y),
  };
}

/** The curve cut at `t`: before and after (de Casteljau). */
function cutAt(c: Cubic, t: number): [Cubic, Cubic] {
  const a = lerp(c[0], c[1], t);
  const b = lerp(c[1], c[2], t);
  const d = lerp(c[2], c[3], t);
  const e = lerp(a, b, t);
  const f = lerp(b, d, t);
  const g = lerp(e, f, t);
  return [
    [c[0], a, e, g],
    [g, f, d, c[3]],
  ];
}

/** The part of a curve from `t0` to `t1`. */
function partOf(c: Cubic, t0: number, t1: number): Cubic {
  const head = t1 < 1 ? cutAt(c, t1)[0] : c;
  return t0 > 0 ? cutAt(head, t0 / t1)[1] : head;
}

const reversed = (c: Cubic): Cubic => [c[3], c[2], c[1], c[0]];

/** A straight line as a curve, its handles a third of the way along: even in `t`. */
const lineCubic = (a: XY, b: XY): Cubic => [
  a,
  lerp(a, b, 1 / 3),
  lerp(a, b, 2 / 3),
  b,
];

/* ---------- segments ---------- */

type Box = { x0: number; y0: number; x1: number; y1: number };

type Segment = {
  c: Cubic;
  line: boolean;
  /** The subpath it is part of; -1 for a gap closed. */
  subpath: number;
  /** A fine polyline along it, with the `t` of each point. */
  poly: XY[];
  ts: number[];
  box: Box;
  /** Each step of the polyline's box. */
  steps: Box[];
};

const boxOf = (points: readonly XY[]): Box => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
};

const meets = (a: Box, b: Box, pad: number) =>
  a.x0 <= b.x1 + pad &&
  b.x0 <= a.x1 + pad &&
  a.y0 <= b.y1 + pad &&
  b.y0 <= a.y1 + pad;

const reach = (c: Cubic) =>
  dist(c[0], c[1]) + dist(c[1], c[2]) + dist(c[2], c[3]);

function segment(
  c: Cubic,
  line: boolean,
  subpath: number,
  step: number,
): Segment {
  const n = line ? 1 : Math.min(64, Math.max(12, Math.ceil(reach(c) / step)));
  const ts = Array.from({ length: n + 1 }, (_, i) => i / n);
  const poly = ts.map((t) => pointAt(c, t));
  return {
    c,
    line,
    subpath,
    poly,
    ts,
    box: boxOf(poly),
    steps: poly.slice(1).map((point, i) => boxOf([poly[i], point])),
  };
}

/** Every curve and line of the path, with its subpath. */
function segmentsOf(path: PathData, step: number, near: number): Segment[] {
  const out: Segment[] = [];
  path.forEach(({ closed, points }, subpath) => {
    if (points.length < 2) return;
    const count = closed ? points.length : points.length - 1;
    for (let i = 0; i < count; i++) {
      const from = points[i];
      const to = points[(i + 1) % points.length];
      const curved = !!(from.out || to.in);
      const c: Cubic = curved
        ? [
            { x: from.x, y: from.y },
            from.out ?? from,
            to.in ?? to,
            { x: to.x, y: to.y },
          ]
        : lineCubic(from, to);
      if (reach(c) <= near) continue;
      out.push(segment(c, !curved, subpath, step));
    }
  });
  return out;
}

/* ---------- where curves meet ---------- */

const cross = (a: XY, b: XY) => a.x * b.y - a.y * b.x;

/** Where two straight pieces cross: their parameters, or null (parallel, apart). */
function crossing(a0: XY, a1: XY, b0: XY, b1: XY): [number, number] | null {
  const r = { x: a1.x - a0.x, y: a1.y - a0.y };
  const s = { x: b1.x - b0.x, y: b1.y - b0.y };
  const den = cross(r, s);
  if (Math.abs(den) <= 1e-12 * Math.hypot(r.x, r.y) * Math.hypot(s.x, s.y)) {
    return null;
  }
  const q = { x: b0.x - a0.x, y: b0.y - a0.y };
  const u = cross(q, s) / den;
  const v = cross(q, r) / den;
  const e = 1e-9;
  if (u < -e || u > 1 + e || v < -e || v > 1 + e) return null;
  return [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))];
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Two curves' crossing near `t1`, `t2`, made exact (Newton); the guess when it won't settle. */
function refine(
  a: Cubic,
  b: Cubic,
  t1: number,
  t2: number,
  near: number,
): [number, number] {
  let s = t1;
  let u = t2;
  for (let i = 0; i < 12; i++) {
    const pa = pointAt(a, s);
    const pb = pointAt(b, u);
    const fx = pa.x - pb.x;
    const fy = pa.y - pb.y;
    if (Math.hypot(fx, fy) < near * 1e-4) return [s, u];
    const da = slopeAt(a, s);
    const db = slopeAt(b, u);
    // J = [da, -db]; solve J · (ds, du) = -F.
    const det = da.x * -db.y - -db.x * da.y;
    if (Math.abs(det) < 1e-18) break;
    const ds = (-fx * -db.y - -db.x * -fy) / det;
    const du = (da.x * -fy - -fx * da.y) / det;
    const ns = clamp01(s + ds);
    const nu = clamp01(u + du);
    if (Math.abs(ns - s) < 1e-15 && Math.abs(nu - u) < 1e-15) break;
    s = ns;
    u = nu;
  }
  const pa = pointAt(a, s);
  const pb = pointAt(b, u);
  return dist(pa, pb) < near ? [s, u] : [t1, t2];
}

/** The point of a segment nearest `p`: its `t` and how far. */
function nearestOn(seg: Segment, p: XY): { t: number; d: number } {
  let best = { t: 0, d: Infinity };
  for (let i = 0; i + 1 < seg.poly.length; i++) {
    const a = seg.poly[i];
    const b = seg.poly[i + 1];
    const ab = { x: b.x - a.x, y: b.y - a.y };
    const len = ab.x * ab.x + ab.y * ab.y;
    const k = len
      ? clamp01(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / len)
      : 0;
    const d = dist(p, lerp(a, b, k));
    if (d < best.d) {
      best = { t: seg.ts[i] + (seg.ts[i + 1] - seg.ts[i]) * k, d };
    }
  }
  if (seg.line) return best;
  let t = best.t;
  for (let i = 0; i < 10; i++) {
    const at = pointAt(seg.c, t);
    const d1 = slopeAt(seg.c, t);
    const d2 = bendAt(seg.c, t);
    const f = (at.x - p.x) * d1.x + (at.y - p.y) * d1.y;
    const g =
      d1.x * d1.x + d1.y * d1.y + (at.x - p.x) * d2.x + (at.y - p.y) * d2.y;
    if (Math.abs(g) < 1e-18) break;
    const next = clamp01(t - f / g);
    if (Math.abs(next - t) < 1e-14) break;
    t = next;
  }
  const d = dist(p, pointAt(seg.c, t));
  return d <= best.d ? { t, d } : best;
}

/* ---------- the graph ---------- */

type Piece = {
  c: Cubic;
  line: boolean;
  from: number;
  to: number;
  subpath: number;
  gap: boolean;
  poly: XY[];
};

type Arranged = { nodes: XY[]; pieces: Piece[] };

/** The segments cut where they meet, as pieces between nodes. */
function arrange(segs: Segment[], near: number): Arranged {
  const cuts = segs.map(() => [0, 1]);
  for (let i = 0; i < segs.length; i++) {
    const a = segs[i];
    for (let j = i; j < segs.length; j++) {
      const b = segs[j];
      if (!meets(a.box, b.box, near)) continue;
      const same = i === j;
      if (same && a.line) continue;
      for (let p = 0; p + 1 < a.poly.length; p++) {
        const pa = a.steps[p];
        if (!meets(pa, b.box, near)) continue;
        for (let q = same ? p + 2 : 0; q + 1 < b.poly.length; q++) {
          if (!meets(pa, b.steps[q], near)) continue;
          const hit = crossing(
            a.poly[p],
            a.poly[p + 1],
            b.poly[q],
            b.poly[q + 1],
          );
          if (!hit) continue;
          const t1 = a.ts[p] + (a.ts[p + 1] - a.ts[p]) * hit[0];
          const t2 = b.ts[q] + (b.ts[q + 1] - b.ts[q]) * hit[1];
          const [s, u] =
            a.line && b.line ? [t1, t2] : refine(a.c, b.c, t1, t2, near);
          cuts[i].push(s);
          cuts[j].push(u);
        }
      }
      if (same) continue;
      // An end on the other's line (a T, or lines over each other).
      for (const [from, onto, k] of [
        [a, b, j],
        [b, a, i],
      ] as const) {
        for (const end of [from.c[0], from.c[3]]) {
          if (!meets(boxOf([end]), onto.box, near)) continue;
          const { t, d } = nearestOn(onto, end);
          if (d < near) cuts[k].push(t);
        }
      }
    }
  }

  // Nodes: points closer than `near` are one.
  const nodes: XY[] = [];
  const cells = new Map<string, number[]>();
  const cell = near * 2;
  const nodeAt = (p: XY): number => {
    const cx = Math.floor(p.x / cell);
    const cy = Math.floor(p.y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const n of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
          if (dist(nodes[n], p) < near) return n;
        }
      }
    }
    nodes.push({ x: p.x, y: p.y });
    const key = `${cx},${cy}`;
    cells.set(key, [...(cells.get(key) ?? []), nodes.length - 1]);
    return nodes.length - 1;
  };

  const pieces: Piece[] = [];
  const between = new Map<string, Piece[]>();
  segs.forEach((seg, i) => {
    const ts = [...new Set(cuts[i])].sort((x, y) => x - y);
    let start = ts[0];
    for (let k = 1; k < ts.length; k++) {
      const end = ts[k];
      if (end - start < 1e-12) continue;
      const from = nodeAt(pointAt(seg.c, start));
      const to = nodeAt(pointAt(seg.c, end));
      const part = partOf(seg.c, start, end);
      // A sliver between points that are one: the next piece takes it in.
      if (from === to && reach(part) < near * 4) continue;
      // Ends welded to their nodes.
      const c: Cubic = seg.line
        ? lineCubic(nodes[from], nodes[to])
        : [nodes[from], part[1], part[2], nodes[to]];
      const n = seg.line
        ? 1
        : Math.max(4, Math.ceil((seg.poly.length - 1) * (end - start)));
      const poly = Array.from({ length: n + 1 }, (_, m) =>
        m === 0 ? nodes[from] : m === n ? nodes[to] : pointAt(c, m / n),
      );
      start = end;
      // The same line twice (paths over each other): kept once.
      const key = from < to ? `${from},${to}` : `${to},${from}`;
      const mid = pointAt(c, 0.5);
      const twins = between.get(key) ?? [];
      if (twins.some((other) => dist(pointAt(other.c, 0.5), mid) < near * 10)) {
        continue;
      }
      const piece: Piece = {
        c,
        line: seg.line,
        from,
        to,
        subpath: seg.subpath,
        gap: seg.subpath < 0,
        poly,
      };
      twins.push(piece);
      between.set(key, twins);
      pieces.push(piece);
    }
  });
  return { nodes, pieces };
}

const lengthOf = (poly: readonly XY[]) => {
  let sum = 0;
  for (let i = 1; i < poly.length; i++) sum += dist(poly[i - 1], poly[i]);
  return sum;
};

/** How many pieces meet at each node (a loop twice). */
function degrees(count: number, pieces: readonly Piece[]) {
  const deg = new Array<number>(count).fill(0);
  for (const piece of pieces) {
    deg[piece.from]++;
    deg[piece.to]++;
  }
  return deg;
}

/**
 * Straight lines that close gaps: from each loose end to the nearest line
 * within `gap` that is not just the same line running on.
 */
function gapLines(
  { nodes, pieces }: Arranged,
  gap: number,
  near: number,
): [XY, XY][] {
  const deg = degrees(nodes.length, pieces);
  const at = nodes.map(() => [] as number[]);
  pieces.forEach((piece, k) => {
    at[piece.from].push(k);
    at[piece.to].push(k);
  });
  // Each piece as a segment to measure from, once.
  const segs = pieces.map((piece) => ({
    poly: piece.poly,
    ts: piece.poly.map((_, i) => i / (piece.poly.length - 1)),
    c: piece.c,
    line: piece.line,
    subpath: piece.subpath,
    box: boxOf(piece.poly),
    steps: [],
  }));
  const lines: [XY, XY][] = [];
  nodes.forEach((end, n) => {
    if (deg[n] !== 1) return;
    // Its own line, run on through plain points: how far along each piece starts.
    const along = new Map<number, { start: number; fromEnd: boolean }>();
    let node = n;
    let k = at[n][0];
    let run = 0;
    while (k !== undefined && !along.has(k)) {
      const piece = pieces[k];
      const fromEnd = piece.from === node;
      along.set(k, { start: run, fromEnd });
      run += lengthOf(piece.poly);
      node = fromEnd ? piece.to : piece.from;
      if (deg[node] !== 2) break;
      k = at[node].find((other) => other !== k) as number;
    }
    let best: { d: number; to: XY } | null = null;
    const reach = boxOf([end]);
    pieces.forEach((piece, k2) => {
      if (piece.gap || !meets(segs[k2].box, reach, gap)) return;
      const { t, d } = nearestOn(segs[k2], end);
      if (d > gap || d < near || (best && d >= best.d)) return;
      const own = along.get(k2);
      if (own) {
        const part = own.fromEnd ? t : 1 - t;
        const there = own.start + lengthOf(piece.poly) * part;
        if (there < d * 3) return;
      }
      let to = pointAt(piece.c, t);
      // Onto an end close by, not just beside it.
      for (const m of [piece.from, piece.to]) {
        if (dist(nodes[m], to) < Math.min(gap, d) * 0.5) to = nodes[m];
      }
      best = { d, to };
    });
    const to = (best as { d: number; to: XY } | null)?.to;
    // Two ends that close one gap close it once.
    if (to && !lines.some(([a, b]) => a === to && b === end)) {
      lines.push([end, to]);
    }
  });
  return lines;
}

/** A face of a Live Paint: its outline (holes too) and a point inside it. */
export type LivePaintFace = {
  /** Its outline first, then its holes; filled nonzero (holes run the other way). */
  path: PathData;
  /** Flat outlines of the same, for finding points. */
  polygons: XY[][];
  /** What it lies in: nothing outside is in it. */
  box: Box;
  /** Its area, holes taken away. */
  area: number;
  /** A point well inside it. */
  inside: XY;
};

/** An edge of a Live Paint: a line between crossings, as a path to stroke. */
export type LivePaintEdge = {
  path: Subpath;
  poly: XY[];
  /** The input subpath its first piece came from. */
  subpath: number;
  /** A point halfway along it. */
  mid: XY;
};

export type LivePaintGraph = {
  faces: LivePaintFace[];
  edges: LivePaintEdge[];
  /** The gaps closed: from a loose end to what it was near. */
  gaps: [XY, XY][];
};

/** Pieces in turn (each maybe the other way round) as one subpath. */
function subpathOf(
  parts: readonly { piece: Piece; forward: boolean }[],
  closed: boolean,
): Subpath {
  const first = parts[0];
  const start = first.forward ? first.piece.c[0] : first.piece.c[3];
  const points: PathPoint[] = [{ x: start.x, y: start.y }];
  for (const { piece, forward } of parts) {
    const c = forward ? piece.c : reversed(piece.c);
    const last = points[points.length - 1];
    if (piece.line) points.push({ x: c[3].x, y: c[3].y });
    else {
      last.out = { x: c[1].x, y: c[1].y };
      points.push({ x: c[3].x, y: c[3].y, in: { x: c[2].x, y: c[2].y } });
    }
  }
  if (closed && points.length > 1) {
    const end = points.pop() as PathPoint;
    if (end.in) points[0].in = end.in;
  }
  return { closed, points };
}

function polyOf(parts: readonly { piece: Piece; forward: boolean }[]): XY[] {
  const out: XY[] = [];
  for (const { piece, forward } of parts) {
    const poly = forward ? piece.poly : [...piece.poly].reverse();
    out.push(...(out.length ? poly.slice(1) : poly));
  }
  return out;
}

/** Twice the signed area of a closed polygon. */
function signedArea(poly: readonly XY[]) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/** Whether `p` is inside a closed polygon (even-odd). */
function within(poly: readonly XY[], p: XY) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** A point well inside polygons filled even-odd: the middle of the widest run across. */
function insideOf(polys: readonly XY[][]): XY {
  const box = boxOf(polys[0]);
  let best = {
    width: -1,
    at: { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 },
  };
  for (const share of [0.5, 0.35, 0.65, 0.2, 0.8, 0.42, 0.58, 0.1, 0.9]) {
    const y = box.y0 + (box.y1 - box.y0) * share;
    const xs: number[] = [];
    for (const poly of polys) {
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a.y > y !== b.y > y) {
          xs.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x);
        }
      }
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const width = xs[i + 1] - xs[i];
      if (width > best.width) {
        best = { width, at: { x: (xs[i] + xs[i + 1]) / 2, y } };
      }
    }
  }
  return best.at;
}

/** The way a piece leaves a node: its first direction, and where it heads a little on. */
function leaving(piece: Piece, forward: boolean): [number, number] {
  const c = forward ? piece.c : reversed(piece.c);
  let d = { x: c[1].x - c[0].x, y: c[1].y - c[0].y };
  if (Math.hypot(d.x, d.y) < 1e-12)
    d = { x: c[2].x - c[0].x, y: c[2].y - c[0].y };
  if (Math.hypot(d.x, d.y) < 1e-12)
    d = { x: c[3].x - c[0].x, y: c[3].y - c[0].y };
  const on = pointAt(c, 0.05);
  const fix = (a: number) => (a <= -Math.PI + 1e-9 ? Math.PI : a);
  return [
    fix(Math.atan2(d.y, d.x)),
    fix(Math.atan2(on.y - c[0].y, on.x - c[0].x)),
  ];
}

function turn(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

/** The faces the pieces close off. */
function facesOf(
  { nodes, pieces: all }: Arranged,
  near: number,
): LivePaintFace[] {
  // Lines that close nothing (loose ends, and what hangs on them) go first.
  const alive = all.map(() => true);
  const deg = degrees(nodes.length, all);
  const at = nodes.map(() => [] as number[]);
  all.forEach((piece, k) => {
    at[piece.from].push(k);
    at[piece.to].push(k);
  });
  const loose = nodes.map((_, n) => n).filter((n) => deg[n] === 1);
  while (loose.length) {
    const n = loose.pop() as number;
    if (deg[n] !== 1) continue;
    const k = at[n].find((each) => alive[each]);
    if (k === undefined) continue;
    alive[k] = false;
    const piece = all[k];
    deg[piece.from]--;
    deg[piece.to]--;
    const other = piece.from === n ? piece.to : piece.from;
    if (deg[other] === 1) loose.push(other);
  }

  // Half-edges: 2k leaves piece k's start, 2k + 1 its end.
  const out = nodes.map(() => [] as { h: number; key: [number, number] }[]);
  all.forEach((piece, k) => {
    if (!alive[k]) return;
    out[piece.from].push({ h: 2 * k, key: leaving(piece, true) });
    out[piece.to].push({ h: 2 * k + 1, key: leaving(piece, false) });
  });
  const place = new Map<number, number>();
  for (const list of out) {
    list.sort((a, b) =>
      Math.abs(a.key[0] - b.key[0]) > 1e-9
        ? a.key[0] - b.key[0]
        : turn(a.key[1], b.key[1]),
    );
    list.forEach(({ h }, i) => {
      place.set(h, i);
    });
  }
  const ends = (h: number) => {
    const piece = all[h >> 1];
    return (h & 1) === 0 ? piece.to : piece.from;
  };
  const next = (h: number) => {
    const node = ends(h);
    const list = out[node];
    const i = place.get(h ^ 1) as number;
    return list[(i - 1 + list.length) % list.length].h;
  };

  // Components, for holes.
  const root = nodes.map((_, n) => n);
  const find = (n: number): number => {
    while (root[n] !== n) {
      root[n] = root[root[n]];
      n = root[n];
    }
    return n;
  };
  all.forEach((piece, k) => {
    if (alive[k]) root[find(piece.from)] = find(piece.to);
  });

  type Cycle = {
    parts: { piece: Piece; forward: boolean }[];
    poly: XY[];
    area: number;
    group: number;
    start: XY;
  };
  const seen = new Set<number>();
  const cycles: Cycle[] = [];
  all.forEach((_, k) => {
    if (!alive[k]) return;
    for (const first of [2 * k, 2 * k + 1]) {
      if (seen.has(first)) continue;
      const parts: Cycle['parts'] = [];
      let h = first;
      let guard = all.length * 2 + 2;
      while (!seen.has(h) && guard-- > 0) {
        seen.add(h);
        parts.push({ piece: all[h >> 1], forward: (h & 1) === 0 });
        h = next(h);
      }
      const poly = polyOf(parts);
      const piece = all[first >> 1];
      cycles.push({
        parts,
        poly,
        area: signedArea(poly),
        group: find(piece.from),
        start: nodes[(first & 1) === 0 ? piece.from : piece.to],
      });
    }
  });

  const tiny = near * near;
  const bounded = cycles.filter((cycle) => cycle.area > tiny);
  const holes = new Map<Cycle, Cycle[]>(bounded.map((face) => [face, []]));
  for (const outer of cycles) {
    if (outer.area >= -tiny) continue;
    let around: Cycle | null = null;
    for (const face of bounded) {
      if (face.group === outer.group || !within(face.poly, outer.start)) {
        continue;
      }
      if (!around || face.area < around.area) around = face;
    }
    if (around) holes.get(around)?.push(outer);
  }
  return bounded.map((face) => {
    const inner = holes.get(face) ?? [];
    const polygons = [face.poly, ...inner.map((hole) => hole.poly)];
    return {
      path: [face, ...inner].map((cycle) => subpathOf(cycle.parts, true)),
      polygons,
      box: boxOf(face.poly),
      area: face.area + inner.reduce((sum, hole) => sum + hole.area, 0),
      inside: insideOf(polygons),
    };
  });
}

/** The lines between crossings: pieces run on through plain points. */
function edgesOf({ nodes, pieces: all }: Arranged): LivePaintEdge[] {
  const pieces = all.filter((piece) => !piece.gap);
  const deg = degrees(nodes.length, pieces);
  const at = nodes.map(() => [] as number[]);
  pieces.forEach((piece, k) => {
    at[piece.from].push(k);
    at[piece.to].push(k);
  });
  const used = pieces.map(() => false);
  const edges: LivePaintEdge[] = [];
  pieces.forEach((piece, k) => {
    if (used[k]) return;
    used[k] = true;
    const parts = [{ piece, forward: true }];
    // On from its end, then back from its start.
    let node = piece.to;
    while (deg[node] === 2) {
      const n = at[node].find((each) => !used[each]);
      if (n === undefined) break;
      used[n] = true;
      const forward = pieces[n].from === node;
      parts.push({ piece: pieces[n], forward });
      node = forward ? pieces[n].to : pieces[n].from;
    }
    const last = node;
    node = piece.from;
    while (deg[node] === 2 && node !== last) {
      const n = at[node].find((each) => !used[each]);
      if (n === undefined) break;
      used[n] = true;
      const forward = pieces[n].to === node;
      parts.unshift({ piece: pieces[n], forward });
      node = forward ? pieces[n].from : pieces[n].to;
    }
    const closed = node === last && deg[node] === 2;
    const poly = polyOf(parts);
    const total = lengthOf(poly);
    let mid = poly[0];
    let run = 0;
    for (let i = 1; i < poly.length; i++) {
      const step = dist(poly[i - 1], poly[i]);
      if (run + step >= total / 2) {
        mid = lerp(poly[i - 1], poly[i], step ? (total / 2 - run) / step : 0);
        break;
      }
      run += step;
    }
    edges.push({
      path: subpathOf(parts, closed),
      poly,
      subpath: parts[0].piece.subpath,
      mid,
    });
  });
  return edges;
}

/**
 * A drawing's faces and edges, as Live Paint makes them: open ends closer
 * than `gap` to another line closed off by a straight line (which bounds
 * faces but is never an edge to stroke).
 */
export function livePaintGraph(
  path: PathData,
  { gap = 0 }: { gap?: number } = {},
): LivePaintGraph {
  const points = path.flatMap((subpath) => subpath.points);
  if (!points.length) return { faces: [], edges: [], gaps: [] };
  const box = boxOf(points);
  const size = Math.max(box.x1 - box.x0, box.y1 - box.y0, 1e-9);
  const near = size * 3e-5;
  const step = size / 150;
  const segs = segmentsOf(path, step, near);
  let made = arrange(segs, near);
  let closing: [XY, XY][] = [];
  if (gap > 0) {
    closing = gapLines(made, gap, near);
    if (closing.length) {
      made = arrange(
        [
          ...segs,
          ...closing.map(([a, b]) => segment(lineCubic(a, b), true, -1, step)),
        ],
        near,
      );
    }
  }
  return { faces: facesOf(made, near), edges: edgesOf(made), gaps: closing };
}

/** The face `point` is in: the smallest whose outline holds it, not in its holes. -1: none. */
export function faceAt(graph: LivePaintGraph, point: XY): number {
  let best = -1;
  graph.faces.forEach((face, i) => {
    const { x0, y0, x1, y1 } = face.box;
    if (point.x < x0 || point.x > x1 || point.y < y0 || point.y > y1) return;
    const [outer, ...holes] = face.polygons;
    if (!within(outer, point) || holes.some((hole) => within(hole, point))) {
      return;
    }
    if (best < 0 || face.area < graph.faces[best].area) best = i;
  });
  return best;
}

/** How far `point` is from a polyline. */
function distanceTo(poly: readonly XY[], point: XY) {
  let best = Infinity;
  for (let i = 0; i + 1 < poly.length; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const ab = { x: b.x - a.x, y: b.y - a.y };
    const len = ab.x * ab.x + ab.y * ab.y;
    const k = len
      ? clamp01(((point.x - a.x) * ab.x + (point.y - a.y) * ab.y) / len)
      : 0;
    best = Math.min(best, dist(point, lerp(a, b, k)));
  }
  return poly.length === 1 ? dist(poly[0], point) : best;
}

/** The edge nearest `point`, within `reach`. -1: none that close. */
export function edgeAt(
  graph: LivePaintGraph,
  point: XY,
  reach: number,
): number {
  let best = -1;
  let nearest = reach;
  graph.edges.forEach((edge, i) => {
    const d = distanceTo(edge.poly, point);
    if (d <= nearest) {
      nearest = d;
      best = i;
    }
  });
  return best;
}

/** What each face is filled with: the last kept at a point inside it. */
export function faceMarks(
  graph: LivePaintGraph,
  fills: readonly LivePaintMark[],
): Map<number, LivePaintMark> {
  const marks = new Map<number, LivePaintMark>();
  for (const fill of fills) {
    const face = faceAt(graph, fill);
    if (face >= 0) marks.set(face, fill);
  }
  return marks;
}

/** Each face's color: the last kept at a point inside it. */
export const paintedFaces = (
  graph: LivePaintGraph,
  fills: readonly LivePaintMark[],
): Map<number, string> =>
  new Map(
    [...faceMarks(graph, fills)].map(([face, { color }]) => [face, color]),
  );

/**
 * Each edge's stroke: the last kept at a point within `reach` of it, else
 * `plain`; null for none (a width of 0).
 */
export function strokedEdges(
  graph: LivePaintGraph,
  marks: readonly LivePaintMark[],
  plain: { color: string; width: number },
  reach: number,
): ({ color: string; width: number } | null)[] {
  const strokes: ({ color: string; width: number } | null)[] = graph.edges.map(
    () => (plain.width > 0 ? plain : null),
  );
  for (const mark of marks) {
    const edge = edgeAt(graph, mark, reach);
    if (edge < 0) continue;
    const width = mark.width ?? plain.width;
    strokes[edge] = width > 0 ? { color: mark.color, width } : null;
  }
  return strokes;
}

/** Whether `point` is inside a path filled by `fillRule` (curves followed closely). */
export function pathHolds(
  path: PathData,
  point: XY,
  fillRule: 'nonzero' | 'evenodd' = 'nonzero',
): boolean {
  let winding = 0;
  let crossings = 0;
  for (const { closed: _closed, points } of path) {
    if (points.length < 2) continue;
    // Filled, every subpath closes.
    const poly: XY[] = [];
    for (let i = 0; i < points.length; i++) {
      const from = points[i];
      const to = points[(i + 1) % points.length];
      if (from.out || to.in) {
        const c: Cubic = [from, from.out ?? from, to.in ?? to, to];
        for (let k = 0; k < 24; k++) poly.push(pointAt(c, k / 24));
      } else poly.push(from);
    }
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j];
      const b = poly[i];
      if (a.y > point.y !== b.y > point.y) {
        const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
        if (point.x < x) {
          crossings++;
          winding += b.y > a.y ? 1 : -1;
        }
      }
    }
  }
  return fillRule === 'evenodd' ? crossings % 2 === 1 : winding !== 0;
}
