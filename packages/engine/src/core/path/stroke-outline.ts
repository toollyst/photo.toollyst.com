import { arcCubics } from './arcs';
import { type Cubic, segmentCount, segmentOf, splitCubic } from './path-edit';
import { MITER_LIMIT } from './stroke-style';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * A stroke as filled outlines, as Illustrator's Outline Stroke makes them:
 * each piece of the line (each dash) offset half the width to either side,
 * its corners joined (sharp up to the limit, round, beveled) and its ends
 * capped (flat, round, square), on the curves themselves (each offset curve
 * fitted with cubics to within a fraction of a pixel). The loops wind so
 * that filled nonzero they cover what the canvas strokes; where they cross
 * themselves (a tight curve's inside) paper.js tidies them up afterwards
 * (`core/path-ops`). Plain math, in pixels.
 */

/** A stroke's shape: as `VectorStroke` has it, its color aside. */
export type StrokeGeometry = {
  width: number;
  /** Dash and gap lengths, in pixels; none for a solid line. */
  dashes?: readonly number[] | null;
  /** Sharp (miter) when left out. */
  join?: 'miter' | 'round' | 'bevel';
  miterLimit?: number;
  /** Flat (butt) when left out. */
  cap?: 'butt' | 'round' | 'square';
};

type XY = PathXY;

const EPSILON = 1e-9;

const sub = (a: XY, b: XY): XY => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });
const scale = (a: XY, k: number): XY => ({ x: a.x * k, y: a.y * k });
const dot = (a: XY, b: XY) => a.x * b.x + a.y * b.y;
const cross = (a: XY, b: XY) => a.x * b.y - a.y * b.x;
const size = (a: XY) => Math.hypot(a.x, a.y);
const near = (a: XY, b: XY, tolerance = 1e-7) =>
  Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
const unit = (a: XY): XY | null => {
  const length = size(a);
  return length > EPSILON ? scale(a, 1 / length) : null;
};
/** The left of a way, a quarter turn from it. */
const left = (t: XY): XY => ({ x: -t.y, y: t.x });

/** The point at `t` along a cubic. */
function at([p0, c1, c2, p3]: Cubic, t: number): XY {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  };
}

/** Which way a cubic heads at `t`, as a unit; null for a point. */
export function heading(curve: Cubic, t: number): XY | null {
  const [p0, c1, c2, p3] = curve;
  const u = 1 - t;
  const d = add(
    add(scale(sub(c1, p0), u * u), scale(sub(c2, c1), 2 * u * t)),
    scale(sub(p3, c2), t * t),
  );
  const found = unit(d);
  if (found) return found;
  // A handle on its point: the way to the next control point instead.
  if (t <= 0) return unit(sub(c2, p0)) ?? unit(sub(p3, p0));
  if (t >= 1) return unit(sub(p3, c1)) ?? unit(sub(p3, p0));
  return heading(curve, t < 0.5 ? t + 1e-4 : t - 1e-4);
}

const isPoint = ([p0, c1, c2, p3]: Cubic) =>
  near(p0, c1) && near(p0, c2) && near(p0, p3);

/** Whether a cubic is a straight line from its start to its end. */
function isLine([p0, c1, c2, p3]: Cubic) {
  const chord = sub(p3, p0);
  const length = size(chord);
  if (length < EPSILON) return false;
  const off = (c: XY) => Math.abs(cross(chord, sub(c, p0))) / length;
  const along = (c: XY) => dot(chord, sub(c, p0)) / (length * length);
  return (
    off(c1) < 1e-7 * Math.max(1, length) &&
    off(c2) < 1e-7 * Math.max(1, length) &&
    along(c1) >= -1e-9 &&
    along(c1) <= 1 + 1e-9 &&
    along(c2) >= -1e-9 &&
    along(c2) <= 1 + 1e-9
  );
}

const line = (a: XY, b: XY): Cubic => [a, a, b, b];

/** Where a cubic's offset by `h` to its left is at `t`. */
function offsetAt(curve: Cubic, t: number, h: number): XY | null {
  const way = heading(curve, t);
  return way ? add(at(curve, t), scale(left(way), h)) : null;
}

const SAMPLES = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];

/**
 * A cubic offset by `h` to its left, as cubics within `tolerance` pixels of
 * the true offset: the ends exact, their headings kept, the handle lengths
 * fitted to points along it (least squares); split in two where that is not
 * close enough.
 */
function offsetCubic(
  curve: Cubic,
  h: number,
  tolerance: number,
  depth = 0,
): Cubic[] {
  if (isPoint(curve)) return [];
  const t0 = heading(curve, 0);
  const t1 = heading(curve, 1);
  if (!t0 || !t1) return [];
  const a = add(curve[0], scale(left(t0), h));
  const b = add(curve[3], scale(left(t1), h));
  if (isLine(curve)) return [line(a, b)];
  const targets = SAMPLES.map((t) => ({ t, q: offsetAt(curve, t, h) }));
  // B(t) = A(t) + la·u(t) + lb·v(t): solve for the handle lengths.
  let uu = 0;
  let uv = 0;
  let vv = 0;
  let ur = 0;
  let vr = 0;
  for (const { t, q } of targets) {
    if (!q) continue;
    const s = 1 - t;
    const b0 = s * s * s;
    const b1 = 3 * s * s * t;
    const b2 = 3 * s * t * t;
    const b3 = t * t * t;
    const base = add(scale(a, b0 + b1), scale(b, b2 + b3));
    const r = sub(q, base);
    const u = scale(t0, b1);
    const v = scale(t1, -b2);
    uu += dot(u, u);
    uv += dot(u, v);
    vv += dot(v, v);
    ur += dot(u, r);
    vr += dot(v, r);
  }
  const det = uu * vv - uv * uv;
  const chord = size(sub(b, a));
  let la = chord / 3;
  let lb = chord / 3;
  if (Math.abs(det) > EPSILON) {
    const x = (ur * vv - uv * vr) / det;
    const y = (uu * vr - uv * ur) / det;
    if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0) {
      la = x;
      lb = y;
    }
  }
  const fitted: Cubic = [a, add(a, scale(t0, la)), sub(b, scale(t1, lb)), b];
  const off = Math.max(
    ...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((t) => {
      const q = offsetAt(curve, t, h);
      return q ? size(sub(at(fitted, t), q)) : 0;
    }),
  );
  if (off <= tolerance || depth >= 8) return [fitted];
  const [first, second] = splitCubic(curve, 0.5);
  return [
    ...offsetCubic(first, h, tolerance, depth + 1),
    ...offsetCubic(second, h, tolerance, depth + 1),
  ];
}

/** The arc around `centre` from `from` turning `sweep` radians, `r` out. */
function arc(centre: XY, r: number, from: XY, sweep: number): Cubic[] {
  const start = Math.atan2(from.y, from.x);
  return arcCubics(centre.x, centre.y, r, r, start, sweep).map(
    ([c1x, c1y, c2x, c2y, x, y], index, all) => {
      const begin =
        index === 0
          ? add(centre, scale(from, r))
          : { x: all[index - 1][4], y: all[index - 1][5] };
      return [begin, { x: c1x, y: c1y }, { x: c2x, y: c2y }, { x, y }];
    },
  );
}

/**
 * The corner on a side's way from heading `t0` into heading `t1` at
 * `pivot`, `h` out to the left: on the outside of the turn as the join
 * says; on the inside through the pivot, which the nonzero fill covers.
 */
function joint(
  pivot: XY,
  t0: XY,
  t1: XY,
  h: number,
  style: StrokeGeometry,
): Cubic[] {
  const n0 = left(t0);
  const n1 = left(t1);
  const a = add(pivot, scale(n0, h));
  const b = add(pivot, scale(n1, h));
  if (near(a, b, 1e-9 * Math.max(1, h))) return [];
  const turn = cross(t0, t1);
  if (turn > 0 || (Math.abs(turn) < 1e-12 && dot(t0, t1) > 0)) {
    // The inside of the turn (or straight on).
    return [line(a, pivot), line(pivot, b)];
  }
  const join = style.join ?? 'miter';
  if (join === 'round') {
    // Turning straight back, n1 is −n0 and either way round is half a
    // turn: the outside is ahead, round through t0.
    const sweep =
      Math.abs(turn) < 1e-12
        ? Math.PI * Math.sign(cross(n0, t0))
        : Math.atan2(cross(n0, n1), dot(n0, n1));
    return arc(pivot, h, n0, sweep);
  }
  if (join === 'miter') {
    const half = unit(add(n0, n1));
    const cos = half ? dot(half, n0) : 0;
    // Its length over the width: 1 / sin of half the inside angle.
    if (half && cos > EPSILON && 1 / cos <= (style.miterLimit ?? MITER_LIMIT)) {
      const tip = add(pivot, scale(half, h / cos));
      return [line(a, tip), line(tip, b)];
    }
  }
  return [line(a, b)];
}

/** An end at `pivot` heading `t`, from the left side round to the right. */
function cap(pivot: XY, t: XY, h: number, style: StrokeGeometry): Cubic[] {
  const n = left(t);
  const a = add(pivot, scale(n, h));
  const b = sub(pivot, scale(n, h));
  if (style.cap === 'round') return arc(pivot, h, n, -Math.PI);
  if (style.cap === 'square') {
    const out = scale(t, h);
    return [
      line(a, add(a, out)),
      line(add(a, out), add(b, out)),
      line(add(b, out), b),
    ];
  }
  return [line(a, b)];
}

/** A run of curves the other way round. */
const reversed = (curves: readonly Cubic[]): Cubic[] =>
  [...curves].reverse().map(([p0, c1, c2, p3]) => [p3, c2, c1, p0]);

/**
 * One side of a run of curves, `h` to its left: each curve offset, the
 * corners between them joined (and between the last and first, closed).
 */
function side(
  curves: readonly Cubic[],
  closed: boolean,
  h: number,
  tolerance: number,
  style: StrokeGeometry,
): Cubic[] {
  const out: Cubic[] = [];
  curves.forEach((curve, index) => {
    if (index > 0) {
      const before = curves[index - 1];
      const t0 = heading(before, 1);
      const t1 = heading(curve, 0);
      if (t0 && t1) out.push(...joint(curve[0], t0, t1, h, style));
    }
    out.push(...offsetCubic(curve, h, tolerance));
  });
  if (closed && curves.length) {
    const last = curves[curves.length - 1];
    const t0 = heading(last, 1);
    const t1 = heading(curves[0], 0);
    if (t0 && t1) out.push(...joint(curves[0][0], t0, t1, h, style));
  }
  return out;
}

/** Curves end to end as one closed subpath (a line across any gap). */
function loop(curves: readonly Cubic[]): Subpath | null {
  const points: PathPoint[] = [];
  let end: XY | null = null;
  for (const [p0, c1, c2, p3] of curves) {
    if (!end || !near(end, p0, 1e-6)) {
      points.push({ x: p0.x, y: p0.y });
    }
    const last = points[points.length - 1];
    if (!near(c1, p0)) last.out = { x: c1.x, y: c1.y };
    points.push({
      x: p3.x,
      y: p3.y,
      ...(near(c2, p3) ? {} : { in: { x: c2.x, y: c2.y } }),
    });
    end = p3;
  }
  if (points.length > 1 && near(points[0], points[points.length - 1], 1e-6)) {
    const last = points.pop() as PathPoint;
    if (last.in) points[0].in = last.in;
  }
  return points.length > 2 ? { closed: true, points } : null;
}

/** A dot where a piece of no length is: as its ends make it. */
function spot(pivot: XY, t: XY, h: number, style: StrokeGeometry): Subpath[] {
  if (style.cap === 'round') {
    const ring = loop(arc(pivot, h, { x: 1, y: 0 }, Math.PI * 2));
    return ring ? [ring] : [];
  }
  if (style.cap === 'square') {
    const n = left(t);
    const corner = (u: number, v: number) =>
      add(pivot, add(scale(t, u * h), scale(n, v * h)));
    const square = loop([
      line(corner(1, 1), corner(-1, 1)),
      line(corner(-1, 1), corner(-1, -1)),
      line(corner(-1, -1), corner(1, -1)),
      line(corner(1, -1), corner(1, 1)),
    ]);
    return square ? [square] : [];
  }
  return [];
}

/** How long a cubic is, near enough: its points 32 times along. */
export function lengthTable(curve: Cubic): number[] {
  const table = [0];
  let previous = curve[0];
  for (let i = 1; i <= 32; i++) {
    const point = at(curve, i / 32);
    table.push(table[i - 1] + size(sub(point, previous)));
    previous = point;
  }
  return table;
}

/** Where along a cubic (`t`) `distance` along it is, by its table. */
export function tAt(table: readonly number[], distance: number): number {
  const total = table[table.length - 1];
  if (distance <= 0) return 0;
  if (distance >= total) return 1;
  let i = 1;
  while (table[i] < distance) i++;
  const span = table[i] - table[i - 1];
  const within = span > EPSILON ? (distance - table[i - 1]) / span : 0;
  return (i - 1 + within) / (table.length - 1);
}

/** The part of a cubic from `ta` to `tb`. */
export function between(curve: Cubic, ta: number, tb: number): Cubic {
  const head = tb >= 1 ? curve : splitCubic(curve, tb)[0];
  return ta <= 0 ? head : splitCubic(head, ta / tb)[1];
}

/**
 * A line's pieces between its dashes' gaps, each open; a dot (a piece of
 * no length) as where it sits and which way it heads.
 */
function dashed(
  curves: readonly Cubic[],
  dashes: readonly number[],
): { curves: Cubic[]; dot: { at: XY; way: XY } | null }[] {
  const tables = curves.map(lengthTable);
  const starts: number[] = [];
  let total = 0;
  for (const table of tables) {
    starts.push(total);
    total += table[table.length - 1];
  }
  /** The curves from `from` to `to` along the whole line. */
  const piece = (from: number, to: number): Cubic[] =>
    curves.flatMap((curve, i) => {
      const length = tables[i][tables[i].length - 1];
      const a = from - starts[i];
      const b = to - starts[i];
      if (b <= 0 || a >= length || length <= EPSILON) return [];
      return [
        between(
          curve,
          tAt(tables[i], Math.max(a, 0)),
          tAt(tables[i], Math.min(b, length)),
        ),
      ];
    });
  const pattern = dashes.reduce((sum, n) => sum + n, 0);
  const pieces: { curves: Cubic[]; at: number }[] = [];
  if (pattern <= EPSILON) return [];
  let position = 0;
  let index = 0;
  // A long line in a fine pattern makes many pieces: enough is enough.
  while (position < total && pieces.length < 20000) {
    const length = dashes[index % dashes.length];
    if (index % 2 === 0) {
      const end = Math.min(position + length, total);
      pieces.push({ curves: piece(position, end), at: position });
    }
    position += length;
    index++;
  }
  return pieces.map((each) => ({
    curves: each.curves,
    // Where a dot (a piece of no length) sits, and which way it heads.
    dot: each.curves.length
      ? null
      : pointAlong(curves, tables, starts, each.at),
  }));
}

/** The point `distance` along a line of curves, and its heading. */
function pointAlong(
  curves: readonly Cubic[],
  tables: readonly number[][],
  starts: readonly number[],
  distance: number,
): { at: XY; way: XY } | null {
  let i = starts.length - 1;
  while (i > 0 && starts[i] > distance) i--;
  const curve = curves[i];
  if (!curve) return null;
  const t = tAt(tables[i], distance - starts[i]);
  const way = heading(curve, t);
  return way ? { at: at(curve, t), way } : null;
}

/**
 * Whether a curve bends tighter than `h`: somewhere its radius is less,
 * so its offset on the inside turns back on itself.
 */
function isTight(curve: Cubic, h: number) {
  if (isLine(curve)) return false;
  const [p0, c1, c2, p3] = curve;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const u = 1 - t;
    const d1 = add(
      add(scale(sub(c1, p0), 3 * u * u), scale(sub(c2, c1), 6 * u * t)),
      scale(sub(p3, c2), 3 * t * t),
    );
    const d2 = add(
      scale(add(sub(c2, scale(c1, 2)), p0), 6 * u),
      scale(add(sub(p3, scale(c2, 2)), c1), 6 * t),
    );
    const speed = size(d1);
    const bend = Math.abs(cross(d1, d2));
    // The radius is speed³ / bend.
    if (speed > EPSILON && bend > EPSILON && speed ** 3 / bend < h * 1.05) {
      return true;
    }
  }
  return false;
}

/** A closed loop from `from`, through `curves`, back to `from`. */
const fan = (from: XY, curves: Cubic[]) =>
  curves.length
    ? loop([
        line(from, curves[0][0]),
        ...curves,
        line(curves[curves.length - 1][3], from),
      ])
    : null;

/**
 * Where along a curve to cut it into straight pieces each within
 * `tolerance` of it (0 and 1 among them).
 */
function chords(curve: Cubic, tolerance: number, from = 0, to = 1): number[] {
  const a = at(curve, from);
  const b = at(curve, to);
  const middle = at(curve, (from + to) / 2);
  const chord = sub(b, a);
  const length = size(chord);
  const off =
    length > EPSILON
      ? Math.abs(cross(chord, sub(middle, a))) / length
      : size(sub(middle, a));
  if ((off <= tolerance && to - from <= 0.25) || to - from < 1 / 512) {
    return from === 0 ? [from, to] : [to];
  }
  const half = (from + to) / 2;
  return [
    ...chords(curve, tolerance, from, half),
    ...chords(curve, tolerance, half, to),
  ];
}

/** A band `h` either side of the straight line from `a` to `b`. */
function band(a: XY, b: XY, h: number): Subpath | null {
  const way = unit(sub(b, a));
  if (!way) return null;
  const n = scale(left(way), h);
  return loop([
    line(add(a, n), add(b, n)),
    line(add(b, n), sub(b, n)),
    line(sub(b, n), sub(a, n)),
    line(sub(a, n), add(a, n)),
  ]);
}

/**
 * A stretch whose curves bend tighter than the stroke is wide (their
 * offsets on the inside would turn back on themselves), as pieces each
 * covered on its own: a tight curve as straight bands within the tolerance
 * of it with round dabs between them, others as their band; the corners
 * between curves on both sides; the ends.
 */
function piecewise(
  curves: Cubic[],
  closed: boolean,
  h: number,
  tolerance: number,
  style: StrokeGeometry,
): PathData[] {
  const groups: PathData[] = [];
  const keep = (made: Subpath | null) => {
    if (made) groups.push([made]);
  };
  for (const curve of curves) {
    if (!isTight(curve, h)) {
      keep(
        loop([
          ...offsetCubic(curve, h, tolerance),
          ...offsetCubic(reversed([curve])[0], h, tolerance),
        ]),
      );
      continue;
    }
    const points = chords(curve, tolerance).map((t) => at(curve, t));
    points.slice(1).forEach((point, i) => {
      keep(band(points[i], point, h));
      // Smooth within the curve: round between its pieces.
      if (i + 2 < points.length) {
        keep(loop(arc(point, h, { x: 1, y: 0 }, Math.PI * 2)));
      }
    });
  }
  const corners = closed ? curves.length : curves.length - 1;
  for (let i = 0; i < corners; i++) {
    const before = curves[i];
    const after = curves[(i + 1) % curves.length];
    const t0 = heading(before, 1);
    const t1 = heading(after, 0);
    if (!t0 || !t1) continue;
    const pivot = after[0];
    // Each side's corner, fanned from the pivot; the inside one (through
    // the pivot) has nothing in it.
    for (const corner of [
      joint(pivot, t0, t1, h, style),
      joint(pivot, scale(t1, -1), scale(t0, -1), h, style),
    ]) {
      if (!corner.some((each) => near(each[3], pivot))) {
        keep(fan(pivot, corner));
      }
    }
  }
  if (!closed && style.cap && style.cap !== 'butt') {
    const first = curves[0];
    const last = curves[curves.length - 1];
    const tEnd = heading(last, 1);
    const tStart = heading(first, 0);
    if (tEnd) keep(fan(last[3], cap(last[3], tEnd, h, style)));
    if (tStart) {
      keep(fan(first[0], cap(first[0], scale(tStart, -1), h, style)));
    }
  }
  return groups;
}

/**
 * One stretch of line (a subpath, or one dash) as its outline: loops that
 * filled nonzero together cover what it strokes. A stretch that bends
 * tighter than the stroke is wide comes in pieces (`piecewise`), each to
 * be filled on its own.
 */
function stretch(
  curves: Cubic[],
  closed: boolean,
  h: number,
  tolerance: number,
  style: StrokeGeometry,
): PathData[] {
  const kept = curves.filter((curve) => !isPoint(curve));
  if (!kept.length) return [];
  if (kept.some((curve) => isTight(curve, h))) {
    return piecewise(kept, closed, h, tolerance, style);
  }
  if (closed) {
    const both = [
      loop(side(kept, true, h, tolerance, style)),
      loop(side(reversed(kept), true, h, tolerance, style)),
    ].filter((each): each is Subpath => !!each);
    return both.length ? [both] : [];
  }
  const back = reversed(kept);
  const first = kept[0];
  const last = kept[kept.length - 1];
  const tEnd = heading(last, 1);
  const tStart = heading(back[back.length - 1], 1);
  if (!tEnd || !tStart) return [];
  const outline = loop([
    ...side(kept, false, h, tolerance, style),
    ...cap(last[3], tEnd, h, style),
    ...side(back, false, h, tolerance, style),
    ...cap(first[0], tStart, h, style),
  ]);
  return outline ? [[outline]] : [];
}

/** A subpath's segments as cubics. */
const curvesOf = (subpath: Subpath): Cubic[] =>
  Array.from(
    { length: segmentCount(subpath) },
    (_, index) => segmentOf(subpath, index) as Cubic,
  );

/**
 * The outlines a stroke of `path` (pixels) covers: each subpath, or each
 * of its dashes, offset half the width to either side, joined and capped as
 * `style` says. In groups of loops, each group to be filled nonzero on its
 * own (a stretch's loops wind the way it runs, so two stretches crossing
 * would cancel out if summed); `cleanOutline` (paper.js) makes one tidy
 * outline of them all.
 */
export function strokeLoops(path: PathData, style: StrokeGeometry): PathData[] {
  const h = style.width / 2;
  if (!(h > 0)) return [];
  const tolerance = Math.max(0.02, h * 0.002);
  const dashes = style.dashes && style.dashes.length >= 2 ? style.dashes : null;
  const dots = (at: XY, way: XY) =>
    spot(at, way, h, style).map((each) => [each]);
  return path.flatMap((subpath) => {
    const curves = curvesOf(subpath);
    if (!curves.length) {
      const only = subpath.points[0];
      return only && !subpath.closed ? dots(only, { x: 1, y: 0 }) : [];
    }
    if (!dashes) return stretch(curves, subpath.closed, h, tolerance, style);
    return dashed(curves, dashes).flatMap((piece) =>
      piece.dot
        ? dots(piece.dot.at, piece.dot.way)
        : stretch(piece.curves, false, h, tolerance, style),
    );
  });
}
