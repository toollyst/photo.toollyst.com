import type { Size } from '../core/types';
import { isFace, type Surface, type XY } from './surface';

/*
 * The face of a thing in a photo that art can be laid on, by the outline of
 * the thing alone. Four sides, the top and the foot of them straight or bent
 * as a ring seen from above is, are put where the outline lies on them best,
 * whatever sticks out of it (a cup's handle, a spoon in it). Straight ones
 * make a flat face, bent ones a round one. Of anything they don't fit there
 * is an upright box in its middle, to be put right by hand. Pure.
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
function meet(a: Line, b: Line): XY | null {
  const det = a.n[0] * b.n[1] - a.n[1] * b.n[0];
  if (Math.abs(det) < 1e-6) return null;
  return [
    (a.at * b.n[1] - a.n[1] * b.at) / det,
    (a.n[0] * b.at - a.at * b.n[0]) / det,
  ];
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

/** How the sides and the ends of a face are told: its corners from the top left, clockwise, and how far out its top and its foot bend, in pixels. */
type Fit = number[];
const TOP = 8;
const FOOT = 9;
/** An end is drawn with so many straight pieces. */
const PIECES = 14;

/** Down the face: from the middle of its top to that of its foot, of length 1. */
function downOf(p: Fit): XY {
  const x = p[4] + p[6] - p[0] - p[2];
  const y = p[5] + p[7] - p[1] - p[3];
  const d = Math.hypot(x, y) || 1;
  return [x / d, y / d];
}

/** Its outline as x, y, x, y …, closed. */
function drawn(p: Fit): number[] {
  const [dx, dy] = downOf(p);
  const out: number[] = [];
  const end = (ax: number, ay: number, bx: number, by: number, far: number) => {
    const pieces = far ? PIECES : 1;
    for (let k = 0; k <= pieces; k++) {
      // Closer together where it bends the most.
      const x = pieces === 1 ? 2 * k - 1 : -Math.cos((k / pieces) * Math.PI);
      const t = (x + 1) / 2;
      const bulge = far * Math.sqrt(Math.max(0, 1 - x * x));
      out.push(
        ax + (bx - ax) * t + dx * bulge,
        ay + (by - ay) * t + dy * bulge,
      );
    }
  };
  end(p[0], p[1], p[2], p[3], -p[TOP]);
  end(p[4], p[5], p[6], p[7], p[FOOT]);
  return out;
}

/** How far each point (x, y, x, y …) is from an outline: out of it above 0, in it below. */
function offOutline(points: Float64Array, line: number[], out: Float64Array) {
  const n = line.length;
  // Each piece once: where it starts, which way it goes, how long that is.
  const pieces = new Float64Array(n * 2.5);
  let count = 0;
  for (let k = 0; k < n; k += 2) {
    const ax = line[k];
    const ay = line[k + 1];
    const bx = line[(k + 2) % n] - ax;
    const by = line[(k + 3) % n] - ay;
    const long = bx * bx + by * by;
    if (long < 1e-9) continue;
    pieces[count++] = ax;
    pieces[count++] = ay;
    pieces[count++] = bx;
    pieces[count++] = by;
    pieces[count++] = 1 / long;
  }
  for (let i = 0; i < out.length; i++) {
    const px = points[i * 2];
    const py = points[i * 2 + 1];
    let best = Number.POSITIVE_INFINITY;
    let side = 1;
    for (let k = 0; k < count; k += 5) {
      const qx = px - pieces[k];
      const qy = py - pieces[k + 1];
      const bx = pieces[k + 2];
      const by = pieces[k + 3];
      let t = (qx * bx + qy * by) * pieces[k + 4];
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const x = qx - t * bx;
      const y = qy - t * by;
      const far = x * x + y * y;
      if (far < best) {
        best = far;
        side = bx * y - by * x > 0 ? -1 : 1;
      }
    }
    out[i] = side * Math.sqrt(best);
  }
}

/** The smallest change of `p` that makes up for what is off, by its slopes; null when it can't be told. */
function solved(a: number[][]): number[] | null {
  const n = a.length;
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let i = c + 1; i < n; i++)
      if (Math.abs(a[i][c]) > Math.abs(a[pivot][c])) pivot = i;
    if (Math.abs(a[pivot][c]) < 1e-12) return null;
    [a[c], a[pivot]] = [a[pivot], a[c]];
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const by = a[i][c] / a[c][c];
      if (by) for (let j = c; j <= n; j++) a[i][j] -= by * a[c][j];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

/** The body of a thing is what discs so large go in, of the largest that does. */
const OPENED = [0.5, 0.92];
/** A thing is looked at as so many cells along its longer side. */
const CELLS = 72;

type Disc = { x: number; y: number; r: number };

/** The places in a thing, and the largest disc round each that is in it. */
function discsOf(outline: readonly XY[]): Disc[] {
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [wide, high] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const cell = Math.max(wide, high) / CELLS;
  const columns = Math.ceil(wide / cell);
  const rows = Math.ceil(high / cell);
  const discs: Disc[] = [];
  for (let r = 0; r < rows; r++) {
    const y = y0 + (r + 0.5) * cell;
    const cuts: number[] = [];
    outline.forEach(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length];
      if (ay > y !== by > y) cuts.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    });
    cuts.sort((p, q) => p - q);
    for (let k = 0; k + 1 < cuts.length; k += 2)
      for (let c = 0; c < columns; c++) {
        const x = x0 + (c + 0.5) * cell;
        if (x <= cuts[k] || x >= cuts[k + 1]) continue;
        let far = Number.POSITIVE_INFINITY;
        for (const [px, py] of outline)
          far = Math.min(far, (px - x) ** 2 + (py - y) ** 2);
        discs.push({ x, y, r: Math.sqrt(far) });
      }
  }
  return discs;
}

/** Points round the largest discs of a thing, a list for each of `OPENED`: its body, more and more without what is narrower. */
function bodiesOf(discs: readonly Disc[]): XY[][] {
  const most = discs.reduce((max, { r }) => Math.max(max, r), 0);
  return OPENED.map((by) =>
    discs
      .filter(({ r }) => r >= most * by)
      .flatMap(({ x, y }) =>
        ROUND.map(([c, s]): XY => [x + c * most * by, y + s * most * by]),
      ),
  );
}

/** The smallest box round a hull, however it leans. */
function boxRound(hull: readonly XY[]): XY[] {
  let best: XY[] = [];
  let least = Number.POSITIVE_INFINITY;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!d) return;
    const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    const along = hull.map(([x, y]) => x * ux + y * uy);
    const over = hull.map(([x, y]) => y * ux - x * uy);
    const [s0, s1] = [Math.min(...along), Math.max(...along)];
    const [t0, t1] = [Math.min(...over), Math.max(...over)];
    if ((s1 - s0) * (t1 - t0) >= least) return;
    least = (s1 - s0) * (t1 - t0);
    best = [
      [s0, t0],
      [s1, t0],
      [s1, t1],
      [s0, t1],
    ].map(([s, t]): XY => [s * ux - t * uy, s * uy + t * ux]);
  });
  return best;
}

/** Ways round a disc. */
const ROUND = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * 2 * Math.PI;
  return [Math.cos(angle), Math.sin(angle)] as const;
});

/** Rounds of putting it right. */
const ROUNDS = 30;

/** What a face is told by while it is fitted: eight numbers, and the face they make. */
type Shape = (q: number[]) => Fit;

/** A flat face, by its corners. */
const flatShape: Shape = (q) => [...q, 0, 0];

/**
 * A round one, the same to both sides of its axis: how far that leans (as
 * far as it goes over at `arm`), the middle, half of how wide the top and the
 * foot are, half of how far apart, and how far those bend.
 */
const roundShape =
  (arm: number): Shape =>
  ([lean, cx, cy, top, foot, half, bendTop, bendFoot]) => {
    const [dx, dy] = [-Math.sin(lean / arm), Math.cos(lean / arm)];
    const at = (across: number, down: number): XY => [
      cx + dy * across + dx * down,
      cy - dx * across + dy * down,
    ];
    return [
      ...at(-top, -half),
      ...at(top, -half),
      ...at(foot, half),
      ...at(-foot, half),
      bendTop,
      bendFoot,
    ];
  };

/** What makes a round shape of a face with corners there, its ends bent by a little. */
function roundOf(p: Fit, arm: number): number[] {
  const [dx, dy] = downOf(p);
  const [top, foot] = [
    [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2],
    [(p[4] + p[6]) / 2, (p[5] + p[7]) / 2],
  ];
  const wide = [
    Math.hypot(p[2] - p[0], p[3] - p[1]) / 2,
    Math.hypot(p[4] - p[6], p[5] - p[7]) / 2,
  ];
  const bend = (wide[0] + wide[1]) * 0.08;
  return [
    -Math.atan2(dx, dy) * arm,
    (top[0] + foot[0]) / 2,
    (top[1] + foot[1]) / 2,
    wide[0],
    wide[1],
    Math.hypot(foot[0] - top[0], foot[1] - top[1]) / 2,
    bend,
    bend,
  ];
}

/**
 * A shape moved to where the outline lies on it best. What is farther off
 * than the most of it counts for less and less, and at last for nothing: a
 * handle is none of it.
 */
function settled(
  points: Float64Array,
  from: number[],
  near: number,
  shape: Shape,
) {
  const count = from.length;
  const total = points.length / 2;
  let q = [...from];
  const off = new Float64Array(total);
  const moved = Array.from({ length: count }, () => new Float64Array(total));
  const costOf = (at: Float64Array, reach: number) => {
    let sum = 0;
    for (const d of at) {
      const r = Math.min(1, (d / reach) ** 2);
      sum += 1 - (1 - r) ** 3;
    }
    return sum;
  };
  let damp = 1e-2;
  for (let round = 0; round < ROUNDS; round++) {
    const reach = near * (2 + 16 * Math.max(0, 1 - round / 12));
    offOutline(points, drawn(shape(q)), off);
    const before = costOf(off, reach);
    for (let k = 0; k < count; k++) {
      const other = [...q];
      other[k] += 0.5;
      offOutline(points, drawn(shape(other)), moved[k]);
    }
    const a = Array.from({ length: count }, () =>
      new Array<number>(count + 1).fill(0),
    );
    for (let i = 0; i < total; i++) {
      const r = (off[i] / reach) ** 2;
      if (r >= 1) continue;
      const weight = (1 - r) ** 2;
      for (let k = 0; k < count; k++) {
        const slope = (moved[k][i] - off[i]) / 0.5;
        if (!slope) continue;
        for (let j = 0; j < count; j++)
          a[k][j] += weight * slope * ((moved[j][i] - off[i]) / 0.5);
        a[k][count] -= weight * slope * off[i];
      }
    }
    for (let k = 0; k < count; k++) a[k][k] += damp * (a[k][k] + 1);
    const step = solved(a);
    if (!step) break;
    const next = q.map((n, k) => n + step[k]);
    offOutline(points, drawn(shape(next)), moved[0]);
    if (costOf(moved[0], reach) <= before) {
      q = next;
      damp = Math.max(1e-4, damp / 3);
      if (round > 14 && Math.max(...step.map(Math.abs)) < near * 0.005) break;
    } else damp *= 6;
  }
  const p = shape(q);
  offOutline(points, drawn(p), off);
  let on = 0;
  for (const d of off) if (Math.abs(d) < near * 1.5) on++;
  return { p, on: on / total, cost: costOf(off, near * 2) / total };
}

const cornersOf = (p: Fit): Surface['corners'] => [
  [p[0], p[1]],
  [p[2], p[3]],
  [p[4], p[5]],
  [p[6], p[7]],
];

/** The other way round: what were its sides are its ends. */
const lying = (p: Fit): Fit => [...p.slice(6, 8), ...p.slice(0, 6), 0, 0];

/** How much a face and a thing have in common, of all they cover. */
function shared(line: number[], discs: readonly Disc[], cell: number) {
  const ring = Array.from(
    { length: line.length / 2 },
    (_, i): XY => [line[i * 2], line[i * 2 + 1]],
  );
  let both = 0;
  for (const { x, y } of discs) {
    let inside = false;
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
        inside = !inside;
    });
    if (inside) both++;
  }
  return both / (areaOf(ring) / cell ** 2 + discs.length - both);
}

/** Its ends bend by at least this share of how wide it is. */
const BENDS = 0.02;
/** A bent one is taken where the outline lies on it so much better than on a straight one. */
const BETTER = 0.75;
/** So much of the thing and the face are the same, or it is none: a round one may have a handle. */
const FILLS = { flat: 0.86, round: 0.84 };
/** A round one is taken too where it is so much more the thing than a flat one. */
const MORE = 0.03;
/** And so much of the outline is on a flat one. */
const ON = 0.5;

/** The two rings are seen from the same place, the foot from a little more above: it bends no more than so many times the top, and this share of its width. */
const ALIKE = 1.3;
const ABOUT = 0.04;

/** A foot that bends more than its ring can is a rounded one: its sides go on down, to where the ring is. */
function ringed(p: Fit, across: number): Fit {
  const most = ALIKE * Math.abs(p[TOP]) + ABOUT * across;
  const over = Math.abs(p[FOOT]) - most;
  if (over <= 0) return p;
  const way = Math.sign(p[FOOT]);
  const [dx, dy] = downOf(p);
  const high = Math.hypot(
    (p[4] + p[6] - p[0] - p[2]) / 2,
    (p[5] + p[7] - p[1] - p[3]) / 2,
  );
  const next = [...p];
  // Along each side, as far down as the ring went up.
  for (const [from, to] of [
    [2, 4],
    [0, 6],
  ]) {
    const [x, y] = [p[to] - p[from], p[to + 1] - p[from + 1]];
    const by = (way * over) / Math.max(1e-6, x * dx + y * dy);
    if (high > over) {
      next[to] += x * by;
      next[to + 1] += y * by;
    }
  }
  next[FOOT] = way * most;
  return next;
}

function faceIn(
  outline: readonly XY[],
  near: number,
  frame: Size,
): FoundSurface | null {
  const points = Float64Array.from(outline.flat());
  const discs = discsOf(outline);
  const cell = Math.sqrt(areaOf(outline) / Math.max(1, discs.length));
  const quad = quadOf(hullOf(outline));
  // Begun from its body too, with more and more of what sticks out of it left out.
  const bodies = bodiesOf(discs).map((body) => boxRound(hullOf(body)));
  const starts = [...(quad ? [quad] : []), ...bodies].map((each) =>
    fromTopLeft(each).flat(),
  );
  const [flat] = starts
    .map((from) => settled(points, from, near, flatShape))
    .sort((p, q) => p.cost - q.cost);
  const body = starts[starts.length - 1];
  const arm = Math.hypot(body[4] - body[0], body[5] - body[1]) / 2;
  const upright = roundOf([...body, 0, 0], arm);
  const [round] = [
    roundOf(flat.p, arm),
    upright,
    [0, ...upright.slice(1)],
    roundOf([...lying([...body, 0, 0])], arm),
  ]
    .map((from, i) => {
      const made = settled(points, from, near, roundShape(arm));
      // One that stands is likelier than one that lies.
      return { ...made, rank: made.cost * (i === 3 ? 1.3 : 1) };
    })
    .sort((p, q) => p.rank - q.rank);
  const across = Math.hypot(round.p[2] - round.p[0], round.p[3] - round.p[1]);
  const bend = Math.abs(round.p[FOOT]);
  const fills = {
    flat: shared(drawn(flat.p), discs, cell),
    round: shared(drawn(round.p), discs, cell),
  };
  if (
    bend > across * BENDS &&
    bend < across * 0.6 &&
    fills.round > FILLS.round &&
    (round.rank < flat.cost * BETTER || fills.round > fills.flat + MORE)
  ) {
    const p = ringed(round.p, across);
    const corners = cornersOf(p);
    const [tl, tr, br, bl] = corners;
    const down = downOf(p);
    // Seen from above, its front is lower at both ends: what is seen of its top is its far side.
    const top = Math.sign(p[FOOT]) * Math.abs(p[TOP]);
    const front = (a: XY, b: XY, by: number): XY => [
      (a[0] + b[0]) / 2 + down[0] * by,
      (a[1] + b[1]) / 2 + down[1] * by,
    ];
    const surface: Surface = {
      corners,
      round: [front(tl, tr, top), front(bl, br, p[FOOT])],
      frame,
    };
    if (isFace(surface)) return { surface, sure: fills.round };
  }
  const surface: Surface = { corners: cornersOf(flat.p), frame };
  return fills.flat > FILLS.flat && flat.on > ON && isFace(surface)
    ? { surface, sure: Math.min(1, flat.on, fills.flat) }
    : null;
}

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
  const points = evenly(outline, around / 180);
  const near = Math.max(0.75, Math.sqrt(areaOf(outline)) * 0.008);
  return faceIn(points, near, frame) ?? boxIn(points, frame, at);
}
