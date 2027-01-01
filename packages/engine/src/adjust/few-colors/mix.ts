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
  // A bit each: small enough to be at hand for every pixel.
  const near = new Uint32Array(1 << 13);
  for (const [r, g, b] of table) {
    const key = keyOf(r, g, b);
    near[key >> 5] |= 1 << (key & 31);
  }
  const placeOf = (r: number, g: number, b: number): number =>
    own.get((r << 16) | (g << 8) | b) ?? -1;
  return { near, placeOf };
}

const isNear = (near: Uint32Array, key: number) =>
  ((near[key >> 5] >>> (key & 31)) & 1) === 1;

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
    if (isNear(near, key)) {
      const exact = placeOf(r, g, b);
      if (exact >= 0) return exact;
    }
    return at[key] >= 0 ? at[key] : find(key);
  };
}

/**
 * How true a shade is: so many `picks` stand for it (what they come to is it,
 * to a part in so many of how far the table's colors are apart), and it is
 * worked out every `step` levels of a channel, 0 to 256. Finer for a
 * picture that stays than for one a hand moves.
 */
type Fine = { picks: 32 | 64; step: 4 | 8 };
const FINE: Fine = { picks: 64, step: 4 };
const QUICK: Fine = { picks: 32, step: 8 };
/** As many turns as a weave has. */
const TURNS = 64;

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

const cut = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * Each pixel of a picture as the color of `table` it is drawn in; 255 past
 * the table's end for a see-through one (`table.length`). `amount` (0–1):
 * how much of what a color is off is made up for by those round it. `laid`:
 * the picture's shades (`shadesIn`), for one drawn again and again.
 */
export function inColors(
  pixels: Pixels,
  table: readonly Rgb[],
  {
    mixing,
    amount = 1,
    laid,
  }: { mixing: Mixing; amount?: number; laid?: Laid },
): Uint16Array {
  if (mixing === 'none' || amount <= 0 || table.length < 2) {
    return eachPixel(pixels, table.length, nearestColor(table));
  }
  return mixing === 'spread'
    ? spreadOut(pixels, table, amount)
    : inTurns(pixels, table, amount, laid ?? new Shades(mixing, FINE));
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

/** A pixel a word, its red lowest. */
const wordsOf = ({ data }: Pixels) =>
  new Uint32Array(data.buffer, data.byteOffset, data.length / 4);

/** A see-through pixel's place among the picks. */
const CLEAR = 2 ** 32 - 1;

/**
 * The shades a picture has, every `step` of a channel, numbered as they
 * come; and each pixel's place among the picks there are of
 * each: its shade's, and there the one whose turn its place has. No table is
 * asked, so they stay as the colors are changed.
 */
class Shades {
  /** By number, what each is (`from`). */
  readonly all: number[] = [];
  private readonly numbers: Int32Array;
  private readonly turns: Uint16Array;
  private readonly across: number;

  constructor(
    mixing: 'even' | 'woven',
    readonly fine: Fine,
  ) {
    this.across = 256 / fine.step + 1;
    this.numbers = new Int32Array(this.across ** 3).fill(-1);
    this.turns = turnsBy(mixing, fine);
  }

  /** A shade's own color. */
  from(number: number): Rgb {
    const key = this.all[number];
    const level = (at: number) => Math.min(255, at * this.fine.step);
    return [
      level(Math.floor(key / this.across ** 2)),
      level(Math.floor(key / this.across) % this.across),
      level(key % this.across),
    ];
  }

  /** The places of rows of a picture, its first being row `y` of it all. */
  lay(words: Uint32Array, width: number, y: number, into: Uint32Array) {
    const { all, numbers, turns, across: steps } = this;
    const { picks } = this.fine;
    const across = steps ** 2;
    const shift = Math.log2(this.fine.step);
    const wrap = NOISE_SIDE - 1;
    const rows = words.length / width;
    for (let j = 0, p = 0; j < rows; j++) {
      const row = ((y + j) & wrap) * NOISE_SIDE;
      for (let x = 0; x < width; x++, p++) {
        const word = words[p];
        if (word >>> 24 < SEE_THROUGH) {
          into[p] = CLEAR;
          continue;
        }
        const turn = turns[row + (x & wrap)];
        const part = turn >> 8;
        const key =
          (((word & 255) + part) >> shift) * across +
          ((((word >> 8) & 255) + part) >> shift) * steps +
          ((((word >> 16) & 255) + part) >> shift);
        let number = numbers[key];
        if (number < 0) {
          number = all.length;
          numbers[key] = number;
          all.push(key);
        }
        into[p] = number * picks + (turn & 255);
      }
    }
  }
}

/** A picture's shades and each pixel's place among their picks. */
export type Laid = { shades: Shades; at: Uint32Array };

/** A picture's shades, a little coarser than those one that stays is drawn in: for one drawn again at every move of a hand. */
export function shadesIn(pixels: Pixels, mixing: 'even' | 'woven'): Laid {
  const shades = new Shades(mixing, QUICK);
  const words = wordsOf(pixels);
  const at = new Uint32Array(words.length);
  shades.lay(words, pixels.width, 0, at);
  return { shades, at };
}

/** So many rows at a time are laid and drawn where they aren't laid already. */
const ROWS = 64;

/**
 * A shade as the colors that come to it, and each pixel takes the one of
 * them its place has the turn of: no pixel waits for another, and there is
 * no grain that runs one way.
 */
function inTurns(
  pixels: Pixels,
  table: readonly Rgb[],
  amount: number,
  laid: Laid | Shades,
): Uint16Array {
  const { width } = pixels;
  const words = wordsOf(pixels);
  const out = new Uint16Array(words.length);
  const own = placesIn(table);
  const shades = laid instanceof Shades ? laid : laid.shades;
  const picks = new Picks(table, amount);
  if (!(laid instanceof Shades)) {
    picks.take(shades);
    takeTurns(out, words, laid.at, picks.made, own, table.length);
    return out;
  }
  const at = new Uint32Array(width * ROWS);
  for (let y = 0; y * width < words.length; y += ROWS) {
    const rows = words.subarray(y * width, (y + ROWS) * width);
    shades.lay(rows, width, y, at);
    picks.take(shades);
    const into = out.subarray(y * width, (y + ROWS) * width);
    takeTurns(into, rows, at, picks.made, own, table.length);
  }
  return out;
}

/** The colors that come to each shade, dark to light, one shade after the other. */
class Picks {
  made = new Uint8Array(1 << 16);
  private taken = 0;
  private readonly flat: Int32Array;
  /** How much is made up for, in 256ths. */
  private readonly share: number;
  /** Each color's place from dark to light. */
  private readonly rank: Uint16Array;
  private readonly nearest: ReturnType<typeof nearestBy>;
  private readonly times: Uint8Array;
  /** The colors picked for the shade at hand, dark to light. */
  private readonly picked = new Uint16Array(FINE.picks);

  constructor(table: readonly Rgb[], amount: number) {
    this.flat = Int32Array.from(table.flat());
    this.share = Math.round(amount * 256);
    this.nearest = nearestBy(table, 5);
    this.times = new Uint8Array(table.length);
    this.rank = new Uint16Array(table.length);
    table
      .map((color, i) => ({ i, light: lightOf(color) }))
      .sort((a, b) => a.light - b.light)
      .forEach(({ i }, place) => {
        this.rank[i] = place;
      });
  }

  /** Those of the shades there are by now and weren't before. */
  take(shades: Shades) {
    const count = shades.all.length;
    const { picks } = shades.fine;
    if (count * picks > this.made.length) {
      const larger = new Uint8Array(
        Math.max(count * picks, this.made.length * 2),
      );
      larger.set(this.made);
      this.made = larger;
    }
    for (; this.taken < count; this.taken++) {
      this.pick(shades.from(this.taken), this.taken * picks, picks);
    }
  }

  private pick([r, g, b]: Rgb, from: number, picks: number) {
    const { made, flat, rank, times, picked, share } = this;
    const { at: known, find } = this.nearest;
    let count = 0;
    let offR = 0;
    let offG = 0;
    let offB = 0;
    for (let i = 0; i < picks; i++) {
      const at =
        ((cut(r + ((offR * share) >> 8)) >> 3) << 10) |
        ((cut(g + ((offG * share) >> 8)) >> 3) << 5) |
        (cut(b + ((offB * share) >> 8)) >> 3);
      let near = known[at];
      if (near < 0) near = find(at);
      if (times[near] === 0) {
        let to = count++;
        for (; to > 0 && rank[picked[to - 1]] > rank[near]; to--) {
          picked[to] = picked[to - 1];
        }
        picked[to] = near;
      }
      times[near]++;
      const color = near * 3;
      offR += r - flat[color];
      offG += g - flat[color + 1];
      offB += b - flat[color + 2];
    }
    for (let i = 0, to = from; i < count; i++) {
      const color = picked[i];
      for (let n = times[color]; n > 0; n--) made[to++] = color;
      times[color] = 0;
    }
  }
}

/** Each pixel as the pick at its place; one that is a color of the table, as itself. */
function takeTurns(
  out: Uint16Array,
  words: Uint32Array,
  at: Uint32Array,
  made: Uint8Array,
  { near, placeOf }: ReturnType<typeof placesIn>,
  clear: number,
) {
  for (let p = 0; p < out.length; p++) {
    const place = at[p];
    if (place === CLEAR) {
      out[p] = clear;
      continue;
    }
    const word = words[p];
    const r = word & 255;
    const g = (word >> 8) & 255;
    const b = (word >> 16) & 255;
    const exact = isNear(near, keyOf(r, g, b)) ? placeOf(r, g, b) : -1;
    out[p] = exact >= 0 ? exact : made[place];
  }
}

/**
 * Each place's turn among a shade's picks, in the low byte; and in the high
 * one how far between two steps a level still goes to the lower: what lies
 * between them is in how often the next one comes, by the turns of
 * elsewhere in the square, so the two don't go together.
 */
function turnsBy(mixing: 'even' | 'woven', { picks, step }: Fine): Uint16Array {
  const noise = blueNoise();
  const wrap = NOISE_SIDE - 1;
  return Uint16Array.from(noise, (own, i) => {
    const [x, y] = [i & wrap, Math.floor(i / NOISE_SIDE)];
    const turn =
      mixing === 'even'
        ? Math.floor((own * picks) / noise.length)
        : Math.floor((WEAVE[(y & 7) * 8 + (x & 7)] * picks) / TURNS);
    const other =
      noise[
        ((y + APART_DOWN) & wrap) * NOISE_SIDE + ((x + APART_ACROSS) & wrap)
      ];
    return turn | (Math.floor((other * step) / noise.length) << 8);
  });
}

/** What each pixel is off by is handed to those after it (Floyd and Steinberg's shares), one row there and the next back. */
function spreadOut(
  pixels: Pixels,
  table: readonly Rgb[],
  amount: number,
): Uint16Array {
  const { width, height } = pixels;
  const words = wordsOf(pixels);
  const { at: known, find } = nearestBy(table, 5);
  const { near: maybe, placeOf } = placesIn(table);
  const flat = Int32Array.from(table.flat(), (v) => v * 256);
  const share = Math.round(amount * 256);
  const out = new Uint16Array(words.length);
  const wide = (width + 2) * 3;
  // What is handed on, in whole parts of a level: a 4096th, for shares of a 16th of a 256th.
  let now = new Int32Array(wide);
  let next = new Int32Array(wide);
  for (let y = 0; y < height; y++) {
    const way = y % 2 ? -1 : 1;
    const first = way > 0 ? 0 : width - 1;
    // To the pixel ahead; and to the one below the last, and below this, so far.
    let [aheadR, aheadG, aheadB] = [0, 0, 0];
    let [lastR, lastG, lastB] = [0, 0, 0];
    let [hereR, hereG, hereB] = [0, 0, 0];
    for (let n = 0; n < width; n++) {
      const x = first + n * way;
      const p = y * width + x;
      const word = words[p];
      const e = (x + 1) * 3;
      let offR = 0;
      let offG = 0;
      let offB = 0;
      if (word >>> 24 < SEE_THROUGH) out[p] = table.length;
      else {
        const r = within((word & 255) * 256 + ((now[e] + aheadR) >> 4));
        const g = within(
          ((word >> 8) & 255) * 256 + ((now[e + 1] + aheadG) >> 4),
        );
        const b = within(
          ((word >> 16) & 255) * 256 + ((now[e + 2] + aheadB) >> 4),
        );
        const cr = level(r);
        const cg = level(g);
        const cb = level(b);
        // With nothing handed on, a color of the table is itself.
        let near =
          ((r | g | b) & 255) === 0 && isNear(maybe, keyOf(cr, cg, cb))
            ? placeOf(cr, cg, cb)
            : -1;
        if (near < 0) {
          const at = ((cr >> 3) << 10) | ((cg >> 3) << 5) | (cb >> 3);
          near = known[at];
          if (near < 0) near = find(at);
        }
        out[p] = near;
        const color = near * 3;
        offR = ((r - flat[color]) * share) >> 8;
        offG = ((g - flat[color + 1]) * share) >> 8;
        offB = ((b - flat[color + 2]) * share) >> 8;
      }
      aheadR = offR * 7;
      aheadG = offG * 7;
      aheadB = offB * 7;
      const back = e - way * 3;
      next[back] = lastR + offR * 3;
      next[back + 1] = lastG + offG * 3;
      next[back + 2] = lastB + offB * 3;
      lastR = hereR + offR * 5;
      lastG = hereG + offG * 5;
      lastB = hereB + offB * 5;
      hereR = offR;
      hereG = offG;
      hereB = offB;
    }
    const end = (first + (width - 1) * way + 1) * 3;
    next[end] = lastR;
    next[end + 1] = lastG;
    next[end + 2] = lastB;
    [now, next] = [next, now];
  }
  return out;
}
