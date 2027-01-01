/*
 * A square of thresholds to part pixels by with no pattern to see: wherever
 * it is cut, the pixels under the cut are as far from each other as so many
 * can be (blue noise), and over the whole square every threshold comes as
 * often. Made once, by Ulichney's void and cluster (1993): a few points put
 * evenly, then each next one in the widest gap, its turn being its
 * threshold. Whole numbers throughout, so it is the same on every machine.
 */

/** As wide and as tall as the square is; it goes on past its edges as itself. */
export const NOISE_SIDE = 64;
const COUNT = NOISE_SIDE ** 2;
const MASK = NOISE_SIDE - 1;
/** How far a point keeps others off, and as far as that is worked out. */
const SPREAD = 1.9;
const REACH = 8;

const WIDE = REACH * 2 + 1;
const weights = () =>
  Int32Array.from({ length: WIDE ** 2 }, (_, i) => {
    const [x, y] = [(i % WIDE) - REACH, Math.floor(i / WIDE) - REACH];
    return Math.round(2 ** 20 * Math.exp(-(x * x + y * y) / (2 * SPREAD ** 2)));
  });

function make(): Uint16Array {
  const kernel = weights();
  const crowd = new Int32Array(COUNT);
  const on = new Uint8Array(COUNT);
  const set = (at: number, put: 1 | 0) => {
    on[at] = put;
    const [x, y] = [at & MASK, Math.floor(at / NOISE_SIDE)];
    const way = put ? 1 : -1;
    for (let dy = 0; dy < WIDE; dy++) {
      const row = ((y + dy - REACH) & MASK) * NOISE_SIDE;
      for (let dx = 0; dx < WIDE; dx++) {
        crowd[row + ((x + dx - REACH) & MASK)] += way * kernel[dy * WIDE + dx];
      }
    }
  };
  /** The point most crowded by others, or the gap least so. */
  const find = (among: 1 | 0) => {
    let best = -1;
    for (let i = 0; i < COUNT; i++) {
      if (on[i] !== among) continue;
      if (
        best < 0 ||
        (among ? crowd[i] > crowd[best] : crowd[i] < crowd[best])
      ) {
        best = i;
      }
    }
    return best;
  };
  // A tenth of them anywhere, moved apart until the most crowded is where the widest gap is.
  const first = Math.floor(COUNT / 10);
  let seed = 1;
  for (let put = 0; put < first; ) {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    const at = (seed >>> 12) % COUNT;
    if (on[at]) continue;
    set(at, 1);
    put++;
  }
  for (let moves = 0; moves < COUNT; moves++) {
    const from = find(1);
    set(from, 0);
    const to = find(0);
    set(to, 1);
    if (from === to) break;
  }
  const turn = new Uint16Array(COUNT);
  const start = on.slice();
  for (let left = first - 1; left >= 0; left--) {
    const at = find(1);
    set(at, 0);
    turn[at] = left;
  }
  start.forEach((put, at) => {
    if (put) set(at, 1);
  });
  for (let next = first; next < COUNT; next++) {
    const at = find(0);
    set(at, 1);
    turn[at] = next;
  }
  return turn;
}

let made: Uint16Array | null = null;

/** Each pixel's turn in the square, 0 to `NOISE_SIDE`² − 1, row by row. */
export function blueNoise(): Uint16Array {
  made ??= make();
  return made;
}
