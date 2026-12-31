import type { PathPoint, PathXY, Subpath } from '../core/path/vector-path';
import type { Loop } from './contour';
import { arcOf, ellipseOf } from './round';

/*
 * A closed line of points close together as few curves: its corners found
 * and put where the two sides meet, straight stretches straight, round
 * ones split where they are furthest out, as one would draw them by hand.
 * Pure.
 */

export type FitOptions = {
  /** How far, in pixels, a curve may lie from the points it is for. */
  tolerance: number;
  /** The points are off by up to a pixel or so, as a JPEG's are. */
  rough?: boolean;
};

/** How far each way along the line a corner is looked at, in pixels. */
const REACH = 4;
const REACH_ROUGH = 8;
/** A corner is at least this far off the way between the points it is looked at between, for each pixel of that. */
const OUT = 0.2;
/** Or twice as far as a curve may lie off, up to this (pixels): a square's are further. */
const OUT_MOST = 2;
/** Two straight sides lie this much nearer the points of a corner than one bend does. */
const BETTER = 0.5;
/** A straight stretch: at least this long, and no point further off it. */
const STRAIGHT = 9;
const OFF_STRAIGHT = 0.16;
/** Looked at more loosely (four times as far off), a bend grows to twice its length; what is straight, to less than this. */
const GROWS = 1.55;
/** Nor do its points lie to one side of it by more than this, taken together. */
const LEANS = 0.05;

const sub = (a: PathXY, b: PathXY) => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: PathXY, b: PathXY, k = 1) => ({
  x: a.x + b.x * k,
  y: a.y + b.y * k,
});
const dot = (a: PathXY, b: PathXY) => a.x * b.x + a.y * b.y;
// Many times faster than `Math.hypot`, for numbers as small as these.
const long = (a: PathXY) => Math.sqrt(a.x * a.x + a.y * a.y);
const unit = (a: PathXY) => {
  const l = long(a) || 1;
  return { x: a.x / l, y: a.y / l };
};

/** The line's points no closer than a fraction of a pixel, and how far along each is. */
function pointsOf(loop: Loop): PathXY[] {
  const out: PathXY[] = [];
  for (let i = 0; i < loop.length; i += 2) {
    const point = { x: loop[i], y: loop[i + 1] };
    const last = out.at(-1);
    if (!last || long(sub(point, last)) > 0.05) out.push(point);
  }
  while (out.length > 1 && long(sub(out[0], out[out.length - 1])) <= 0.05) {
    out.pop();
  }
  return out;
}

type Side = { at: PathXY; way: PathXY };

/** The line through points, as its middle and way: least squares across it. */
function lineThrough(points: readonly PathXY[]): Side {
  const n = points.length;
  const at = points.reduce((sum, p) => plus(sum, p, 1 / n), { x: 0, y: 0 });
  let [xx, xy, yy] = [0, 0, 0];
  for (const p of points) {
    const d = sub(p, at);
    xx += d.x * d.x;
    xy += d.x * d.y;
    yy += d.y * d.y;
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2;
  let way = { x: Math.cos(angle), y: Math.sin(angle) };
  if (dot(way, sub(points[n - 1], points[0])) < 0)
    way = { x: -way.x, y: -way.y };
  return { at, way };
}

const meet = (a: Side, b: Side): PathXY | null => {
  const cross = a.way.x * b.way.y - a.way.y * b.way.x;
  if (Math.abs(cross) < 0.2) return null;
  const d = sub(b.at, a.at);
  return plus(a.at, a.way, (d.x * b.way.y - d.y * b.way.x) / cross);
};

/** The points `far` pixels along from `from`, each way as `step` says. */
function along(
  points: readonly PathXY[],
  from: number,
  step: 1 | -1,
  near: number,
  far: number,
): PathXY[] {
  const n = points.length;
  const out: PathXY[] = [];
  let gone = 0;
  let last = points[from];
  for (let i = 1; i < n; i++) {
    const p = points[(((from + step * i) % n) + n) % n];
    gone += long(sub(p, last));
    last = p;
    if (gone > far) break;
    if (gone >= near) out.push(p);
  }
  return out;
}

type Corner = { index: number; at: PathXY };

/** How far points lie off the circle that goes through them best, taken together. */
function offBend(points: readonly PathXY[]): number {
  const n = points.length;
  let [mx, my] = [0, 0];
  for (const p of points) {
    mx += p.x / n;
    my += p.y / n;
  }
  let [xx, xy, yy, xz, yz, zz] = [0, 0, 0, 0, 0, 0];
  for (const p of points) {
    const x = p.x - mx;
    const y = p.y - my;
    const z = x * x + y * y;
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xz += x * z;
    yz += y * z;
    zz += z / n;
  }
  const det = 2 * (xx * yy - xy * xy);
  if (Math.abs(det) < 1e-9) return 0;
  const cx = (xz * yy - yz * xy) / det;
  const cy = (yz * xx - xz * xy) / det;
  const r = Math.sqrt(cx * cx + cy * cy + zz);
  let sum = 0;
  for (const p of points) {
    const x = p.x - mx - cx;
    const y = p.y - my - cy;
    sum += (Math.sqrt(x * x + y * y) - r) ** 2;
  }
  return Math.sqrt(sum / n);
}

/** How far points lie off a line, squared, added up. */
function offSide(points: readonly PathXY[], { at, way }: Side): number {
  let sum = 0;
  for (const p of points) {
    sum += ((p.x - at.x) * way.y - (p.y - at.y) * way.x) ** 2;
  }
  return sum;
}

/**
 * The line's corners, each where its two sides meet. Whether a place is one
 * is not asked of its angle: the points round it are taken once as one bend
 * and once as two straight sides, and it is a corner where the sides say
 * them much better.
 */
function cornersOf(
  points: readonly PathXY[],
  reach: number,
  tolerance: number,
): Corner[] {
  const n = points.length;
  if (n < 6) return [];
  const least = Math.max(OUT * reach, Math.min(OUT_MOST, 2 * tolerance));
  const found: (Corner & { off: number })[] = [];
  for (let i = 0; i < n; i++) {
    const before = along(points, i, -1, 0, reach + 1).reverse();
    const after = along(points, i, 1, 0, reach + 1);
    if (before.length < 3 || after.length < 3) continue;
    // Nearly on the way between its neighbours: neither.
    if (offLine(points[i], before[0], after[after.length - 1]) < least) {
      continue;
    }
    // The pixels round the very corner off: they are not its sides'.
    const sides = [before, after].map((side) =>
      side.filter((p) => long(sub(p, points[i])) >= 1),
    );
    if (sides.some((side) => side.length < 3)) continue;
    const [a, b] = sides.map(lineThrough);
    const count = sides[0].length + sides[1].length;
    const two = Math.sqrt(
      (offSide(sides[0], a) + offSide(sides[1], b)) / count,
    );
    const one = offBend([...sides[0], points[i], ...sides[1]]);
    if (two > one * BETTER) continue;
    const met = meet(a, b);
    const near = met && long(sub(met, points[i])) < 2.5;
    found.push({
      index: i,
      at: near ? met : points[i],
      off: two / one,
    });
  }
  // Of those next to each other, the one the sides say best.
  return found.filter((corner, k) =>
    found.every((other, l) => {
      if (k === l) return true;
      const apart = long(sub(points[corner.index], points[other.index]));
      const steps = Math.abs(corner.index - other.index);
      const isNear =
        apart < reach * 0.75 && Math.min(steps, n - steps) < reach * 3;
      return (
        !isNear || corner.off < other.off || (corner.off === other.off && k < l)
      );
    }),
  );
}

/** How far a point is off the way from a to b. */
const offLine = (p: PathXY, a: PathXY, b: PathXY) => {
  const way = sub(b, a);
  const l = long(way);
  const d = sub(p, a);
  return l ? Math.abs(way.x * d.y - way.y * d.x) / l : long(d);
};

/** How many points on from `from` stay within `off` of the way between them. */
function straightTo(points: readonly PathXY[], from: number, off: number) {
  // Doubled, then halved: each looked at whole.
  const fits = (to: number) => {
    for (let i = from + 1; i < to; i++) {
      if (offLine(points[i], points[from], points[to]) > off) return false;
    }
    return true;
  };
  const last = points.length - 1;
  let good = Math.min(from + 1, last);
  let step = 2;
  while (good < last && fits(Math.min(last, good + step))) {
    good = Math.min(last, good + step);
    step *= 2;
  }
  while (step >= 1) {
    if (good + step <= last && fits(good + step)) good += step;
    step = Math.floor(step / 2);
  }
  return good;
}

/** How far the points between two lie off the way between them, to its left, taken together. */
function leanOf(points: readonly PathXY[], from: number, to: number): number {
  const way = unit(sub(points[to], points[from]));
  let sum = 0;
  for (let i = from + 1; i < to; i++) {
    const d = sub(points[i], points[from]);
    sum += way.x * d.y - way.y * d.x;
  }
  return sum / Math.max(1, to - from - 1);
}

/** The straight stretches of a run, first and last point each. */
function straights(
  points: readonly PathXY[],
  unrest: number,
): [number, number][] {
  const off = Math.max(OFF_STRAIGHT, unrest * 1.2);
  const leans = Math.max(LEANS, unrest * 0.4);
  const least = Math.max(STRAIGHT, STRAIGHT * (off / OFF_STRAIGHT) ** 0.5);
  const out: [number, number][] = [];
  let i = 0;
  while (i < points.length - 1) {
    const to = straightTo(points, i, off);
    const length = long(sub(points[to], points[i]));
    if (length >= least) {
      const loose = straightTo(points, i, off * 4);
      const whole = to === points.length - 1 && i === 0;
      const isStraight =
        whole || long(sub(points[loose], points[i])) < length * GROWS;
      if (isStraight && Math.abs(leanOf(points, i, to)) < leans) {
        out.push([i, to]);
        i = to;
        continue;
      }
    }
    i += Math.max(1, Math.floor((to - i) / 4));
  }
  return out;
}

type Cubic = [PathXY, PathXY, PathXY, PathXY];

const bezier = ([a, b, c, d]: Cubic, t: number): PathXY => {
  const s = 1 - t;
  const [p, q, r, u] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return {
    x: a.x * p + b.x * q + c.x * r + d.x * u,
    y: a.y * p + b.y * q + c.y * r + d.y * u,
  };
};

/** The curve from the first of `points` to the last, leaving by `out` and coming in by `into`, nearest them. */
function curveFor(
  points: readonly PathXY[],
  times: readonly number[],
  out: PathXY,
  into: PathXY,
): Cubic {
  const a = points[0];
  const d = points[points.length - 1];
  let [c00, c01, c11, x0, x1] = [0, 0, 0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const t = times[i];
    const s = 1 - t;
    const [b1, b2] = [3 * s * s * t, 3 * s * t * t];
    const u = { x: out.x * b1, y: out.y * b1 };
    const v = { x: into.x * b2, y: into.y * b2 };
    c00 += dot(u, u);
    c01 += dot(u, v);
    c11 += dot(v, v);
    const rest = sub(points[i], {
      x: a.x * (s * s * s + b1) + d.x * (t * t * t + b2),
      y: a.y * (s * s * s + b1) + d.y * (t * t * t + b2),
    });
    x0 += dot(rest, u);
    x1 += dot(rest, v);
  }
  const det = c00 * c11 - c01 * c01;
  const chord = long(sub(d, a));
  let [l0, l1] = det
    ? [(x0 * c11 - x1 * c01) / det, (c00 * x1 - c01 * x0) / det]
    : [0, 0];
  if (!(l0 > chord * 0.01) || !(l1 > chord * 0.01) || l0 + l1 > chord * 4) {
    l0 = chord / 3;
    l1 = chord / 3;
  }
  return [a, plus(a, out, l0), plus(d, into, l1), d];
}

/** Each point's place on the curve moved to where the curve is nearest it (a step of Newton's). */
function nearer(curve: Cubic, points: readonly PathXY[], times: number[]) {
  const [a, b, c, d] = curve;
  return times.map((t, i) => {
    const s = 1 - t;
    const at = sub(bezier(curve, t), points[i]);
    const one = {
      x:
        3 *
        (s * s * (b.x - a.x) + 2 * s * t * (c.x - b.x) + t * t * (d.x - c.x)),
      y:
        3 *
        (s * s * (b.y - a.y) + 2 * s * t * (c.y - b.y) + t * t * (d.y - c.y)),
    };
    const two = {
      x: 6 * (s * (c.x - 2 * b.x + a.x) + t * (d.x - 2 * c.x + b.x)),
      y: 6 * (s * (c.y - 2 * b.y + a.y) + t * (d.y - 2 * c.y + b.y)),
    };
    const under = dot(one, one) + dot(at, two);
    const next = under ? t - dot(at, one) / under : t;
    return Math.min(1, Math.max(0, next));
  });
}

/** How far round a point the line's way there is taken from, in pixels. */
const WAY_REACH = 5;

/**
 * The way the line goes at a point of a run: of the bend through those
 * round it (least squares), so one point off by a little turns it little.
 */
function wayAt(points: readonly PathXY[], i: number): PathXY {
  let a = i;
  let b = i;
  while (a > 0 && long(sub(points[a - 1], points[i])) <= WAY_REACH) a--;
  while (
    b < points.length - 1 &&
    long(sub(points[b + 1], points[i])) <= WAY_REACH
  ) {
    b++;
  }
  if (b === a) return { x: 1, y: 0 };
  const chord = unit(sub(points[b], points[a]));
  if (b - a < 3) return chord;
  // Across the chord as a parabola of how far along it: its slope here.
  const side = { x: -chord.y, y: chord.x };
  const sums = [0, 0, 0, 0, 0];
  const right = [0, 0, 0];
  for (let k = a; k <= b; k++) {
    const d = sub(points[k], points[i]);
    const [u, v] = [dot(d, chord), dot(d, side)];
    let power = 1;
    for (let j = 0; j < 5; j++) {
      sums[j] += power;
      if (j < 3) right[j] += power * v;
      power *= u;
    }
  }
  const [s0, s1, s2, s3, s4] = sums;
  const det =
    s0 * (s2 * s4 - s3 * s3) -
    s1 * (s1 * s4 - s3 * s2) +
    s2 * (s1 * s3 - s2 * s2);
  if (Math.abs(det) < 1e-6) return chord;
  const slope =
    (s0 * (right[1] * s4 - s3 * right[2]) -
      right[0] * (s1 * s4 - s3 * s2) +
      s2 * (s1 * right[2] - right[1] * s2)) /
    det;
  return unit(plus(chord, side, slope));
}

/** One curve for points, and how far off the furthest of them is. */
function oneCurve(
  points: readonly PathXY[],
  out: PathXY,
  into: PathXY,
  tolerance: number,
): { curve: Cubic; off: number } {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1] + long(sub(points[i], points[i - 1])));
  }
  const whole = lengths[lengths.length - 1] || 1;
  let times = lengths.map((l) => l / whole);
  let best: { curve: Cubic; off: number } | null = null;
  for (let round = 0; round < 5; round++) {
    const curve = curveFor(points, times, out, into);
    let off = 0;
    for (let i = 1; i < points.length - 1; i++) {
      off = Math.max(off, long(sub(bezier(curve, times[i]), points[i])));
    }
    if (!best || off < best.off) best = { curve, off };
    if (off <= tolerance || off > tolerance * 8) break;
    times = nearer(curve, points, times);
  }
  return best as { curve: Cubic; off: number };
}

/** A run of points as curves within `tolerance`, each as long as it can be. */
function curvesFor(
  points: readonly PathXY[],
  out: PathXY,
  into: PathXY,
  tolerance: number,
  add: (curve: Cubic) => void,
) {
  const last = points.length - 1;
  let from = 0;
  let leaves = out;
  while (from < last) {
    const upTo = (to: number) => {
      const way = to === last ? into : wayAt(points, to);
      const arrives = to === last ? into : { x: -way.x, y: -way.y };
      return {
        ...oneCurve(points.slice(from, to + 1), leaves, arrives, tolerance),
        to,
        way,
      };
    };
    let made = upTo(last);
    if (made.off > tolerance) {
      // The furthest it reaches: between one that fits and one that doesn't.
      let good = upTo(Math.min(last, from + 1));
      let bad = last;
      while (bad - good.to > 1) {
        const tried = upTo(Math.floor((good.to + bad) / 2));
        if (tried.off <= tolerance) good = tried;
        else bad = tried.to;
      }
      // Not a stub left at the end: the two as long as each other.
      const half = from + Math.ceil((last - from) / 2);
      if (good.to > half) {
        const even = upTo(half);
        if (even.off <= tolerance) good = even;
      }
      made = good;
    }
    add(made.curve);
    leaves = made.way;
    from = made.to;
  }
}

/** Where a round line is furthest left, right, up and down: where a hand puts its points. */
function outermost(points: readonly PathXY[]): number[] {
  const by = (value: (p: PathXY) => number) =>
    points.reduce(
      (best, p, i) => (value(p) > value(points[best]) ? i : best),
      0,
    );
  const found = [
    by((p) => p.x),
    by((p) => p.y),
    by((p) => -p.x),
    by((p) => -p.y),
  ];
  return [...new Set(found)].sort((a, b) => a - b);
}

/** How often a run is evened out. */
const EVENED = 8;
/** How far off the points a curve may lie, for how unevenly they lie. */
const LOOSE = 2.4;
/** And of a rough line, times what it may else. */
const LOOSE_ROUGH = 2.8;

/**
 * A run with what the pixels' grid put in it taken out: each point moved
 * towards the middle of those beside it, its ends where they are. How much
 * of a pixel an edge covers says where it goes through to a tenth of a
 * pixel or so, now to one side, now to the other.
 */
function evened(run: readonly PathXY[]): PathXY[] {
  let now = [...run];
  for (let pass = 0; pass < EVENED; pass++) {
    now = now.map((p, i) => {
      if (!i || i === now.length - 1) return p;
      const [a, b] = [now[i - 1], now[i + 1]];
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
    });
  }
  return now;
}

/** How far points lie from where they are evened out, taken together. */
const unrestOf = (points: readonly PathXY[], even: readonly PathXY[]) =>
  Math.sqrt(
    points.reduce((sum, p, i) => {
      const d = sub(p, even[i]);
      return sum + dot(d, d);
    }, 0) / points.length,
  );

/** A closed line as a path's: few points, corners sharp, straight sides straight. */
export function fitLoop(
  loop: Loop,
  { tolerance, rough = false }: FitOptions,
): Subpath | null {
  const points = pointsOf(loop);
  const n = points.length;
  if (n < 3) return null;
  const round = ellipseOf(points, rough);
  if (round) {
    return subpathOf(round.map((curve) => ({ curve, straight: false })));
  }
  const corners = cornersOf(points, rough ? REACH_ROUGH : REACH, tolerance);
  /** Where runs begin: the corners, or the points furthest out of a round line. */
  const starts: Corner[] = corners.length
    ? corners
    : outermost(points).map((index) => ({ index, at: points[index] }));
  const isSharp = corners.length > 0;
  const curves: { curve: Cubic; straight: boolean }[] = [];
  for (let k = 0; k < starts.length; k++) {
    const from = starts[k];
    const to = starts[(k + 1) % starts.length];
    let run: PathXY[] = [from.at];
    const count = (to.index - from.index + n) % n || n;
    for (let i = 1; i < count; i++) {
      const p = points[(from.index + i) % n];
      // A corner rounds the pixels next to it: they are not its sides'.
      if (
        isSharp &&
        (long(sub(p, from.at)) < 1.1 || long(sub(p, to.at)) < 1.1)
      ) {
        continue;
      }
      run.push(p);
    }
    run.push(to.at);
    const even = evened(run);
    // How far the points lie from an even line is how little they say: a
    // curve through a JPEG's unrest is not made to follow it.
    const unrest = unrestOf(run, even);
    const part = isSharp ? arcOf(run, rough) : null;
    if (part) {
      for (const curve of part) curves.push({ curve, straight: false });
      continue;
    }
    run = even;
    const loose = Math.max(
      rough ? tolerance * LOOSE_ROUGH : tolerance,
      Math.min(2, unrest * LOOSE),
    );
    const flat = straights(run, unrest);
    const roundWay = (index: number): PathXY | null => {
      if (isSharp) return null;
      return wayRound(points, index);
    };
    let at = 0;
    let out = roundWay(from.index) ?? wayAt(run, 0);
    const bend = (end: number, into: PathXY) => {
      if (end <= at) return;
      curvesFor(run.slice(at, end + 1), out, into, loose, (curve) =>
        curves.push({ curve, straight: false }),
      );
    };
    for (const [a, b] of flat) {
      const way = unit(sub(run[b], run[a]));
      bend(a, { x: -way.x, y: -way.y });
      curves.push({
        curve: [run[a], run[a], run[b], run[b]],
        straight: true,
      });
      at = b;
      out = way;
    }
    const last = roundWay(to.index) ?? wayAt(run, run.length - 1);
    bend(run.length - 1, { x: -last.x, y: -last.y });
  }
  return subpathOf(curves);
}

/** The way a closed line goes at a point. */
function wayRound(points: readonly PathXY[], index: number): PathXY {
  const before = along(points, index, -1, 0, WAY_REACH).reverse();
  const after = along(points, index, 1, 0, WAY_REACH);
  return wayAt([...before, points[index], ...after], before.length);
}

function subpathOf(
  curves: readonly { curve: Cubic; straight: boolean }[],
): Subpath | null {
  if (!curves.length) return null;
  const points = curves.map(({ curve, straight }, i): PathPoint => {
    const before = curves[(i - 1 + curves.length) % curves.length];
    return {
      ...curve[0],
      ...(before.straight ? {} : { in: before.curve[2] }),
      ...(straight ? {} : { out: curve[1] }),
    };
  });
  return { closed: true, points };
}
