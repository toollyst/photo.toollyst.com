import type { Size } from '../core/types';
import { isFace, type Surface, type XY } from './surface';

/*
 * The face of a thing in a photo that art can be laid on, by the outline of
 * the thing alone: four straight sides make a flat face, two straight sides
 * that face away from each other with a round top and foot between them a
 * round one, whatever sticks out of it (a cup's handle). Of anything else
 * there is an upright box in its middle, to be put right by hand. Pure.
 */

export type FoundSurface = {
  surface: Surface;
  /** How surely it is one: 0–1; 0 for a box put in the middle of what has no face. */
  sure: number;
};

const cross = (o: XY, a: XY, b: XY) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const areaOf = (points: readonly XY[]) =>
  Math.abs(
    points.reduce((sum, [x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length];
      return sum + x * ny - nx * y;
    }, 0),
  ) / 2;

/** The points of the outline farthest out, all the way round. */
function hullOf(points: readonly XY[]): XY[] {
  const all = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: readonly XY[]) => {
    const out: XY[] = [];
    for (const p of from) {
      while (
        out.length > 1 &&
        cross(out[out.length - 2], out[out.length - 1], p) <= 0
      )
        out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(all), ...half([...all].reverse())];
}

/** A line: `n · p = at`, `n` of length 1. */
type Line = { n: XY; at: number };
const lineOf = (a: XY, b: XY): Line => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: XY = [(b[1] - a[1]) / d, (a[0] - b[0]) / d];
  return { n, at: n[0] * a[0] + n[1] * a[1] };
};
const off = ({ n, at }: Line, [x, y]: XY) => n[0] * x + n[1] * y - at;
function meet(a: Line, b: Line): XY | null {
  const det = a.n[0] * b.n[1] - a.n[1] * b.n[0];
  if (Math.abs(det) < 1e-6) return null;
  return [
    (a.at * b.n[1] - a.n[1] * b.at) / det,
    (a.n[0] * b.at - a.at * b.n[0]) / det,
  ];
}

/** The line nearest to some points, all of them as heavy. */
function through(points: readonly XY[]): Line {
  const n = points.length;
  const mx = points.reduce((sum, p) => sum + p[0], 0) / n;
  const my = points.reduce((sum, p) => sum + p[1], 0) / n;
  let [xx, xy, yy] = [0, 0, 0];
  for (const [x, y] of points) {
    xx += (x - mx) ** 2;
    xy += (x - mx) * (y - my);
    yy += (y - my) ** 2;
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2;
  const normal: XY = [-Math.sin(angle), Math.cos(angle)];
  return { n: normal, at: normal[0] * mx + normal[1] * my };
}

/** An outline with a point at every `step` along it. */
function evenly(outline: readonly XY[], step: number): XY[] {
  const out: XY[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const parts = Math.max(
      1,
      Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step),
    );
    for (let k = 0; k < parts; k++)
      out.push([
        a[0] + ((b[0] - a[0]) * k) / parts,
        a[1] + ((b[1] - a[1]) * k) / parts,
      ]);
  });
  return out;
}

/** The corners from the one at the top left of the picture, clockwise. */
function fromTopLeft(quad: readonly XY[]): Surface['corners'] {
  const [mx, my] = [0, 1].map(
    (k) => quad.reduce((sum, p) => sum + p[k], 0) / 4,
  );
  const round = [...quad].sort(
    (a, b) =>
      Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx),
  );
  // The side that is highest and most level is its top.
  const up = (i: number) => {
    const [a, b] = [round[i], round[(i + 1) % 4]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return (b[0] - a[0]) / d;
  };
  const top = [0, 1, 2, 3].reduce((best, i) => (up(i) > up(best) ? i : best));
  const at = (i: number) => round[(top + i) % 4];
  return [at(0), at(1), at(2), at(3)];
}

/** The four sides nearest round a hull: sides are let go of, the one that adds least first, until four are left. */
function quadOf(hull: readonly XY[]): XY[] | null {
  let points = [...hull];
  while (points.length > 4) {
    let best: { i: number; p: XY; adds: number } | null = null;
    for (let i = 0; i < points.length; i++) {
      const at = (k: number) => points[(i + k + points.length) % points.length];
      const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
      const p = meet(lineOf(a, b), lineOf(c, d));
      // Its neighbours meet past it, not behind.
      if (!p || cross(a, b, p) < -1e-6 || cross(b, c, p) > 1e-6) continue;
      const adds = areaOf([b, p, c]);
      if (
        (p[0] - b[0]) * (b[0] - a[0]) + (p[1] - b[1]) * (b[1] - a[1]) < -1e-9 ||
        (p[0] - c[0]) * (c[0] - d[0]) + (p[1] - c[1]) * (c[1] - d[1]) < -1e-9
      )
        continue;
      if (!best || adds < best.adds) best = { i, p, adds };
    }
    if (!best) return null;
    const { i, p } = best;
    const next = (i + 1) % points.length;
    points = points.flatMap((q, k) => (k === i ? [p] : k === next ? [] : [q]));
  }
  return points.length === 4 ? points : null;
}

/** Each side of a quad again, through the outline's own points along its middle: a rounded corner is none of it. */
function settled(quad: readonly XY[], outline: readonly XY[], near: number) {
  const sides = quad.map((a, i): Line => {
    const b = quad[(i + 1) % 4];
    const line = lineOf(a, b);
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const along = outline.filter((p) => {
      const t =
        ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) /
        (d * d);
      return t > 0.15 && t < 0.85 && Math.abs(off(line, p)) < near * 3;
    });
    return along.length < 6 ? line : through(along);
  });
  const corners = sides.map((side, i) => meet(sides[(i + 3) % 4], side));
  return corners.every((p) => p) ? (corners as XY[]) : null;
}

function flatIn(outline: readonly XY[], near: number, frame: Size) {
  const hull = hullOf(outline);
  if (hull.length < 4) return null;
  const rough = quadOf(hull);
  if (!rough) return null;
  const quad = settled(rough, outline, near) ?? rough;
  const surface: Surface = { corners: fromTopLeft(quad), frame };
  if (!isFace(surface)) return null;
  // As much of the quad as the thing fills, and as much of its outline as lies on its sides.
  const lines = quad.map((a, i) => lineOf(a, quad[(i + 1) % 4]));
  const on =
    outline.filter((p) => lines.some((line) => Math.abs(off(line, p)) < near))
      .length / outline.length;
  const fills = Math.min(1, areaOf(outline) / areaOf(quad));
  return { surface, sure: Math.min(on, fills) };
}

type Side = { line: Line; on: XY[]; span: [number, number] };

/** The straight stretches of an outline, longest first: a line, and all of the outline that lies on it, wherever something sticks out between. */
function stretches(outline: readonly XY[], near: number): Side[] {
  const n = outline.length;
  const least = Math.max(4, Math.round(n / 24));
  const found: Side[] = [];
  for (let i = 0; i < n; i += Math.max(1, Math.floor(least / 2))) {
    const [a, b] = [outline[i], outline[(i + least) % n]];
    // Straight already as far as that?
    const rough = lineOf(a, b);
    let bent = false;
    for (let k = 1; k < least && !bent; k++)
      bent = Math.abs(off(rough, outline[(i + k) % n])) > near;
    if (bent) continue;
    let line = rough;
    let on: XY[] = [];
    for (let round = 0; round < 3; round++) {
      on = outline.filter((p, k) => {
        if (Math.abs(off(line, p)) > near) return false;
        // Along it, not across.
        const [q, r] = [outline[(k + n - 2) % n], outline[(k + 2) % n]];
        const d = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
        return (
          Math.abs(
            (line.n[0] * (r[0] - q[0]) + line.n[1] * (r[1] - q[1])) / d,
          ) < 0.35
        );
      });
      if (on.length < least) break;
      line = through(on);
    }
    if (on.length < least) continue;
    const along = on.map((p) => -line.n[1] * p[0] + line.n[0] * p[1]);
    found.push({ line, on, span: [Math.min(...along), Math.max(...along)] });
  }
  return found.sort((a, b) => b.on.length - a.on.length);
}

/** A face of a thing round about an axis: between its two straight sides, the bulge of its top and its foot. */
function roundIn(outline: readonly XY[], near: number, frame: Size) {
  const sides = stretches(outline, near);
  let best: { surface: Surface; sure: number } | null = null;
  const seen = sides.slice(0, 14);
  for (const [i, a] of seen.entries())
    for (const b of seen.slice(i + 1)) {
      const made = between(a, b, outline, near, frame);
      if (made && (!best || made.sure > best.sure)) best = made;
    }
  return best;
}

function between(
  a: Side,
  b: Side,
  outline: readonly XY[],
  near: number,
  frame: Size,
): { surface: Surface; sure: number } | null {
  // Nearly the same way, and apart.
  const same = a.line.n[0] * b.line.n[0] + a.line.n[1] * b.line.n[1];
  if (Math.abs(same) < Math.cos((40 * Math.PI) / 180)) return null;
  const sign = Math.sign(same);
  const nx = a.line.n[0] + sign * b.line.n[0];
  const ny = a.line.n[1] + sign * b.line.n[1];
  const size = Math.hypot(nx, ny);
  // Down the axis, as the picture has down (or right, for one lying on its side).
  let down: XY = [-ny / size, nx / size];
  if (down[1] < 0 || (Math.abs(down[1]) < 1e-3 && down[0] < 0))
    down = [-down[0], -down[1]];
  const right: XY = [down[1], -down[0]];
  const t = (p: XY) => p[0] * down[0] + p[1] * down[1];
  const s = (p: XY) => p[0] * right[0] + p[1] * right[1];
  const mean = (of: readonly XY[]) =>
    of.reduce((sum, p) => sum + s(p), 0) / of.length;
  const [l, r] = mean(a.on) < mean(b.on) ? [a, b] : [b, a];
  /** Where a side is, as far across, at so far down. */
  const sideAt = ({ line }: Side, at: number) => {
    const across = line.n[0] * right[0] + line.n[1] * right[1];
    const along = line.n[0] * down[0] + line.n[1] * down[1];
    return (line.at - along * at) / (across || 1e-9);
  };
  const reach = (side: Side): [number, number] => {
    const at = side.on.map(t);
    return [Math.min(...at), Math.max(...at)];
  };
  const [lr, rr] = [reach(l), reach(r)];
  const from = Math.min(lr[0], rr[0]);
  const to = Math.max(lr[1], rr[1]);
  const middle = (from + to) / 2;
  const wide = sideAt(r, middle) - sideAt(l, middle);
  if (wide < near * 6 || to - from < near * 6) return null;
  // Both sides along most of it.
  const both = Math.min(lr[1], rr[1]) - Math.max(lr[0], rr[0]);
  if (both < (to - from) * 0.3) return null;
  /** How the outline bulges past one end: `at + bulge·√(1−x²) + lean·x`, x −1 to 1 from side to side. */
  const end = (way: 1 | -1) => {
    const rows: { x: number; at: number }[] = [];
    const bins = 41;
    const most = new Array<number>(bins).fill(Number.NEGATIVE_INFINITY);
    for (const p of outline) {
      const at = t(p);
      if ((at - middle) * way < 0) continue;
      const [left, wideHere] = [sideAt(l, at), sideAt(r, at) - sideAt(l, at)];
      if (wideHere < near * 4) continue;
      const x = (2 * (s(p) - left)) / wideHere - 1;
      if (x < -0.97 || x > 0.97) continue;
      const bin = Math.floor(((x + 1) / 2) * bins);
      most[bin] = Math.max(most[bin], at * way);
    }
    most.forEach((at, i) => {
      if (at > Number.NEGATIVE_INFINITY)
        rows.push({ x: ((i + 0.5) / bins) * 2 - 1, at });
    });
    if (rows.length < bins * 0.7) return null;
    // Least squares for the end, its bulge and its lean, twice: what doesn't belong is left out the second time.
    let fit: [number, number, number] | null = null;
    let used = rows;
    for (let turn = 0; turn < 3; turn++) {
      fit = threeOf(used);
      if (!fit) return null;
      const [c, bulge, lean] = fit;
      const errors = rows.map(({ x, at }) =>
        Math.abs(at - c - bulge * Math.sqrt(1 - x * x) - lean * x),
      );
      const bound = Math.max(
        near * 1.5,
        2.5 * [...errors].sort((p, q) => p - q)[errors.length >> 1],
      );
      used = rows.filter((_, i) => errors[i] <= bound);
      if (used.length < bins * 0.5) return null;
    }
    const [c, bulge, lean] = fit as [number, number, number];
    return {
      at: c * way,
      bulge,
      lean: lean * way,
      fits: used.length / bins,
    };
  };
  const top = end(-1);
  const foot = end(1);
  if (!top || !foot) return null;
  const least = wide * 0.02;
  // Its ring seen from above shows its near side below at its foot; the far rim is what its top shows.
  if (foot.bulge < least || foot.bulge > wide * 0.5) return null;
  const topBulge = Math.min(Math.max(0, top.bulge), wide * 0.5);
  const place = (x: number, at: number): XY => [
    right[0] * x + down[0] * at,
    right[1] * x + down[1] * at,
  ];
  const [t0, t1] = [top.at - top.lean, top.at + top.lean];
  const [f0, f1] = [foot.at - foot.lean, foot.at + foot.lean];
  const corners: Surface['corners'] = [
    place(sideAt(l, t0), t0),
    place(sideAt(r, t1), t1),
    place(sideAt(r, f1), f1),
    place(sideAt(l, f0), f0),
  ];
  const mid = (p: XY, q: XY, by: number): XY => [
    (p[0] + q[0]) / 2 + down[0] * by,
    (p[1] + q[1]) / 2 + down[1] * by,
  ];
  const surface: Surface = {
    corners,
    round: [
      mid(corners[0], corners[1], topBulge),
      mid(corners[3], corners[2], foot.bulge),
    ],
    frame,
  };
  if (!isFace(surface)) return null;
  const step =
    outline.length > 1
      ? Math.hypot(
          outline[1][0] - outline[0][0],
          outline[1][1] - outline[0][1],
        ) || 1
      : 1;
  const long = f0 - t0 + (f1 - t1);
  const covered = Math.min(1, ((l.on.length + r.on.length) * step) / long);
  return { surface, sure: covered * Math.min(top.fits, foot.fits) };
}

/** The three numbers of `at + bulge·√(1−x²) + lean·x` nearest to some places. */
function threeOf(
  rows: readonly { x: number; at: number }[],
): [number, number, number] | null {
  const m = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
  for (const { x, at } of rows) {
    const row = [1, Math.sqrt(1 - x * x), x];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) m[i][j] += row[i] * row[j];
      m[i][3] += row[i] * at;
    }
  }
  for (let c = 0; c < 3; c++) {
    let pivot = c;
    for (let i = c + 1; i < 3; i++)
      if (Math.abs(m[i][c]) > Math.abs(m[pivot][c])) pivot = i;
    if (Math.abs(m[pivot][c]) < 1e-9) return null;
    [m[c], m[pivot]] = [m[pivot], m[c]];
    for (let i = 0; i < 3; i++) {
      if (i === c) continue;
      const by = m[i][c] / m[c][c];
      for (let j = c; j < 4; j++) m[i][j] -= by * m[c][j];
    }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

/** Below this a flat or a round face isn't one: a box is put there instead. */
const SURE = 0.62;
/** A round one is taken where its ends bulge and it is nearly as sure as a flat one. */
const ROUND = 0.9;

/** A box upright in the middle of a thing without a face: half as wide as it. */
function boxIn(outline: readonly XY[], frame: Size, at?: XY): FoundSurface {
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const half = Math.min(x1 - x0, y1 - y0) / 4;
  const inside = (n: number, a: number, b: number) =>
    a + half > b - half
      ? (a + b) / 2
      : Math.min(b - half, Math.max(a + half, n));
  const x = inside(at?.[0] ?? (x0 + x1) / 2, x0, x1);
  const y = inside(at?.[1] ?? (y0 + y1) / 2, y0, y1);
  return {
    surface: {
      corners: [
        [x - half, y - half],
        [x + half, y - half],
        [x + half, y + half],
        [x - half, y + half],
      ],
      frame,
    },
    sure: 0,
  };
}

/** The face of the thing with this outline (pixels of the picture); `at`, where it was pressed. Null for no thing. */
export function findSurface(
  outline: readonly XY[],
  frame: Size,
  at?: XY,
): FoundSurface | null {
  if (outline.length < 3 || areaOf(outline) < 16) return null;
  const around = outline.reduce((sum, [x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return sum + Math.hypot(nx - x, ny - y);
  }, 0);
  const points = evenly(outline, around / 480);
  const near = Math.max(0.75, Math.sqrt(areaOf(outline)) * 0.008);
  const flat = flatIn(points, near, frame);
  const round = roundIn(points, near, frame);
  if (round && round.sure > SURE && round.sure > (flat?.sure ?? 0) * ROUND)
    return round;
  if (flat && flat.sure > SURE) return flat;
  return boxIn(points, frame, at);
}
