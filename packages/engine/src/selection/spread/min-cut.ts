/*
 * The cheapest cut of a graph in two: what each node costs on either side,
 * and what it costs to part two that are joined. Found as the most that
 * flows from one side to the other, by two trees grown toward each other
 * and mended where they break (Boykov and Kolmogorov, "An Experimental
 * Comparison of Min-Cut/Max-Flow Algorithms", PAMI 2004). Whole numbers, so
 * it is the same everywhere. Pure.
 */

/** Pairs of joined nodes as arcs, one each way, each kept with the node it leaves. */
export type Arcs = {
  /** The first arc of each node; its last is before the next one's. */
  first: Int32Array;
  /** By arc: the node it goes to, and the one that goes back. */
  to: Int32Array;
  back: Int32Array;
  /** By pair: its arc from `a` to `b`. */
  there: Int32Array;
};

/** The arcs of `count` nodes joined in pairs: the same for every cut of the same graph. */
export function arcsOf(count: number, a: Int32Array, b: Int32Array): Arcs {
  const pairs = a.length;
  const first = new Int32Array(count + 1);
  for (let i = 0; i < pairs; i++) {
    first[a[i] + 1]++;
    first[b[i] + 1]++;
  }
  for (let i = 0; i < count; i++) first[i + 1] += first[i];
  const fill = first.slice(0, count);
  const to = new Int32Array(2 * pairs);
  const back = new Int32Array(2 * pairs);
  const there = new Int32Array(pairs);
  for (let i = 0; i < pairs; i++) {
    const out = fill[a[i]]++;
    const here = fill[b[i]]++;
    to[out] = b[i];
    to[here] = a[i];
    back[out] = here;
    back[here] = out;
    there[i] = out;
  }
  return { first, to, back, there };
}

const FREE = 0;
const IN = 1;
const OUT = 2;
/** What a node hangs on, in place of an arc. */
const NONE = -1;
const ROOT = -2;
const LOST = -3;

/**
 * Which nodes are in, 1 each. `leaning`: what a node costs left out, less
 * what it costs taken in; more than nothing leans in. `cost`: what parting
 * each pair costs. Where two cuts cost the same, the one with less in it:
 * there is one such, however it is come to. `flow` is what went from `a` to
 * `b` of each pair the last time, for costs about the same: it goes on from
 * there, and leaves what goes now in it.
 */
export function minCut(
  leaning: Int32Array,
  { first, to, back, there }: Arcs,
  cost: Int32Array,
  flow?: Int32Array,
): Uint8Array {
  const count = leaning.length;
  const pairs = cost.length;
  const left = new Int32Array(2 * pairs);
  const root = leaning.slice();
  for (let i = 0; i < pairs; i++) {
    const out = there[i];
    const here = back[out];
    left[out] = cost[i];
    left[here] = cost[i];
    const went = flow && Math.max(-cost[i], Math.min(cost[i], flow[i]));
    if (!went) continue;
    left[out] -= went;
    left[here] += went;
    root[to[here]] -= went;
    root[to[out]] += went;
  }

  const tree = new Uint8Array(count);
  const hangs = new Int32Array(count).fill(NONE);
  const far = new Int32Array(count);
  const told = new Int32Array(count);
  let time = 0;

  // Nodes to grow from, first come first served; each is in line once.
  const line = new Int32Array(count + 1);
  const waits = new Uint8Array(count);
  let [front, end] = [0, 0];
  const wait = (node: number) => {
    if (waits[node]) return;
    waits[node] = 1;
    line[end] = node;
    end = end === count ? 0 : end + 1;
  };
  for (let node = 0; node < count; node++) {
    if (!root[node]) continue;
    tree[node] = root[node] > 0 ? IN : OUT;
    hangs[node] = ROOT;
    far[node] = 1;
    wait(node);
  }

  const lost: number[] = [];
  /** What still goes along an arc in the direction a tree's flow does: from the inner side out. */
  const room = (arc: number, side: number) =>
    side === IN ? left[arc] : left[back[arc]];

  const lose = (node: number) => {
    hangs[node] = LOST;
    lost.push(node);
  };

  /** Sends all that goes along the two trees' ways that meet at an arc from an inner node to an outer one. */
  const send = (arc: number) => {
    let most = left[arc];
    const [inner, outer] = [to[back[arc]], to[arc]];
    let node = inner;
    for (; hangs[node] !== ROOT; node = to[hangs[node]]) {
      most = Math.min(most, left[back[hangs[node]]]);
    }
    most = Math.min(most, root[node]);
    for (node = outer; hangs[node] !== ROOT; node = to[hangs[node]]) {
      most = Math.min(most, left[hangs[node]]);
    }
    most = Math.min(most, -root[node]);

    left[arc] -= most;
    left[back[arc]] += most;
    for (node = inner; hangs[node] !== ROOT; ) {
      const up = hangs[node];
      left[back[up]] -= most;
      left[up] += most;
      const above = to[up];
      if (!left[back[up]]) lose(node);
      node = above;
    }
    root[node] -= most;
    if (!root[node]) lose(node);
    for (node = outer; hangs[node] !== ROOT; ) {
      const up = hangs[node];
      left[up] -= most;
      left[back[up]] += most;
      const above = to[up];
      if (!left[up]) lose(node);
      node = above;
    }
    root[node] += most;
    if (!root[node]) lose(node);
  };

  /** How far a node is from its tree's root, or 0 when it hangs on one that is lost. */
  const depth = (from: number) => {
    let steps = 0;
    let node = from;
    for (;;) {
      if (told[node] === time) {
        steps += far[node];
        break;
      }
      const up = hangs[node];
      if (up === ROOT) {
        steps++;
        told[node] = time;
        far[node] = 1;
        break;
      }
      if (up < 0) return 0;
      steps++;
      node = to[up];
    }
    // Those on the way are told, so they aren't walked again.
    let rest = steps;
    for (node = from; told[node] !== time; node = to[hangs[node]]) {
      told[node] = time;
      far[node] = rest--;
    }
    return steps;
  };

  /** Finds each lost node another to hang on, in its own tree, or lets it and what hangs on it go. */
  const mend = () => {
    time++;
    for (let i = 0; i < lost.length; i++) {
      const node = lost[i];
      const side = tree[node];
      let best = NONE;
      let least = Number.POSITIVE_INFINITY;
      for (let arc = first[node]; arc < first[node + 1]; arc++) {
        // From the other to it on the inner side; from it to the other outside.
        if (!room(back[arc], side)) continue;
        const other = to[arc];
        if (tree[other] !== side || hangs[other] === NONE) continue;
        const steps = depth(other);
        if (steps && steps < least) {
          least = steps;
          best = arc;
        }
      }
      if (best !== NONE) {
        hangs[node] = best;
        told[node] = time;
        far[node] = least + 1;
        continue;
      }
      for (let arc = first[node]; arc < first[node + 1]; arc++) {
        const other = to[arc];
        if (tree[other] !== side) continue;
        if (room(back[arc], side)) wait(other);
        const up = hangs[other];
        if (up >= 0 && to[up] === node) lose(other);
      }
      tree[node] = FREE;
      hangs[node] = NONE;
    }
    lost.length = 0;
  };

  while (front !== end) {
    const node = line[front];
    const side = tree[node];
    let met = NONE;
    if (side !== FREE) {
      for (let arc = first[node]; arc < first[node + 1]; arc++) {
        if (!room(arc, side)) continue;
        const other = to[arc];
        if (tree[other] === FREE) {
          tree[other] = side;
          hangs[other] = back[arc];
          told[other] = told[node];
          far[other] = far[node] + 1;
          wait(other);
        } else if (tree[other] !== side) {
          met = side === IN ? arc : back[arc];
          break;
        } else if (told[other] <= told[node] && far[other] > far[node]) {
          // Nearer the root by this one.
          hangs[other] = back[arc];
          told[other] = told[node];
          far[other] = far[node] + 1;
        }
      }
    }
    if (met === NONE) {
      front = front === count ? 0 : front + 1;
      waits[node] = 0;
    } else {
      // The same node goes on: more may go by it.
      send(met);
      mend();
    }
  }
  if (flow) {
    for (let i = 0; i < pairs; i++) flow[i] = cost[i] - left[there[i]];
  }
  return tree.map((side) => (side === IN ? 1 : 0));
}
