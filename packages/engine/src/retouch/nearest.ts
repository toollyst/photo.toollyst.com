import type { Steps } from '../selection/edging/plane';

/*
 * The nearest of many points to one: a tree of halves (a k-d tree), each
 * cut where its points spread most, so whole halves too far off are never
 * looked at. Each question is answered from the points alone, nothing taken
 * from the answers to others.
 */

/** Points a leaf holds at most. */
const LEAF = 24;
/** Numbers of a point looked at before the rest. */
const HEAD = 4;
/** Points gone through in a step: some milliseconds. */
const MANY = 1 << 15;

export type Tree = {
  size: number;
  /** The points as the leaves have them, `size` numbers each, and which each was. */
  points: Float32Array;
  /** The first `HEAD` numbers of each, 0 where there are fewer. */
  heads: Float32Array;
  which: Int32Array;
  /** A node's cut: the number it is by, and where; its halves are 2n + 1 and 2n + 2. */
  by: Int8Array;
  at: Float32Array;
};

/** Puts the `middle`th smallest of `rank` from `from` to `to` in its place, the smaller before it. */
function halve(
  rank: Int32Array,
  values: Float32Array,
  size: number,
  by: number,
  from: number,
  to: number,
  middle: number,
) {
  let low = from;
  let high = to - 1;
  while (low < high) {
    const pivot = values[rank[(low + high) >> 1] * size + by];
    let i = low;
    let j = high;
    while (i <= j) {
      while (values[rank[i] * size + by] < pivot) i++;
      while (values[rank[j] * size + by] > pivot) j--;
      if (i > j) break;
      const swap = rank[i];
      rank[i++] = rank[j];
      rank[j--] = swap;
    }
    if (middle <= j) high = j;
    else if (middle >= i) low = i;
    else return;
  }
}

/** The tree of `values`, `size` numbers a point. */
export function* treeSteps(values: Float32Array, size: number): Steps<Tree> {
  const count = values.length / size;
  let depth = 0;
  while (count / 2 ** depth > LEAF) depth++;
  const nodes = 2 ** depth - 1;
  const by = new Int8Array(nodes);
  const at = new Float32Array(nodes);
  const rank = Int32Array.from({ length: count }, (_, i) => i);
  let since = 0;
  // Each node's own points, a level after another.
  const starts = new Int32Array(2 * nodes + 2);
  starts[1] = count;
  for (let node = 0; node < nodes; node++) {
    const from = starts[2 * node];
    const to = starts[2 * node + 1];
    let widest = -1;
    for (let d = 0; d < size; d++) {
      let least = Number.POSITIVE_INFINITY;
      let most = Number.NEGATIVE_INFINITY;
      // A few of them tell how far they spread.
      const step = Math.max(1, (to - from) >> 7);
      for (let i = from; i < to; i += step) {
        const value = values[rank[i] * size + d];
        if (value < least) least = value;
        if (value > most) most = value;
      }
      if (most - least > widest) {
        widest = most - least;
        by[node] = d;
      }
    }
    const middle = (from + to) >> 1;
    halve(rank, values, size, by[node], from, to, middle);
    at[node] = values[rank[middle] * size + by[node]];
    const left = 2 * node + 1;
    if (left < nodes) {
      starts.set([from, middle, middle, to], 2 * left);
    }
    since += to - from;
    if (since > MANY) {
      since = 0;
      yield;
    }
  }
  const points = new Float32Array(values.length);
  const heads = new Float32Array(count * HEAD);
  for (let i = 0; i < count; i++) {
    const from = rank[i] * size;
    points.set(values.subarray(from, from + size), i * size);
    for (let d = 0; d < Math.min(size, HEAD); d++) {
      heads[i * HEAD + d] = values[from + d];
    }
    if (i % MANY === MANY - 1) yield;
  }
  return { size, points, heads, which: rank, by, at };
}

/**
 * Asks a tree for the `most` points nearest one, but for those `without`
 * says (1, by point): they are in `which`, their squared distances in
 * `far`, the nearest first; how many there are comes back. `least()` is how
 * far the nearest of all was, those left out too. They are the very nearest,
 * unless more than `looks` points had to be looked at: where all are about
 * as far (grain), no half can be passed over, and those met by then do,
 * fewer than `most` or none.
 */
export function nearestIn(
  { size, points, heads, which, by, at }: Tree,
  most: number,
  looks = Number.POSITIVE_INFINITY,
) {
  const count = which.length;
  const nodes = by.length;
  const found = { which: new Int32Array(most), far: new Float64Array(most) };
  /** How far the point is outside the half looked at, a number at a time. */
  const out = new Float64Array(size);
  let held = 0;
  let worst = Number.POSITIVE_INFINITY;
  let least = Number.POSITIVE_INFINITY;
  const from = new Float32Array(Math.max(size, HEAD));
  let spent: Uint8Array | undefined;
  const leaf = (start: number, end: number) => {
    // Written out: this is where nearly all of the time goes.
    const f0 = from[0];
    const f1 = from[1];
    const f2 = from[2];
    const f3 = from[3];
    for (let i = start; i < end; i++) {
      // Most are let go by their first few numbers, which lie together.
      const h = i * HEAD;
      const h0 = heads[h] - f0;
      const h1 = heads[h + 1] - f1;
      const h2 = heads[h + 2] - f2;
      const h3 = heads[h + 3] - f3;
      let sum = h0 * h0 + h1 * h1 + h2 * h2 + h3 * h3;
      if (sum >= worst) continue;
      let p = i * size + HEAD;
      let d = HEAD;
      for (; d + 4 <= size; d += 4, p += 4) {
        const a = points[p] - from[d];
        const b = points[p + 1] - from[d + 1];
        const c = points[p + 2] - from[d + 2];
        const e = points[p + 3] - from[d + 3];
        sum += a * a + b * b + c * c + e * e;
        if (sum >= worst) break;
      }
      if (sum < worst) {
        for (; d < size; d++, p++) sum += (points[p] - from[d]) ** 2;
      }
      if (sum < least) least = sum;
      if (sum >= worst || spent?.[which[i]]) continue;
      let to = held < most ? held++ : most - 1;
      for (; to > 0 && found.far[to - 1] > sum; to--) {
        found.far[to] = found.far[to - 1];
        found.which[to] = found.which[to - 1];
      }
      found.far[to] = sum;
      found.which[to] = which[i];
      if (held === most) worst = found.far[most - 1];
    }
  };
  let left = 0;
  const look = (node: number, start: number, end: number, away: number) => {
    if (left <= 0) return;
    if (node >= nodes) {
      left -= end - start;
      leaf(start, end);
      return;
    }
    const middle = (start + end) >> 1;
    const d = by[node];
    const off = from[d] - at[node];
    const was = out[d];
    const past = away - was * was + off * off;
    if (off < 0) {
      look(2 * node + 1, start, middle, away);
      if (past >= worst) return;
      out[d] = off;
      look(2 * node + 2, middle, end, past);
    } else {
      look(2 * node + 2, middle, end, away);
      if (past > worst) return;
      out[d] = off;
      look(2 * node + 1, start, middle, past);
    }
    out[d] = was;
  };
  return {
    ...found,
    least: () => least,
    ask(point: Float32Array, without?: Uint8Array): number {
      from.set(point);
      spent = without;
      held = 0;
      worst = Number.POSITIVE_INFINITY;
      least = Number.POSITIVE_INFINITY;
      left = looks;
      look(0, 0, count, 0);
      return held;
    },
  };
}
