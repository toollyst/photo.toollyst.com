import { alongRow, RowRoom, upAndDown } from './nearest';
import {
  byte,
  type MaskPart,
  SQUARE,
  type Steps,
  type Stretches,
  squaresOf,
  stretchesNear,
} from './plane';

/*
 * The edge of a mask moved out or in by so many pixels, its softness kept:
 * each pixel takes the most (moving in, the least) of what is within that
 * far of it. A part of a pixel is between the two whole ones. What is all
 * in within reach is all in, and with nothing within reach a pixel stays:
 * only those between are looked round, row by row. Very far moves are told
 * by how far each pixel is from what is in by more and more.
 */

/** Moved farther than this, by levels. */
const FAR = 256;
/** What of a mask is told apart when it moves that far. */
const LEVELS = [1, 32, 64, 96, 128, 160, 192, 224, 255];
/** Moved less than this, every pixel near the edge is looked round. */
const NEAR = 2;
/** Pixels a side of a tile. */
const TILE = 16 * SQUARE;
const ROWS = 256;
/** The same of rows looked round pixel by pixel. */
const FEW = 64;

export const moveReach = (by: number) => (by ? Math.ceil(Math.abs(by)) + 2 : 0);

/** The mask, or all that it isn't: moving in is what is out moving out. */
const turned = (data: Uint8Array | Uint8ClampedArray): Uint8Array => {
  const out = new Uint8Array(data.length);
  for (let p = 0; p < out.length; p++) out[p] = 255 - data[p];
  return out;
};

/** `roughly`: under a hand that waits for it, an edge a pixel wide a little softer than it is. */
export function* edgeMoved(
  mask: MaskPart,
  by: number,
  roughly = false,
): Steps<Uint8Array> {
  if (!by) return new Uint8Array(mask.data);
  if (by > 0) return yield* wider(mask, by, roughly);
  const data = turned(mask.data);
  const out = yield* wider({ ...mask, data }, -by, roughly);
  for (let p = 0; p < out.length; p++) out[p] = 255 - out[p];
  return out;
}

function* wider(
  mask: MaskPart,
  by: number,
  roughly: boolean,
): Steps<Uint8Array> {
  const stretches = stretchesNear(squaresOf(mask), mask.width, moveReach(by));
  yield;
  return by > FAR
    ? yield* byLevels(mask, by, stretches)
    : yield* byRounds(mask, by, stretches, roughly);
}

type Round = {
  radius: number;
  /** How far it reaches along the row so far from its middle. */
  spans: Int32Array;
  /** How much of what is found in it counts. */
  share: number;
  /** The most found so far, for the pixels looked at. */
  most: Uint8Array;
};

/**
 * The rounds of whole pixels a move is made of, the smallest first: one, or
 * between the two next to it with the one before and the one after, so that an edge a pixel wide stays about that. `roughly`: between those two alone.
 */
function roundsOf(by: number, roughly: boolean): Round[] {
  const less = Math.floor(by);
  const t = by - less;
  const round = (radius: number, share: number): Round => ({
    radius: Math.max(0, radius),
    spans: Int32Array.from({ length: Math.max(0, radius) + 1 }, (_, dy) =>
      Math.floor(Math.sqrt(Math.max(0, radius) ** 2 - dy * dy)),
    ),
    share,
    most: new Uint8Array(SQUARE),
  });
  if (!t) return [round(less, 1)];
  if (roughly) return [round(less, 1 - t), round(less + 1, t)];
  // Keys' kernel at −1: sharper than Catmull and Rom's.
  const k = -1;
  const near = (d: number) => (k + 2) * d ** 3 - (k + 3) * d * d + 1;
  const far = (d: number) => k * (d ** 3 - 5 * d * d + 8 * d - 4);
  return [
    round(less - 1, far(1 + t)),
    round(less, near(t)),
    round(less + 1, near(1 - t)),
    round(less + 2, far(2 - t)),
  ];
}

/** What becomes of a pixel: nothing, or it has to be looked round. */
const STAYS = 0;
const LOOK = 1;

/** Which pixels have to be looked round; those all in by then are written. */
function* unsettled(
  mask: MaskPart,
  rounds: Round[],
  stretches: Stretches,
  out: Uint8Array,
): Steps<Uint8Array> {
  const { width, height } = mask;
  const state = new Uint8Array(width * height);
  const down = new Uint16Array(width * height);
  const near = new Int32Array(width);
  const room = new RowRoom(width);
  // Those within reach of anything, but not those within reach of all.
  for (const level of [1, 255]) {
    const { radius } = rounds[level === 1 ? rounds.length - 1 : 0];
    yield* upAndDown(mask, 'in', level, radius, stretches, down);
    for (let y = 0; y < height; y++) {
      const spans = stretches[Math.floor(y / SQUARE)];
      const row = y * width;
      for (let k = 0; k < spans.length; k += 2) {
        const begin = row + spans[k];
        const long = spans[k + 1] - spans[k];
        alongRow(down, begin, long, radius, near, -1, room);
        for (let i = 0, p = begin; i < long; i++, p++) {
          if (near[i] < 0) continue;
          if (level === 1) state[p] = LOOK;
          else {
            state[p] = STAYS;
            out[p] = 255;
          }
        }
      }
      if (y % ROWS === ROWS - 1) yield;
    }
  }
  return state;
}

/** The most within a round of `by` pixels, looked at row by row. */
function* byRounds(
  mask: MaskPart,
  by: number,
  stretches: Stretches,
  roughly: boolean,
): Steps<Uint8Array> {
  const { data, width, height } = mask;
  const out = new Uint8Array(data);
  const rounds = roundsOf(by, roughly);
  const more = rounds[rounds.length - 1].radius;
  const state =
    by > NEAR ? yield* unsettled(mask, rounds, stretches, out) : null;
  const depth = Math.floor(Math.log2(2 * more + 1)) + 1;
  const wide = TILE + 2 * more;
  /** The most of 1, 2, 4 … pixels from each on, for the rows round a tile. */
  const runs = Array.from({ length: depth }, () => new Uint8Array(wide * wide));
  for (let ty = 0; ty < height; ty += TILE) {
    for (let tx = 0; tx < width; tx += TILE) {
      const right = Math.min(width, tx + TILE);
      const bottom = Math.min(height, ty + TILE);
      const left = tx - more;
      const top = Math.max(0, ty - more);
      let read = false;
      for (let y = ty; y < bottom; y++) {
        const spans = stretches[Math.floor(y / SQUARE)];
        const row = y * width;
        for (let x = tx; x < right; x += SQUARE) {
          if (!within(spans, x)) continue;
          let [from, end] = [row + x, row + Math.min(right, x + SQUARE)];
          if (state) {
            while (from < end && !state[from]) from++;
            while (end > from && !state[end - 1]) end--;
          }
          if (from === end) continue;
          if (!read) {
            read = true;
            const last = Math.min(height, ty + TILE + more);
            runsOf(mask, runs, { left, top, bottom: last, wide });
          }
          const many = end - from;
          for (const { most } of rounds) most.fill(0);
          for (let dy = 0; dy <= more; dy++) {
            for (let way = dy ? -1 : 1; way <= 1; way += 2) {
              const line = y + way * dy;
              if (line < 0 || line >= height) continue;
              const base = (line - top) * wide + from - row - left;
              for (let k = 0; k < rounds.length; k++) {
                const { radius, spans: reach, most } = rounds[k];
                if (dy <= radius) take(runs, base, reach[dy], many, most);
              }
            }
            if ((dy & 3) === 3 && full(rounds[0].most, many)) {
              for (const { most } of rounds) most.fill(255);
              break;
            }
          }
          for (let i = 0; i < many; i++) {
            if (state && !state[from + i]) continue;
            let value = 0;
            for (let k = 0; k < rounds.length; k++) {
              value += rounds[k].most[i] * rounds[k].share;
            }
            out[from + i] = byte(value);
          }
        }
        if (read && y % FEW === FEW - 1) yield;
      }
      if (read) yield;
    }
  }
  return out;
}

/** Whether a place along a row is in one of its stretches. */
function within(spans: Int32Array, x: number): boolean {
  for (let k = 0; k < spans.length; k += 2) {
    if (x < spans[k]) return false;
    if (x < spans[k + 1]) return true;
  }
  return false;
}

/** Reads the rows round a tile: each run twice as long is the most of two. */
function runsOf(
  { data, width }: MaskPart,
  runs: Uint8Array[],
  at: { left: number; top: number; bottom: number; wide: number },
) {
  const { left, top, bottom, wide } = at;
  // Past the picture there is nothing to take.
  const from = Math.max(0, left);
  const end = Math.min(width, left + wide);
  const [first] = runs;
  for (let y = top; y < bottom; y++) {
    const to = (y - top) * wide;
    first.fill(0, to, to + wide);
    first.set(
      data.subarray(y * width + from, y * width + end),
      to + from - left,
    );
    for (let k = 1; k < runs.length; k++) {
      const [under, over] = [runs[k - 1], runs[k]];
      const half = 1 << (k - 1);
      const stop = to + wide - 2 * half;
      for (let p = to; p <= stop; p++) {
        const a = under[p];
        const b = under[p + half];
        over[p] = a > b ? a : b;
      }
    }
  }
}

const full = (values: Uint8Array, many: number) => {
  for (let i = 0; i < many; i++) if (values[i] < 255) return false;
  return true;
};

/** The most of `reach` pixels each side of `many` pixels from `base` on, into `out` where it is more. */
function take(
  runs: Uint8Array[],
  base: number,
  reach: number,
  many: number,
  out: Uint8Array,
) {
  if (reach < 0) return;
  const long = 2 * reach + 1;
  const k = 31 - Math.clz32(long);
  const run = runs[k];
  const a = base - reach;
  const b = base + reach + 1 - (1 << k);
  for (let i = 0; i < many; i++) {
    const [p, q] = [run[a + i], run[b + i]];
    const most = p > q ? p : q;
    if (most > out[i]) out[i] = most;
  }
}

/**
 * The same by how far each pixel is from what is in by each level: it is in
 * by as much as is within `by` pixels, told between two levels by how far
 * they are.
 */
function* byLevels(
  mask: MaskPart,
  by: number,
  stretches: Stretches,
): Steps<Uint8Array> {
  const { data, width, height } = mask;
  const far = Math.ceil(by) + 2;
  const none = (far + 2) ** 2;
  let before = new Uint16Array(width * height);
  let after = new Uint16Array(width * height);
  yield* upAndDown(mask, 'in', LEVELS[0], far, stretches, before);
  const [a, b] = [new Int32Array(width), new Int32Array(width)];
  const room = new RowRoom(width);
  /**
   * How much of what is up to `away` pixels off is reached, added up: all
   * to here, then less over one more. A pixel's middle is up to half a pixel
   * past where the edge is, less where the edge is soft or slants.
   */
  const whole = by - 0.4;
  const upTo = (away: number) => {
    const past = away - whole;
    if (past <= 0) return away;
    return past >= 1 ? whole + 0.5 : whole + past - (past * past) / 2;
  };
  const got = new Float32Array(width * height);
  for (let k = 1; k < LEVELS.length; k++) {
    yield* upAndDown(mask, 'in', LEVELS[k], far, stretches, after);
    const span = LEVELS[k] - (k === 1 ? 0 : LEVELS[k - 1]);
    for (let y = 0; y < height; y++) {
      const spans = stretches[Math.floor(y / SQUARE)];
      for (let s = 0; s < spans.length; s += 2) {
        const begin = y * width + spans[s];
        const long = spans[s + 1] - spans[s];
        alongRow(before, begin, long, far, a, none, room);
        alongRow(after, begin, long, far, b, none, room);
        for (let i = 0; i < long; i++) {
          if (a[i] === none) continue;
          const first = Math.sqrt(a[i]);
          const more = Math.sqrt(b[i]) - first;
          const share =
            more > 1e-3
              ? (upTo(first + more) - upTo(first)) / more
              : Math.min(1, Math.max(0, whole + 1 - first));
          got[begin + i] += span * share;
        }
      }
      if (y % ROWS === ROWS - 1) yield;
    }
    [before, after] = [after, before];
  }
  const out = new Uint8Array(data);
  for (let p = 0; p < out.length; p++) {
    const value = byte(got[p]);
    if (value > out[p]) out[p] = value;
  }
  return out;
}
