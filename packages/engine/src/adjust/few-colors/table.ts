import { linearOfOklab } from '../../core/color/color-space';
import type { Pixels } from '../../retouch/pixels';
import {
  CHROMA,
  coded,
  LAB,
  lightOf,
  nearestIn,
  type Rgb,
  SEE_THROUGH,
  seen,
} from './eye';

/*
 * The table of few colors a picture is told in: its own when it has no more,
 * else those that stand for it best by eye, with those a person keeps among
 * them. Pure: the same pixels make the same table, on any thread.
 */

/** The colors there are, by 5 bits a channel: how many pixels have each, and their mean. */
type Bins = {
  count: number;
  weight: Float64Array;
  /** Three a bin, 0–255. */
  rgb: Float64Array;
  /** Three a bin, by eye. */
  lab: Float64Array;
};

export function binsOf({ data }: Pick<Pixels, 'data'>): Bins {
  const slot = new Int32Array(1 << 15).fill(-1);
  const weight: number[] = [];
  const sums: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < SEE_THROUGH) continue;
    const key =
      ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    let at = slot[key];
    if (at < 0) {
      at = weight.length;
      slot[key] = at;
      weight.push(0);
      sums.push(0, 0, 0);
    }
    weight[at]++;
    sums[at * 3] += data[i];
    sums[at * 3 + 1] += data[i + 1];
    sums[at * 3 + 2] += data[i + 2];
  }
  const rgb = Float64Array.from(sums, (v, i) => v / weight[(i / 3) | 0]);
  const lab = new Float64Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    seen(
      Math.round(rgb[i]),
      Math.round(rgb[i + 1]),
      Math.round(rgb[i + 2]),
      lab,
      i,
    );
  }
  return { count: weight.length, weight: Float64Array.from(weight), rgb, lab };
}

/** The picture's own colors when it has no more than `most`, the commonest first; null when it has. */
export function exactColors(
  { data }: Pick<Pixels, 'data'>,
  most: number,
): Rgb[] | null {
  const counts = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < SEE_THROUGH) continue;
    const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    const had = counts.get(key);
    if (had === undefined && counts.size >= most) return null;
    counts.set(key, (had ?? 0) + 1);
  }
  return [...counts]
    .sort(([a, n], [b, m]) => m - n || a - b)
    .map(([key]) => [key >> 16, (key >> 8) & 255, key & 255]);
}

/** How often the chosen colors are moved to the middle of what is nearest them. */
const ROUNDS = 12;

/** What is read of a picture: its own colors when it has no more than a table has room for, and those it has by how many pixels have each. */
export type Read = { exact: readonly Rgb[] | null; bins: Bins };

/**
 * Up to `count` colors that stand for a picture's, `kept` among them as
 * they are: its own when it has no more; else where the colors are spread
 * widest is split first, and then each is moved to the middle of those it
 * stands for. `mixed`: shades between are mixed of them, so they reach out
 * to the picture's edges (`reach`). Ordered dark to light.
 */
export function colorTable(
  { exact: own, bins }: Read,
  count: number,
  kept: readonly Rgb[] = [],
  mixed = false,
): Rgb[] {
  const most = Math.max(1, count);
  const held = kept.slice(0, most);
  const exact = own && own.length <= most ? own : null;
  const named = new Set(held.map(String));
  const others = exact?.filter((color) => !named.has(String(color)));
  if (others && others.length + held.length <= most) {
    return byLight([...held, ...others]);
  }
  const free = most - held.length;
  if (!free || !bins.count) return byLight(held);
  // Kept out of what is chosen without them: the others stay where they are.
  const all = tableOf(bins, most, [], mixed);
  if (!held.length) return all;
  return inPlaceOf(all, held) ?? tableOf(bins, free, held, mixed);
}

/** As near as this by eye a color is the same one of a table, chosen from a picture a little other (its smaller copy, a value moved). */
const SAME = 0.03;

/** A table with each of `held` in the place of one as good as it; null when any has none. */
function inPlaceOf(all: readonly Rgb[], held: readonly Rgb[]): Rgb[] | null {
  const table = [...all];
  const labs = new Float64Array(table.length * 3);
  table.forEach(([r, g, b], i) => {
    seen(r, g, b, labs, i * 3);
  });
  const one = new Float64Array(3);
  const taken = new Set<number>();
  for (const color of held) {
    seen(...color, one, 0);
    let best = SAME;
    let at = -1;
    for (let i = 0; i < table.length; i++) {
      const off = Math.hypot(
        labs[i * 3] - one[0],
        labs[i * 3 + 1] - one[1],
        labs[i * 3 + 2] - one[2],
      );
      if (off > best || taken.has(i)) continue;
      best = off;
      at = i;
    }
    if (at < 0) return null;
    taken.add(at);
    table[at] = color;
  }
  return byLight(table);
}

/** `held`, and as many as `free` more that stand for what is nearer to none of them. */
function tableOf(
  bins: Bins,
  free: number,
  held: readonly Rgb[],
  mixed: boolean,
): Rgb[] {
  const fixed = new Float64Array(held.length * 3);
  held.forEach(([r, g, b], i) => {
    seen(r, g, b, fixed, i * 3);
  });
  const settled = settle(bins, fixed, split(bins, free));
  const centers = mixed ? reach(bins, fixed, settled) : settled;
  const made: Rgb[] = [];
  const said = new Set(held.map(String));
  for (let j = 0; j < centers.length; j += 3) {
    linearOfOklab(
      centers[j],
      centers[j + 1] / CHROMA,
      centers[j + 2] / CHROMA,
      LAB,
    );
    const color = LAB.map(coded) as [number, number, number];
    if (said.has(String(color))) continue;
    said.add(String(color));
    made.push(color);
  }
  return byLight([...held, ...made]);
}

const byLight = (colors: readonly Rgb[]): Rgb[] =>
  colors
    .map((color) => ({ color, light: lightOf(color) }))
    .sort((a, b) => a.light - b.light)
    .map(({ color }) => color);

/** So many middles to begin with: what is spread widest, by how much there is of it, cut in two where that helps most. */
function split({ count, weight, lab }: Bins, into: number): Float64Array {
  type Part = {
    from: number;
    to: number;
    channel: number;
    spread: number;
    mean: number[];
  };
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const measure = (from: number, to: number): Part => {
    let sum = 0;
    const mean = [0, 0, 0];
    for (let i = from; i < to; i++) {
      const at = order[i];
      sum += weight[at];
      for (let c = 0; c < 3; c++) mean[c] += weight[at] * lab[at * 3 + c];
    }
    for (let c = 0; c < 3; c++) mean[c] /= sum;
    const apart = [0, 0, 0];
    for (let i = from; i < to; i++) {
      const at = order[i];
      for (let c = 0; c < 3; c++) {
        apart[c] += weight[at] * (lab[at * 3 + c] - mean[c]) ** 2;
      }
    }
    const channel = apart.indexOf(Math.max(...apart));
    return { from, to, channel, spread: apart[channel], mean };
  };
  const parts = [measure(0, count)];
  while (parts.length < into) {
    let pick = -1;
    parts.forEach((part, i) => {
      if (part.to - part.from < 2 || part.spread <= 0) return;
      if (pick < 0 || part.spread > parts[pick].spread) pick = i;
    });
    if (pick < 0) break;
    const { from, to, channel, mean } = parts[pick];
    const inside = order
      .slice(from, to)
      .sort((a, b) => lab[a * 3 + channel] - lab[b * 3 + channel] || a - b);
    order.set(inside, from);
    let middle = inside.findIndex(
      (at) => lab[at * 3 + channel] > mean[channel],
    );
    if (middle <= 0) middle = inside.length >> 1;
    parts.splice(
      pick,
      1,
      measure(from, from + middle),
      measure(from + middle, to),
    );
  }
  return Float64Array.from(parts.flatMap(({ mean }) => mean));
}

/** The middles moved, each to the mean of the colors nearest it, until they stay. */
function settle(
  { count, weight, lab }: Bins,
  fixed: Float64Array,
  centers: Float64Array,
): Float64Array {
  let now = centers;
  for (let round = 0; round < ROUNDS; round++) {
    const sums = new Float64Array(now.length);
    const total = new Float64Array(now.length / 3);
    for (let i = 0; i < count; i++) {
      const near = nearestIn(lab, i * 3, fixed, now);
      if (near < 0) continue;
      total[near] += weight[i];
      for (let c = 0; c < 3; c++) {
        sums[near * 3 + c] += weight[i] * lab[i * 3 + c];
      }
    }
    let moved = 0;
    const next = now.slice();
    for (let j = 0; j < total.length; j++) {
      if (!total[j]) continue;
      for (let c = 0; c < 3; c++) {
        const to = sums[j * 3 + c] / total[j];
        moved = Math.max(moved, Math.abs(to - now[j * 3 + c]));
        next[j * 3 + c] = to;
      }
    }
    now = next;
    if (moved < 1e-4) break;
  }
  return now;
}

/** How much of the way to the farthest of what it stands for a color goes where shades are mixed. */
const REACH = 0.35;

/** Each middle moved out, from the middle of all the picture's colors, toward the farthest that way of those it stands for: a mix never goes past the colors it is of. */
function reach(
  { count, weight, lab }: Bins,
  fixed: Float64Array,
  centers: Float64Array,
): Float64Array {
  const all = [0, 0, 0];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    sum += weight[i];
    for (let c = 0; c < 3; c++) all[c] += weight[i] * lab[i * 3 + c];
  }
  const way = centers.map((v, j) => v - all[j % 3] / sum);
  const far = new Float64Array(centers.length / 3);
  for (let i = 0; i < count; i++) {
    const near = nearestIn(lab, i * 3, fixed, centers);
    if (near < 0) continue;
    const at = near * 3;
    const long = way[at] ** 2 + way[at + 1] ** 2 + way[at + 2] ** 2;
    if (!long) continue;
    let along = 0;
    for (let c = 0; c < 3; c++) {
      along += (lab[i * 3 + c] - centers[at + c]) * way[at + c];
    }
    far[near] = Math.max(far[near], along / long);
  }
  return centers.map((v, j) => v + way[j] * far[(j / 3) | 0] * REACH);
}
