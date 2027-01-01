import { blueNoise, NOISE_SIDE } from '../../core/pixels/blue-noise';
import type { Pixels } from '../../retouch/pixels';
import { lightOf, nearestIn, type Rgb, SEE_THROUGH, seen } from './eye';

/*
 * A picture drawn in the colors of a table, the shades between mixed of
 * them. Which color is near is judged by eye (`eye.ts`), and what a mix
 * comes to is held to the picture's own numbers, so a screen that shrinks it
 * shows the picture it was. Pure: the same pixels make the same mix.
 */

/** How the shades the table lacks are mixed of its colors: not, evenly, each pixel's rest handed on to the next, or in a woven pattern. */
export type Mixing = 'none' | 'even' | 'spread' | 'woven';

/**
 * Where in a table a color itself is (`placeOf`), −1 when it isn't one of
 * it; and by 6 bits a channel where one may be (`near`), told at a glance:
 * most of a picture is nowhere near.
 */
function placesIn(table: readonly Rgb[]) {
  const own = new Map(
    table.map(([r, g, b], i) => [(r << 16) | (g << 8) | b, i]),
  );
  const near = new Uint8Array(1 << 18);
  for (const [r, g, b] of table) near[keyOf(r, g, b)] = 1;
  const placeOf = (r: number, g: number, b: number): number =>
    own.get((r << 16) | (g << 8) | b) ?? -1;
  return { near, placeOf };
}

/** A color by 6 bits a channel. */
const keyOf = (r: number, g: number, b: number) =>
  ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);

/**
 * The nearest color of a table by eye, remembered by so many bits a
 * channel: `at` what is known, by key, and `find` what isn't yet.
 */
function nearestBy(table: readonly Rgb[], bits: 5 | 6) {
  const at = new Int16Array(1 << (bits * 3)).fill(-1);
  const colors = new Float64Array(table.length * 3);
  table.forEach(([r, g, b], i) => {
    seen(r, g, b, colors, i * 3);
  });
  const one = new Float64Array(3);
  const none = new Float64Array(0);
  const mask = (1 << bits) - 1;
  const levels = 1 << (8 - bits);
  const find = (key: number): number => {
    seen(
      (key >> (bits * 2)) * levels + levels / 2,
      ((key >> bits) & mask) * levels + levels / 2,
      (key & mask) * levels + levels / 2,
      one,
      0,
    );
    at[key] = nearestIn(one, 0, none, colors);
    return at[key];
  };
  return { at, find };
}

/** The nearest color of a table by eye; a color of the table is itself, however near another is. */
export function nearestColor(table: readonly Rgb[]) {
  const { at, find } = nearestBy(table, 6);
  const { near, placeOf } = placesIn(table);
  return (r: number, g: number, b: number): number => {
    const key = keyOf(r, g, b);
    if (near[key]) {
      const exact = placeOf(r, g, b);
      if (exact >= 0) return exact;
    }
    return at[key] >= 0 ? at[key] : find(key);
  };
}

/** So many picks stand for a shade: what they come to is it, to a part in so many of how far the table's colors are apart. */
const PICKS = 64;

/** What a shade comes to is worked out every so many levels of a channel, 0 to 256: closer together for a picture that stays than for one a hand moves. */
const STEP = { fine: 4, quick: 8 } as const;

/** How far off in the square of turns the second of a pixel's is. */
const [APART_ACROSS, APART_DOWN] = [29, 37];

/** An 8 × 8 weave: each place its turn, 0–63. */
const WEAVE = Uint8Array.from({ length: 64 }, (_, i) => {
  const [x, y] = [i & 7, i >> 3];
  let turn = 0;
  for (let bit = 0; bit < 3; bit++) {
    const [a, b] = [(x >> bit) & 1, (y >> bit) & 1];
    turn |= ((a ^ b) * 2 + b) << (2 * (2 - bit));
  }
  return turn;
});

/** So far past black and white what is handed on goes: lost at once, a mix near them would be off; kept for ever, it would run on into what comes next. */
const PAST = 96;

const within = (v: number) =>
  v < -PAST * 256
    ? -PAST * 256
    : v > (255 + PAST) * 256
      ? (255 + PAST) * 256
      : v;

/** A level of 256ths of one. */
const level = (v: number) => (v < 0 ? 0 : v > 65280 ? 255 : (v + 128) >> 8);

const cut = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);

/**
 * Each pixel of a picture as the color of `table` it is drawn in; 255 past
 * the table's end for a see-through one (`table.length`). `amount` (0–1):
 * how much of what a color is off is made up for by those round it. `quick`:
 * shades a little less true, in half the time.
 */
export function inColors(
  pixels: Pixels,
  table: readonly Rgb[],
  {
    mixing,
    amount = 1,
    quick = false,
  }: { mixing: Mixing; amount?: number; quick?: boolean },
): Uint16Array {
  if (mixing === 'none' || amount <= 0 || table.length < 2) {
    return eachPixel(pixels, table.length, nearestColor(table));
  }
  return mixing === 'spread'
    ? spreadOut(pixels, table, amount)
    : inTurns(pixels, table, amount, mixing, STEP[quick ? 'quick' : 'fine']);
}

function eachPixel(
  { data }: Pixels,
  clear: number,
  pick: (r: number, g: number, b: number) => number,
): Uint16Array {
  const out = new Uint16Array(data.length / 4);
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    out[p] =
      data[i + 3] < SEE_THROUGH
        ? clear
        : pick(data[i], data[i + 1], data[i + 2]);
  }
  return out;
}

/**
 * A shade as the colors that come to it, and each pixel takes the one of
 * them its place has the turn of: no pixel waits for another, and there is
 * no grain that runs one way.
 */
function inTurns(
  { data, width, height }: Pixels,
  table: readonly Rgb[],
  amount: number,
  mixing: 'even' | 'woven',
  step: number,
): Uint16Array {
  const steps = 256 / step + 1;
  const across = steps ** 2;
  const { at: known, find } = nearestBy(table, 5);
  /** Each color's place from dark to light. */
  const rank = new Uint16Array(table.length);
  table
    .map((color, i) => ({ i, light: lightOf(color) }))
    .sort((a, b) => a.light - b.light)
    .forEach(({ i }, place) => {
      rank[i] = place;
    });
  const flat = Float64Array.from(table.flat());
  const { near, placeOf } = placesIn(table);
  /** By every `step` of a channel, where in `made` the colors that come to it are, dark to light. */
  const slot = new Int32Array(steps ** 3).fill(-1);
  const made = new Uint8Array(slot.length * PICKS);
  let filled = 0;
  const times = new Uint8Array(table.length);
  /** The colors picked for the shade at hand, dark to light. */
  const picked = new Uint16Array(PICKS);
  const picksOf = (key: number): number => {
    const r = Math.min(255, Math.floor(key / across) * step);
    const g = Math.min(255, (Math.floor(key / steps) % steps) * step);
    const b = Math.min(255, (key % steps) * step);
    let count = 0;
    let offR = 0;
    let offG = 0;
    let offB = 0;
    for (let i = 0; i < PICKS; i++) {
      const at =
        ((cut(r + offR * amount) >> 3) << 10) |
        ((cut(g + offG * amount) >> 3) << 5) |
        (cut(b + offB * amount) >> 3);
      const near = known[at] >= 0 ? known[at] : find(at);
      if (times[near]++ === 0) {
        let to = count++;
        for (; to > 0 && rank[picked[to - 1]] > rank[near]; to--) {
          picked[to] = picked[to - 1];
        }
        picked[to] = near;
      }
      offR += r - flat[near * 3];
      offG += g - flat[near * 3 + 1];
      offB += b - flat[near * 3 + 2];
    }
    const from = filled;
    for (let i = 0; i < count; i++) {
      const color = picked[i];
      for (let n = times[color]; n > 0; n--) made[filled++] = color;
      times[color] = 0;
    }
    slot[key] = from;
    return from;
  };
  const out = new Uint16Array(width * height);
  // Its loop by itself: what it reads at every pixel is no one else's to change.
  takeTurns(
    out,
    width,
    new Uint32Array(data.buffer, data.byteOffset, out.length),
    {
      step,
      turns: turnsBy(mixing, step),
      near,
      placeOf,
      slot,
      made,
      picksOf,
      clear: table.length,
    },
  );
  return out;
}

/** Each pixel, a word with its red lowest, as the one of its shade's picks that its place has the turn of. */
function takeTurns(
  out: Uint16Array,
  width: number,
  words: Uint32Array,
  {
    step,
    turns,
    near,
    placeOf,
    slot,
    made,
    picksOf,
    clear,
  }: {
    step: number;
    turns: Uint16Array;
    near: Uint8Array;
    placeOf: (r: number, g: number, b: number) => number;
    slot: Int32Array;
    made: Uint8Array;
    picksOf: (key: number) => number;
    clear: number;
  },
) {
  const shift = Math.log2(step);
  const steps = 256 / step + 1;
  const across = steps ** 2;
  const wrap = NOISE_SIDE - 1;
  const height = out.length / width;
  for (let y = 0, p = 0; y < height; y++) {
    const row = (y & wrap) * NOISE_SIDE;
    for (let x = 0; x < width; x++, p++) {
      const word = words[p];
      if (word >>> 24 < SEE_THROUGH) {
        out[p] = clear;
        continue;
      }
      const r = word & 255;
      const g = (word >> 8) & 255;
      const b = (word >> 16) & 255;
      if (near[keyOf(r, g, b)]) {
        const exact = placeOf(r, g, b);
        if (exact >= 0) {
          out[p] = exact;
          continue;
        }
      }
      const turn = turns[row + (x & wrap)];
      const part = turn >> 8;
      const key =
        ((r + part) >> shift) * across +
        ((g + part) >> shift) * steps +
        ((b + part) >> shift);
      const known = slot[key];
      out[p] = made[(known >= 0 ? known : picksOf(key)) + (turn & 255)];
    }
  }
}

/**
 * Each place's turn among a shade's picks, in the low byte; and in the high
 * one how far between two steps a level still goes to the lower: what lies
 * between them is in how often the next one comes, by the turns of
 * elsewhere in the square, so the two don't go together.
 */
function turnsBy(mixing: 'even' | 'woven', step: number): Uint16Array {
  const noise = blueNoise();
  const wrap = NOISE_SIDE - 1;
  return Uint16Array.from(noise, (own, i) => {
    const [x, y] = [i & wrap, Math.floor(i / NOISE_SIDE)];
    const turn =
      mixing === 'even'
        ? Math.floor((own * PICKS) / noise.length)
        : WEAVE[(y & 7) * 8 + (x & 7)];
    const other =
      noise[
        ((y + APART_DOWN) & wrap) * NOISE_SIDE + ((x + APART_ACROSS) & wrap)
      ];
    return turn | (Math.floor((other * step) / noise.length) << 8);
  });
}

/** What each pixel is off by is handed to those after it (Floyd and Steinberg's shares), one row there and the next back. */
function spreadOut(
  { data, width, height }: Pixels,
  table: readonly Rgb[],
  amount: number,
): Uint16Array {
  const { at: known, find } = nearestBy(table, 5);
  const { near: maybe, placeOf } = placesIn(table);
  const flat = Int32Array.from(table.flat(), (v) => v * 256);
  const share = Math.round(amount * 256);
  const out = new Uint16Array(width * height);
  const wide = (width + 2) * 3;
  // What is handed on, in whole parts of a level: a 4096th, for shares of a 16th of a 256th.
  let now = new Int32Array(wide);
  let next = new Int32Array(wide);
  for (let y = 0; y < height; y++) {
    const way = y % 2 ? -1 : 1;
    const ahead = way * 3;
    for (let n = 0; n < width; n++) {
      const x = way > 0 ? n : width - 1 - n;
      const p = y * width + x;
      const i = p * 4;
      if (data[i + 3] < SEE_THROUGH) {
        out[p] = table.length;
        continue;
      }
      const e = (x + 1) * 3;
      const r = within(data[i] * 256 + (now[e] >> 4));
      const g = within(data[i + 1] * 256 + (now[e + 1] >> 4));
      const b = within(data[i + 2] * 256 + (now[e + 2] >> 4));
      const cr = level(r);
      const cg = level(g);
      const cb = level(b);
      let near = maybe[keyOf(cr, cg, cb)] ? placeOf(cr, cg, cb) : -1;
      if (near < 0) {
        const at = ((cr >> 3) << 10) | ((cg >> 3) << 5) | (cb >> 3);
        near = known[at] >= 0 ? known[at] : find(at);
      }
      out[p] = near;
      const offR = ((r - flat[near * 3]) * share) >> 8;
      const offG = ((g - flat[near * 3 + 1]) * share) >> 8;
      const offB = ((b - flat[near * 3 + 2]) * share) >> 8;
      now[e + ahead] += offR * 7;
      now[e + ahead + 1] += offG * 7;
      now[e + ahead + 2] += offB * 7;
      next[e - ahead] += offR * 3;
      next[e - ahead + 1] += offG * 3;
      next[e - ahead + 2] += offB * 3;
      next[e] += offR * 5;
      next[e + 1] += offG * 5;
      next[e + 2] += offB * 5;
      next[e + ahead] += offR;
      next[e + ahead + 1] += offG;
      next[e + ahead + 2] += offB;
    }
    [now, next] = [next, now];
    next.fill(0);
  }
  return out;
}
