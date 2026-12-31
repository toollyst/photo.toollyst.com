import {
  type Cubic,
  cubicAt,
  deletePoint,
  segmentCount,
  segmentOf,
  setPointSmooth,
  splitCubic,
} from './path-edit';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Illustrator's hand tools on a path's points: the Path Eraser takes away
 * the parts of a path a drag passes over (a closed path opens there, an
 * open one may fall in pieces), and the Smooth tool smooths the part it
 * passes over (its points made smooth, then those it can lose without
 * the curve moving more than a tolerance taken out). Pure, in whatever
 * units the path and the drag share (the window's pixels).
 */

const EPSILON = 1e-9;

/** How far `p` is from the drag's polyline. */
function distanceTo(drag: readonly PathXY[], p: PathXY): number {
  if (drag.length === 1) return Math.hypot(p.x - drag[0].x, p.y - drag[0].y);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < drag.length; i++) {
    const a = drag[i];
    const b = drag[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const span = dx * dx + dy * dy;
    const t =
      span < EPSILON
        ? 0
        : Math.min(
            1,
            Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span),
          );
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}

const cubicLength = (curve: Cubic) => {
  let length = 0;
  let last = curve[0];
  for (let i = 1; i <= 16; i++) {
    const at = cubicAt(curve, i / 16);
    length += Math.hypot(at.x - last.x, at.y - last.y);
    last = at;
  }
  return length;
};

/** The part of a cubic from `t0` to `t1`. */
function partOf(curve: Cubic, t0: number, t1: number): Cubic {
  if (t0 <= EPSILON && t1 >= 1 - EPSILON) return curve;
  const [, tail] = t0 > EPSILON ? splitCubic(curve, t0) : [null, curve];
  if (t1 >= 1 - EPSILON) return tail;
  const [head] = splitCubic(tail, (t1 - t0) / (1 - t0));
  return head;
}

/**
 * The stretches of a cubic (as `[t0, t1]`) outside the eraser: sampled
 * about every pixel, each edge found again by halving.
 */
function keptStretches(
  curve: Cubic,
  inside: (p: PathXY) => boolean,
): [number, number][] {
  const steps = Math.min(512, Math.max(8, Math.ceil(cubicLength(curve))));
  const edge = (from: number, to: number) => {
    // `from` is on one side, `to` on the other: halve toward the edge.
    const fromIn = inside(cubicAt(curve, from));
    let [a, b] = [from, to];
    for (let i = 0; i < 20; i++) {
      const middle = (a + b) / 2;
      if (inside(cubicAt(curve, middle)) === fromIn) a = middle;
      else b = middle;
    }
    return (a + b) / 2;
  };
  const kept: [number, number][] = [];
  let start: number | null = inside(curve[0]) ? null : 0;
  let last = 0;
  let lastIn = inside(curve[0]);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const now = inside(cubicAt(curve, t));
    if (now !== lastIn) {
      const at = edge(last, t);
      if (now) {
        if (start !== null && at > start + EPSILON) kept.push([start, at]);
        start = null;
      } else start = at;
    }
    last = t;
    lastIn = now;
  }
  if (start !== null && 1 > start + EPSILON) kept.push([start, 1]);
  return kept;
}

/** Points for a chain of cubics, each joined to the next. */
function pointsOfCubics(curves: Cubic[]): PathPoint[] {
  const made: PathPoint[] = [];
  const handle = (anchor: PathXY, at: PathXY) =>
    Math.hypot(at.x - anchor.x, at.y - anchor.y) < EPSILON
      ? undefined
      : { x: at.x, y: at.y };
  curves.forEach(([p0, c1, c2, p3], index) => {
    if (index === 0) {
      const out = handle(p0, c1);
      made.push({ x: p0.x, y: p0.y, ...(out ? { out } : {}) });
    } else {
      const out = handle(p0, c1);
      if (out) made[made.length - 1].out = out;
    }
    const into = handle(p3, c2);
    made.push({ x: p3.x, y: p3.y, ...(into ? { in: into } : {}) });
  });
  return made;
}

/**
 * The Path Eraser: `path` with what lies within `radius` of the drag taken
 * out. A closed subpath touched opens where it is cut; an open one keeps
 * its pieces. Null when the drag touches nothing; an empty path when it
 * takes all.
 */
export function erasePathAlong(
  path: PathData,
  drag: readonly PathXY[],
  radius: number,
): PathData | null {
  if (!drag.length || !(radius > 0)) return null;
  const inside = (p: PathXY) => distanceTo(drag, p) <= radius;
  let touched = false;
  const made: PathData = [];
  for (const subpath of path) {
    const count = segmentCount(subpath);
    if (!count) {
      if (subpath.points.some(inside)) touched = true;
      else made.push(subpath);
      continue;
    }
    // Pieces as runs of cubics; a new run where something was taken out.
    const runs: Cubic[][] = [];
    let open = false;
    let cut = false;
    let fromStart = false;
    for (let index = 0; index < count; index++) {
      const curve = segmentOf(subpath, index) as Cubic;
      const stretches = keptStretches(curve, inside);
      const whole =
        stretches.length === 1 &&
        stretches[0][0] <= EPSILON &&
        stretches[0][1] >= 1 - EPSILON;
      if (!whole) cut = true;
      if (!stretches.length) open = false;
      for (const [t0, t1] of stretches) {
        const part = partOf(curve, t0, t1);
        if (t0 <= EPSILON && open) runs[runs.length - 1].push(part);
        else {
          if (index === 0 && t0 <= EPSILON) fromStart = true;
          runs.push([part]);
        }
        open = t1 >= 1 - EPSILON;
      }
    }
    if (!cut) {
      made.push(subpath);
      continue;
    }
    touched = true;
    // A closed subpath's last run goes on into its first.
    if (subpath.closed && runs.length > 1 && open && fromStart) {
      const last = runs.pop() as Cubic[];
      runs[0] = [...last, ...runs[0]];
    }
    for (const run of runs) {
      // A sliver the eraser's edge leaves is no piece.
      if (run.reduce((sum, curve) => sum + cubicLength(curve), 0) < 0.5) {
        continue;
      }
      made.push({ closed: false, points: pointsOfCubics(run) });
    }
  }
  return touched ? made : null;
}

/** Samples along a subpath's segments from point `from` to point `to` (by index, wrapping). */
function stretchSamples(subpath: Subpath, from: number, to: number) {
  const count = subpath.points.length;
  const samples: PathXY[] = [];
  for (let i = from; i !== to; i = (i + 1) % count) {
    const curve = segmentOf(subpath, i);
    if (!curve) break;
    for (let k = 0; k < 24; k++) samples.push(cubicAt(curve, k / 24));
  }
  return samples;
}

/** The furthest any of `samples` lies from the curve of `subpath` between two points. */
function strayFrom(
  samples: PathXY[],
  subpath: Subpath,
  from: number,
  to: number,
) {
  const near = stretchSamples(subpath, from, to);
  near.push(subpath.points[to]);
  let most = 0;
  for (const p of samples) {
    let best = Number.POSITIVE_INFINITY;
    for (const q of near)
      best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
    most = Math.max(most, best);
  }
  return most;
}

/**
 * The Smooth tool: the points of `path` within `radius` of the drag made
 * smooth, then each of them the curve can lose while staying within
 * `tolerance` of where it ran taken out (the one that moves it least
 * first). An open subpath keeps its ends. Null when the drag changes
 * nothing.
 */
export function smoothPathAlong(
  path: PathData,
  drag: readonly PathXY[],
  radius: number,
  tolerance: number,
): PathData | null {
  if (!drag.length || !(radius > 0)) return null;
  const near = (p: PathXY) => distanceTo(drag, p) <= radius;
  let made: PathData = path;
  let changed = false;
  for (let s = 0; s < made.length; s++) {
    const { closed, points } = made[s];
    const inner = (i: number) =>
      closed ? points.length > 2 : i > 0 && i < points.length - 1;
    // Smooth where it passed.
    for (let i = 0; i < points.length; i++) {
      if (!inner(i) || !near(points[i])) continue;
      const smoothed = setPointSmooth(made, s, i, true);
      if (smoothed) {
        made = smoothed;
        changed = true;
      }
    }
    // Then fewer points, while the curve stays where it ran.
    for (;;) {
      const subpath = made[s];
      const count = subpath.points.length;
      if (count < (subpath.closed ? 4 : 3)) break;
      let best: { index: number; stray: number; path: PathData } | null = null;
      for (let i = 0; i < count; i++) {
        const at = subpath.points[i];
        const ends = subpath.closed ? true : i > 0 && i < count - 1;
        if (!ends || !near(at)) continue;
        const before = (i - 1 + count) % count;
        const after = (i + 1) % count;
        const lost = deletePoint(made, s, i);
        if (!lost || lost.length !== made.length) continue;
        const original = stretchSamples(subpath, before, after);
        const kept = lost[s];
        const was = (j: number) => (j > i ? j - 1 : j);
        const stray = strayFrom(original, kept, was(before), was(after));
        if (stray <= tolerance && (!best || stray < best.stray)) {
          best = { index: i, stray, path: lost };
        }
      }
      if (!best) break;
      made = best.path;
      changed = true;
    }
  }
  return changed ? made : null;
}
