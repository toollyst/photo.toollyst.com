import type { PathData, PathXY } from '../../src/core/path/vector-path';

/*
 * Measuring outlines without paper.js, for the vector accuracy corpus
 * (docs/high-bit-pipeline.md §4 G10): exact signed areas on the curves
 * (Green's theorem, Gauss–Legendre exact for cubics), areas filled by
 * either rule on fine scanlines, the winding at a point, and the area
 * within a distance of a polyline (a round offset's or stroke's truth),
 * row by row and exact along each row.
 */

type XY = PathXY;
type Cubic = [XY, XY, XY, XY];

/** Each subpath's segments as cubics (a straight one with its ends as handles). */
export function cubicsOf(path: PathData): Cubic[][] {
  return path.map(({ points, closed }) => {
    const count = closed ? points.length : points.length - 1;
    return Array.from({ length: Math.max(count, 0) }, (_, index) => {
      const from = points[index];
      const to = points[(index + 1) % points.length];
      return [from, from.out ?? from, to.in ?? to, to] as Cubic;
    });
  });
}

function pointOn([a, b, c, d]: Cubic, t: number): XY {
  const u = 1 - t;
  const k0 = u * u * u;
  const k1 = 3 * u * u * t;
  const k2 = 3 * u * t * t;
  const k3 = t * t * t;
  return {
    x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x,
    y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y,
  };
}

function slopeOn([a, b, c, d]: Cubic, t: number): XY {
  const u = 1 - t;
  return {
    x:
      3 * (u * u * (b.x - a.x) + 2 * u * t * (c.x - b.x) + t * t * (d.x - c.x)),
    y:
      3 * (u * u * (b.y - a.y) + 2 * u * t * (c.y - b.y) + t * t * (d.y - c.y)),
  };
}

// x·y′ − y·x′ on a cubic is degree 5: three Gauss–Legendre points are exact.
const GAUSS = [
  { t: 0.5 - Math.sqrt(3 / 5) / 2, w: 5 / 18 },
  { t: 0.5, w: 8 / 18 },
  { t: 0.5 + Math.sqrt(3 / 5) / 2, w: 5 / 18 },
];

/** A subpath's signed area on its curves (closed as filled): positive clockwise on screen (y down). */
export function subpathArea(curves: Cubic[]): number {
  let sum = 0;
  for (const curve of curves) {
    // Relative to the curve's start, so big coordinates keep their digits.
    const o = curve[0];
    const moved = curve.map((p) => ({ x: p.x - o.x, y: p.y - o.y })) as Cubic;
    for (const { t, w } of GAUSS) {
      const p = pointOn(moved, t);
      const v = slopeOn(moved, t);
      sum += w * (p.x * v.y - p.y * v.x);
    }
    // The shift's own term: o × (end − start).
    const d = { x: curve[3].x - o.x, y: curve[3].y - o.y };
    sum += o.x * d.y - o.y * d.x;
  }
  return sum / 2;
}

/** Each subpath as a polygon, every curve cut into `steps` pieces. */
export function polygonsOf(path: PathData, steps = 128): XY[][] {
  return cubicsOf(path).map((curves, index) => {
    const ring = curves.flatMap((curve) => {
      const [a, b, c, d] = curve;
      if (b.x === a.x && b.y === a.y && c.x === d.x && c.y === d.y) return [a];
      return Array.from({ length: steps }, (_, i) => pointOn(curve, i / steps));
    });
    // An open one ends where its last curve does.
    const last = curves[curves.length - 1];
    if (!path[index].closed && last) ring.push(last[3]);
    return ring;
  });
}

/** The winding number of the polygons around a point. */
export function windingAt(rings: XY[][], { x, y }: XY): number {
  let winding = 0;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j];
      const b = ring[i];
      if (a.y <= y) {
        if (b.y > y && (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y) > 0)
          winding++;
      } else if (
        b.y <= y &&
        (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y) < 0
      ) {
        winding--;
      }
    }
  }
  return winding;
}

export type Rule = 'nonzero' | 'evenodd';

const fills = (winding: number, rule: Rule) =>
  rule === 'nonzero' ? winding !== 0 : winding % 2 !== 0;

/** Whether a point is filled by the path under the rule. */
export const filledAt = (path: PathData, at: XY, rule: Rule = 'nonzero') =>
  fills(windingAt(polygonsOf(path), at), rule);

type Span = [number, number];

/**
 * Where a row at `y` is filled by the polygons, as sorted spans. Asked from
 * the top down, so that a row looks at the edges that cross it alone.
 */
function rowsOf(rings: XY[][], rule: Rule): (y: number) => Span[] {
  const edges: { a: XY; b: XY; top: number; bottom: number }[] = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = [ring[j], ring[i]];
      const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      if (top < bottom) edges.push({ a, b, top, bottom });
    }
  }
  edges.sort((p, q) => p.top - q.top);
  let next = 0;
  let crossed: typeof edges = [];
  return (y) => {
    while (next < edges.length && edges[next].top <= y) {
      crossed.push(edges[next++]);
    }
    crossed = crossed.filter(({ bottom }) => bottom > y);
    const hits = crossed.map(({ a, b }) => ({
      x: a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y),
      dir: b.y > a.y ? 1 : -1,
    }));
    hits.sort((p, q) => p.x - q.x);
    const spans: Span[] = [];
    let winding = 0;
    for (const { x, dir } of hits) {
      const was = fills(winding, rule);
      winding += dir;
      const now = fills(winding, rule);
      if (!was && now) spans.push([x, x]);
      if (was && !now) spans[spans.length - 1][1] = x;
    }
    return spans;
  };
}

const spanLength = (spans: Span[]) =>
  spans.reduce((sum, [a, b]) => sum + (b - a), 0);

/** The vertical extent of a set of polygons. */
function heightOf(rings: XY[][]) {
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const ring of rings) {
    for (const p of ring) {
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
  }
  return { top, bottom };
}

/**
 * The area the path fills under `rule`, on `rows` scanlines over its
 * height (exact along each row, the midpoint rule across them).
 */
export function filledArea(path: PathData, rule: Rule, rows = 4000): number {
  const rings = polygonsOf(path);
  const { top, bottom } = heightOf(rings);
  if (!(bottom > top)) return 0;
  const h = (bottom - top) / rows;
  const spansAt = rowsOf(rings, rule);
  let sum = 0;
  for (let r = 0; r < rows; r++) {
    sum += spanLength(spansAt(top + (r + 0.5) * h));
  }
  return sum * h;
}

/** Spans made one where they overlap. */
function union(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const out: Span[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else out.push([...span] as Span);
  }
  return out;
}

/** `a` less `b`, both sorted and apart. */
function minus(a: Span[], b: Span[]): Span[] {
  const out: Span[] = [];
  for (const [from, to] of a) {
    let start = from;
    for (const [cutFrom, cutTo] of b) {
      if (cutTo <= start || cutFrom >= to) continue;
      if (cutFrom > start) out.push([start, cutFrom]);
      start = Math.max(start, cutTo);
    }
    if (start < to) out.push([start, to]);
  }
  return out;
}

/** Where the row `y` crosses the capsule `d` around segment a–b (convex: one span). */
function capsuleSpan(a: XY, b: XY, d: number, y: number): Span | null {
  const parts: Span[] = [];
  for (const end of [a, b]) {
    const dy = y - end.y;
    if (Math.abs(dy) <= d) {
      const half = Math.sqrt(d * d - dy * dy);
      parts.push([end.x - half, end.x + half]);
    }
  }
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length > 0) {
    const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
    const n = { x: -u.y, y: u.x };
    // s = (p − a)·u in [0, L], t = (p − a)·n in [−d, d], both linear in x.
    let lo = Number.NEGATIVE_INFINITY;
    let hi = Number.POSITIVE_INFINITY;
    const slab = (k: number, c: number, min: number, max: number) => {
      // k·x + c within [min, max]
      if (Math.abs(k) < 1e-15) {
        if (c < min || c > max) hi = lo - 1;
        return;
      }
      const x1 = (min - c) / k;
      const x2 = (max - c) / k;
      lo = Math.max(lo, Math.min(x1, x2));
      hi = Math.min(hi, Math.max(x1, x2));
    };
    slab(u.x, -a.x * u.x + (y - a.y) * u.y, 0, length);
    slab(n.x, -a.x * n.x + (y - a.y) * n.y, -d, d);
    if (hi >= lo) parts.push([lo, hi]);
  }
  if (!parts.length) return null;
  return [
    Math.min(...parts.map((p) => p[0])),
    Math.max(...parts.map((p) => p[1])),
  ];
}

/**
 * The truth for round offsets and round strokes: the area within `d` of the
 * polylines (`lines`, each open or closed), joined to (`grow`) or taken from
 * (`shrink`) what `fill` covers under `rule`, or alone (`band`).
 */
export function distanceArea(
  lines: { points: XY[]; closed: boolean }[],
  d: number,
  mode: 'band' | 'grow' | 'shrink',
  fill: XY[][] = [],
  rule: Rule = 'nonzero',
  rows = 4000,
): number {
  const all = [...lines.map((line) => line.points), ...fill];
  const { top, bottom } = heightOf(all);
  const from = top - d;
  const to = bottom + d;
  const h = (to - from) / rows;
  const segments: [XY, XY][] = lines.flatMap(({ points, closed }) => {
    const count = closed ? points.length : points.length - 1;
    return Array.from(
      { length: count },
      (_, i) => [points[i], points[(i + 1) % points.length]] as [XY, XY],
    );
  });
  const insideAt = rowsOf(fill, rule);
  let sum = 0;
  for (let r = 0; r < rows; r++) {
    const y = from + (r + 0.5) * h;
    const near = union(
      segments.flatMap(([a, b]) => {
        const span = capsuleSpan(a, b, d, y);
        return span ? [span] : [];
      }),
    );
    const inside = fill.length ? insideAt(y) : [];
    const row =
      mode === 'band'
        ? near
        : mode === 'grow'
          ? union([...near, ...inside])
          : minus(inside, near);
    sum += spanLength(row);
  }
  return sum * h;
}

/**
 * How deep each subpath sits: how many of the others hold it, by most of
 * the points along it (a point on a shared edge may count either way).
 */
function depths(rings: XY[][]): number[] {
  return rings.map((ring, i) => {
    const step = Math.max(1, Math.floor(ring.length / 31));
    const samples = ring.filter((_, k) => k % step === 0);
    return rings.reduce((depth, other, j) => {
      if (j === i) return depth;
      const held = samples.filter((p) => windingAt([other], p) !== 0).length;
      return held * 2 > samples.length ? depth + 1 : depth;
    }, 0);
  });
}

/** All a result is: its areas, its parts, whether every number is a number. */
export type Measured = {
  /**
   * The area on the curves, exact: outsides (even depth) add, holes (odd
   * depth) take away, whichever way each winds.
   */
  area: number;
  nonzero: number;
  evenodd: number;
  /** Subpaths no other holds, or held by an even number (islands in holes). */
  outsides: number;
  /** Subpaths inside an odd number of others. */
  holes: number;
  /** Outsides winding against the biggest, or holes winding with it. */
  misoriented: number;
  points: number;
  /** Subpaths with next to no area of their own (junk). */
  slivers: number;
  finite: boolean;
};

export function measure(path: PathData, rows = 4000): Measured {
  const finite = path.every(({ points }) =>
    points.every((p) =>
      [p, p.in, p.out].every(
        (q) => !q || (Number.isFinite(q.x) && Number.isFinite(q.y)),
      ),
    ),
  );
  const areas = cubicsOf(path).map(subpathArea);
  const deep = finite ? depths(polygonsOf(path, 16)) : areas.map(() => 0);
  const biggest = areas.reduce(
    (a, b) => (Math.abs(b) > Math.abs(a) ? b : a),
    0,
  );
  const total = areas.reduce((a, b) => a + Math.abs(b), 0);
  const isHole = (i: number) => deep[i] % 2 === 1;
  return {
    area: areas.reduce(
      (sum, a, i) => sum + (isHole(i) ? -Math.abs(a) : Math.abs(a)),
      0,
    ),
    nonzero: finite ? filledArea(path, 'nonzero', rows) : Number.NaN,
    evenodd: finite ? filledArea(path, 'evenodd', rows) : Number.NaN,
    outsides: areas.filter((_, i) => !isHole(i)).length,
    holes: areas.filter((_, i) => isHole(i)).length,
    misoriented: areas.filter(
      (a, i) => (Math.sign(a) === Math.sign(biggest)) === isHole(i),
    ).length,
    points: path.reduce((sum, { points }) => sum + points.length, 0),
    slivers: areas.filter((a) => Math.abs(a) <= total * 1e-9).length,
    finite,
  };
}
