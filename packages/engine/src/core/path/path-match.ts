import {
  type Cubic,
  reversePath,
  reverseSubpath,
  segmentCount,
  segmentOf,
  splitCubic,
} from './path-edit';
import { polylineOf, walkLine } from './path-walk';
import type { PathData, PathPoint, PathXY, Subpath } from './vector-path';

/*
 * Two paths given the same subpaths and points, each still drawing what it
 * did, so one can ease into the other without folding over itself: what a
 * blend of a star and a circle goes by. Pure.
 */

/** Places along an outline two are laid on each other by. */
const PLACES = 96;

const between = (a: number, b: number) => a - b;
const apart = (a: PathXY, b: PathXY) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** What is inside an outline: positive when it goes clockwise (y down). */
function areaOf(subpath: Subpath): number {
  const line = polylineOf(subpath);
  if (!line) return 0;
  const { xs, ys } = line;
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    const j = (i + 1) % xs.length;
    sum += xs[i] * ys[j] - xs[j] * ys[i];
  }
  return sum / 2;
}

function middleOf({ points }: Subpath): PathXY {
  const sum = points.reduce(
    (all, { x, y }) => ({ x: all.x + x, y: all.y + y }),
    { x: 0, y: 0 },
  );
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** Where each point is along its outline, 0–1 of its length. */
function sharesOf(subpath: Subpath): number[] {
  const count = segmentCount(subpath);
  const lengths = Array.from({ length: count }, (_, i) => {
    const [from, c1, c2, to] = segmentOf(subpath, i) as Cubic;
    const line = polylineOf({
      closed: false,
      points: [
        { ...from, out: c1 },
        { ...to, in: c2 },
      ],
    });
    return line?.sums.at(-1) ?? 0;
  });
  const whole = lengths.reduce((a, b) => a + b, 0) || 1;
  const shares = [0];
  for (const length of lengths) {
    shares.push((shares.at(-1) as number) + length / whole);
  }
  return shares.slice(0, subpath.points.length);
}

/** Places evenly along an outline, about its middle. */
function placesOf(subpath: Subpath): PathXY[] {
  const line = polylineOf(subpath);
  const middle = middleOf(subpath);
  if (!line) return Array.from({ length: PLACES }, () => ({ x: 0, y: 0 }));
  const walk = walkLine(line);
  const last = subpath.closed ? PLACES : PLACES - 1;
  return Array.from({ length: PLACES }, (_, i) => {
    const { x, y } = walk.at((walk.length * i) / last);
    return { x: x - middle.x, y: y - middle.y };
  });
}

const gapOf = (a: PathXY[], b: PathXY[], by: number) =>
  a.reduce((sum, place, i) => sum + apart(place, b[(i + by) % b.length]), 0);

const turned = (subpath: Subpath, by: number): Subpath => ({
  ...subpath,
  points: [...subpath.points.slice(by), ...subpath.points.slice(0, by)],
});

/** A closed outline opened where it starts: its first point at its end too. */
function opened(subpath: Subpath): Subpath {
  if (!subpath.closed) return subpath;
  const [first, ...rest] = subpath.points;
  const { in: into, ...start } = first;
  const { out: _, ...end } = first;
  return {
    closed: false,
    points: [start, ...rest, { ...end, ...(into ? { in: into } : {}) }],
  };
}

/** An outline with points put in its segments at `at` (segment, 0–1 along it), drawing the same. */
function withPoints(
  subpath: Subpath,
  at: ReadonlyMap<number, readonly number[]>,
): Subpath {
  const { points, closed } = subpath;
  const out: PathPoint[] = [];
  const outOf = new Map<number, PathXY | null>();
  const into = new Map<number, PathXY | null>();
  const added = new Map<number, PathPoint[]>();
  for (const [segment, places] of at) {
    const next = (segment + 1) % points.length;
    const straight = !points[segment].out && !points[next].in;
    let rest = segmentOf(subpath, segment) as Cubic;
    let from = 0;
    const made: PathPoint[] = [];
    for (const place of [...places].sort(between)) {
      const [first, second] = splitCubic(
        rest,
        (place - from) / Math.max(1e-9, 1 - from),
      );
      if (made.length) {
        const before = made[made.length - 1];
        if (!straight) before.out = first[1];
      } else outOf.set(segment, first[1]);
      made.push(
        straight
          ? { x: first[3].x, y: first[3].y }
          : { ...first[3], in: first[2] },
      );
      rest = second;
      from = place;
    }
    if (!straight) {
      made[made.length - 1].out = rest[1];
      into.set(next, rest[2]);
    } else outOf.delete(segment);
    added.set(segment, made);
  }
  points.forEach((point, i) => {
    const leaves = outOf.get(i);
    const comes = into.get(i);
    out.push({
      ...point,
      ...(leaves ? { out: leaves } : {}),
      ...(comes ? { in: comes } : {}),
    });
    out.push(...(added.get(i) ?? []));
  });
  return { closed, points: out };
}

/**
 * Where each of the fewer points goes among the more, in order and each on
 * one of its own, as little moved as can be; the ends of an open one on
 * the ends.
 */
function pairedWith(
  few: readonly PathXY[],
  many: readonly PathXY[],
  fewAt: readonly number[],
  manyAt: readonly number[],
  closed: boolean,
): number[] {
  const [n, m] = [few.length, many.length];
  const spare = m - n;
  const cost = (i: number, j: number) =>
    apart(few[i], many[j]) + 0.25 * (fewAt[i] - manyAt[j]) ** 2;
  // best[i][k]: the first i + 1 placed, the last on i + k.
  const best = Array.from({ length: n }, () =>
    new Float64Array(spare + 1).fill(Infinity),
  );
  const came = Array.from({ length: n }, () => new Int32Array(spare + 1));
  // The first goes on the first: where the other starts was found for it.
  best[0][0] = cost(0, 0);
  for (let i = 1; i < n; i++) {
    let least = Infinity;
    let from = 0;
    for (let k = 0; k <= spare; k++) {
      if (best[i - 1][k] < least) {
        least = best[i - 1][k];
        from = k;
      }
      if (!closed && i === n - 1 && k !== spare) continue;
      best[i][k] = least + cost(i, i + k);
      came[i][k] = from;
    }
  }
  let k = 0;
  for (let j = 1; j <= spare; j++) if (best[n - 1][j] < best[n - 1][k]) k = j;
  const at = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    at[i] = i + k;
    k = came[i][k];
  }
  return at;
}

/** Two outlines, both closed or both open, with as many points each. */
function matchSubpaths(a: Subpath, b: Subpath): [Subpath, Subpath] {
  if (a.points.length > b.points.length) {
    const [q, p] = matchSubpaths(b, a);
    return [p, q];
  }
  const { closed } = a;
  let many = b;
  const [here, there] = [placesOf(a), placesOf(b)];
  if (closed) {
    // Where the other starts nearest to where this does, all round.
    let by = 0;
    let least = Infinity;
    for (let i = 0; i < PLACES; i++) {
      const gap = gapOf(here, there, i);
      if (gap < least) [by, least] = [i, gap];
    }
    const shares = sharesOf(b);
    const start = by / PLACES;
    const off = (share: number) => {
      const away = Math.abs(share - start);
      return Math.min(away, 1 - away);
    };
    let first = 0;
    shares.forEach((share, i) => {
      if (off(share) < off(shares[first])) first = i;
    });
    many = turned(b, first);
  } else if (gapOf(here, [...there].reverse(), 0) < gapOf(here, there, 0)) {
    many = reverseSubpath(b);
  }
  const [n, m] = [a.points.length, many.points.length];
  const [fewAt, manyAt] = [sharesOf(a), sharesOf(many)];
  const about = (subpath: Subpath) => {
    const middle = middleOf(subpath);
    return subpath.points.map(({ x, y }) => ({
      x: x - middle.x,
      y: y - middle.y,
    }));
  };
  const on = pairedWith(about(a), about(many), fewAt, manyAt, closed);
  const added = new Map<number, number[]>();
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const from = on[i];
    const to = i + 1 < n ? on[i + 1] : m;
    if (to - from < 2) continue;
    const begins = manyAt[from];
    const ends = to < m ? manyAt[to] : 1;
    added.set(
      i,
      Array.from({ length: to - from - 1 }, (_, k) => {
        const share =
          (manyAt[from + 1 + k] - begins) / Math.max(1e-9, ends - begins);
        // Apart still where the other's points are on one another.
        return Math.min(
          1 - 1e-4 * (to - from - k),
          Math.max(1e-4 * (k + 1), share),
        );
      }),
    );
  }
  return [withPoints(a, added), many];
}

/** An outline drawn together to one place: what one the other path hasn't grows from. */
const gathered = (subpath: Subpath, at: PathXY): Subpath => ({
  closed: subpath.closed,
  points: subpath.points.map(() => ({ x: at.x, y: at.y })),
});

const drawn = (path: PathData) =>
  path.filter(({ points }) => points.length > 1);

/**
 * `a` and `b` with the same subpaths and points, each drawing what it did.
 * The biggest outlines go with each other; one more than the other has
 * grows from a place. Null when either draws nothing.
 */
export function matchPaths(
  a: PathData,
  b: PathData,
): [PathData, PathData] | null {
  let [p, q] = [drawn(a), drawn(b)];
  if (!p.length || !q.length) return null;
  const sized = (path: PathData) =>
    path
      .map((subpath) => ({ subpath, area: areaOf(subpath) }))
      .sort((one, two) => Math.abs(two.area) - Math.abs(one.area));
  // Going round the same way: the biggest says for all, holes go against it.
  const first = sized(p)[0].area;
  const second = sized(q)[0].area;
  if (first * second < 0) q = reversePath(q) ?? q;
  const [froms, tos] = [sized(p), sized(q)];
  [p, q] = [[], []];
  const taken = new Set<number>();
  for (const { subpath, area } of froms) {
    // The nearest in size and place that goes round the same way.
    let best = -1;
    let least = Infinity;
    const middle = middleOf(subpath);
    tos.forEach((other, i) => {
      if (taken.has(i)) return;
      const gap =
        Math.abs(Math.abs(area) - Math.abs(other.area)) +
        apart(middle, middleOf(other.subpath)) +
        (area * other.area < 0 ? 10 : 0);
      if (gap < least) [best, least] = [i, gap];
    });
    if (best < 0) {
      p.push(subpath);
      q.push(gathered(subpath, middle));
      continue;
    }
    taken.add(best);
    const other = tos[best].subpath;
    const open = !subpath.closed || !other.closed;
    const [one, two] = matchSubpaths(
      open ? opened(subpath) : subpath,
      open ? opened(other) : other,
    );
    p.push(one);
    q.push(two);
  }
  tos.forEach(({ subpath }, i) => {
    if (taken.has(i)) return;
    p.push(gathered(subpath, middleOf(subpath)));
    q.push(subpath);
  });
  return [p, q];
}
