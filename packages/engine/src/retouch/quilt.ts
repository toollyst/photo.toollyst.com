import type { Steps } from '../selection/edging/plane';
import { nearestIn, treeSteps } from './nearest';

/*
 * The photo's own texture for what a model drew in a hole. The model draws
 * on a 512-cell square and what it draws is stretched over the hole, so it
 * says what is there and in what light, but not how the photo's stone,
 * grass or grain looks up close. That comes from the photo round the hole:
 * for each piece of the hole, the one place that looks most like what the
 * model drew, laid beside its neighbours along the seam that shows least
 * (Efros and Freeman's image quilting, 2001, with the model's drawing as
 * the picture the texture is carried onto).
 *
 * Here the places are chosen, on the model's cells alone: the smaller copy,
 * the photo itself and a work opened again lay the very same ones
 * (`quilt-lay.ts`). Two quilts are chosen. Where the drawing runs in lines
 * (a cornice, a horizon), the lines stay and only what is finer than the
 * model's cells is added (`fine`); where it doesn't (stone, leaves, a road),
 * the model's mush gives way to the photo down to a few cells (`coarse`).
 * `crisp` says which is where. The nearest place alone would be a bland
 * one, mush being like nothing sharp: a place is to have as much texture as
 * was drawn there, running the same way (`gritIn`).
 *
 * One fill, one place a piece, compared by color alone: no fills to pick
 * among, no weighted sum of places, nothing asked of the model but its
 * picture (see S-47 in docs/build for the patents these keep clear of).
 */

/** The side of the square a model draws on, in cells. */
export const CELLS = 512;
/** Cells a block of `crisp` is a side, and its blocks a side. */
export const BLOCK = 8;
export const BLOCKS = CELLS / BLOCK;

/**
 * A quilt's pieces: their side, how coarse (a blur, in cells) what stays
 * the model's is, and the share of `crisp` at which none of it shows.
 */
export type Cut = { side: number; keeps: number; none: number };
export const COARSE: Cut = { side: 10, keeps: 2.5, none: 255 };
export const FINE: Cut = { side: 8, keeps: 0.5, none: 0 };

/** Where each piece goes and where it is from, in cells: x, y, from x, from y. */
export type Pieces = Float32Array<ArrayBuffer>;

export type Quilt = {
  coarse: Pieces;
  fine: Pieces;
  /** How much of a block is the fine quilt's (0–255), `BLOCKS` a side. */
  crisp: Uint8ClampedArray<ArrayBuffer>;
};

/** The part of the square that is looked at: in whole blocks, from its corner. */
type Grid = { left: number; top: number; wide: number; high: number };
/** What is looked at round a hole holds this many cells, or this many times its own, when there are as many. */
const ROOM = 48_000;
const TIMES = 8;
/** Places are looked at this many cells apart: closer for many goals, which are to differ. */
const stepFor = (goals: number) => (goals < 150 ? 4 : 3);
/** Cells round the hole no texture is taken of: the last of what was there. */
const OFF = 2;
/** Of the places most like what was drawn, this many are held against the pieces beside them. */
const NEAREST = 12;
/** Places looked at for a piece before the nearest so far do: in grain all are about as near. */
const LOOKS = 1500;
/** How much farther (squared) from what was drawn a place not laid yet may be than the nearest of all, and how far anyway. */
const FARTHER = 2;
const SAME = 4;
/** What a place costs each time it was used, in shares of its own texture. */
const AGAIN = 0.5;
/** What a level of grit counts for beside a level of color. */
const GRITTY = 2;
/** How much one way the drawing's steps go (0–1) where it is loose, and where it is all lines. */
const LOOSE = 0.1;
const LINED = 0.25;
/** Steps this small, squared, say nothing. */
const FAINT = 6;

/** Three planes: lightness and two of color, turned so that distances stay those of RGB. */
type Planes = readonly [Float32Array, Float32Array, Float32Array];

function planesOf(
  data: ArrayLike<number>,
  channels: 3 | 4,
  { left, top, wide, high }: Grid,
): Planes {
  const light = new Float32Array(wide * high);
  const warm = new Float32Array(wide * high);
  const green = new Float32Array(wide * high);
  const [a, b, c] = [1 / Math.sqrt(3), 1 / Math.sqrt(2), 1 / Math.sqrt(6)];
  for (let i = 0; i < wide * high; i++) {
    const at =
      ((top + ((i / wide) | 0)) * CELLS + left + (i % wide)) * channels;
    const red = data[at];
    const mid = data[at + 1];
    const blue = data[at + 2];
    light[i] = (red + mid + blue) * a;
    warm[i] = (red - blue) * b;
    green[i] = (red - 2 * mid + blue) * c;
  }
  return [light, warm, green];
}

/** A Gaussian over the square, its edges held. */
function blurred(
  plane: Float32Array,
  sigma: number,
  { wide, high }: Grid,
): Float32Array {
  const reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: reach + 1 }, (_, i) =>
    Math.exp((-i * i) / (2 * sigma * sigma)),
  );
  const sum = weights.reduce((all, w, i) => all + (i ? 2 * w : w), 0);
  const share = Float32Array.from(weights, (w) => w / sum);
  const across = new Float32Array(wide * high);
  const out = new Float32Array(wide * high);
  const line = new Float32Array(wide + 2 * reach);
  for (let y = 0; y < high; y++) {
    const row = y * wide;
    line.fill(plane[row], 0, reach);
    line.set(plane.subarray(row, row + wide), reach);
    line.fill(plane[row + wide - 1], reach + wide);
    for (let x = 0; x < wide; x++) {
      let v = line[x + reach] * share[0];
      for (let i = 1; i <= reach; i++) {
        v += (line[x + reach - i] + line[x + reach + i]) * share[i];
      }
      across[row + x] = v;
    }
  }
  const last = (high - 1) * wide;
  for (let y = 0; y < high; y++) {
    const row = y * wide;
    for (let x = 0; x < wide; x++) out[row + x] = across[row + x] * share[0];
    for (let i = 1; i <= reach; i++) {
      const above = Math.max(0, row - i * wide);
      const below = Math.min(last, row + i * wide);
      const w = share[i];
      for (let x = 0; x < wide; x++) {
        out[row + x] += (across[above + x] + across[below + x]) * w;
      }
    }
  }
  return out;
}

/** The photo's planes blurred from what is `known` of them alone, nothing of the hole in it. */
function* knownBlurred(
  planes: readonly Float32Array[],
  known: Uint8Array,
  sigma: number,
  grid: Grid,
): Steps<Float32Array[]> {
  const { wide, high } = grid;
  const weight = blurred(Float32Array.from(known), sigma, grid);
  yield;
  const out: Float32Array[] = [];
  for (const plane of planes) {
    const seen = new Float32Array(wide * high);
    for (let i = 0; i < wide * high; i++) seen[i] = known[i] ? plane[i] : 0;
    const soft = blurred(seen, sigma, grid);
    for (let i = 0; i < wide * high; i++) soft[i] /= Math.max(weight[i], 1e-3);
    out.push(soft);
    yield;
  }
  return out;
}

/** The first `count` cosines over `points` samples, each of length 1. */
function cosines(points: number, count: number): Float32Array {
  const out = new Float32Array(points * count);
  for (let k = 0; k < count; k++) {
    const scale = Math.sqrt((k ? 2 : 1) / points);
    for (let i = 0; i < points; i++) {
      out[k * points + i] =
        scale * Math.cos((Math.PI * (2 * i + 1) * k) / (2 * points));
    }
  }
  return out;
}

/**
 * The traits in the order places are told apart by, the most telling first
 * so most are let go after four: `[plane, down, across]`, a cosine of the
 * shape, or how much grit (`gritIn`'s numbers).
 */
const ORDER: readonly (readonly [number, number, number] | number)[] = [
  [0, 0, 0],
  0,
  [1, 0, 0],
  [2, 0, 0],
  [0, 0, 1],
  [0, 1, 0],
  1,
  2,
  3,
  [0, 1, 1],
  [0, 0, 2],
  [0, 2, 0],
  [1, 0, 1],
  [1, 1, 0],
  [2, 0, 1],
  [2, 1, 0],
  [1, 1, 1],
  [2, 1, 1],
  [0, 1, 2],
  [0, 2, 1],
  [0, 2, 2],
  [0, 0, 3],
  [0, 3, 0],
  [0, 1, 3],
  [0, 3, 1],
  [0, 2, 3],
  [0, 3, 2],
  [0, 3, 3],
];
const TRAITS = ORDER.length;
/** Where the shape's cosines and the grit are among them. */
const SHAPE = ORDER.flatMap((trait, at) =>
  typeof trait === 'number' ? [] : [[at, ...trait] as const],
);
const GRIT = ORDER.flatMap((trait, at) =>
  typeof trait === 'number' ? [at] : [],
);

/** Writes what a place at (x, y) looks like: the cosines of its samples at `at`. */
function traitsOf(at: readonly number[], { wide }: Grid) {
  const points = at.length;
  const basis = cosines(points, 4);
  const across = new Float32Array(points * 4);
  const found = [
    new Float32Array(16),
    new Float32Array(16),
    new Float32Array(16),
  ];
  return (
    planes: Planes,
    x: number,
    y: number,
    out: Float32Array,
    to: number,
  ) => {
    for (let p = 0; p < 3; p++) {
      const plane = planes[p];
      const most = p ? 2 : 4;
      for (let row = 0; row < points; row++) {
        const from = (y + at[row]) * wide + x;
        for (let u = 0; u < most; u++) {
          let sum = 0;
          for (let i = 0; i < points; i++) {
            sum += plane[from + at[i]] * basis[u * points + i];
          }
          across[row * 4 + u] = sum;
        }
      }
      for (let v = 0; v < most; v++) {
        for (let u = 0; u < most; u++) {
          let sum = 0;
          for (let row = 0; row < points; row++) {
            sum += across[row * 4 + u] * basis[v * points + row];
          }
          found[p][v * 4 + u] = sum;
        }
      }
    }
    // The mean of a sample's square, whatever the number of samples.
    const scale = 1 / Math.sqrt(points * points * 3);
    for (const [at, p, v, u] of SHAPE) {
      out[to + at] = found[p][v * 4 + u] * scale;
    }
  };
}

/**
 * How much texture a `side`-cell square has, and which way it runs: the
 * size of its lightness, and of its steps across, down and aslant. The
 * model draws mush of the wrong shape, but about as much of it as belongs
 * there: a place is to have that much, not the least that looks alike.
 */
function gritIn(light: Float32Array, side: number, { wide, high }: Grid) {
  const span = wide + 1;
  const sums = GRIT.map(() => new Float64Array(span * (high + 1)));
  for (let y = 0; y < high; y++) {
    const row = [0, 0, 0, 0];
    for (let x = 0; x < wide; x++) {
      const at = y * wide + x;
      const gx = x + 1 < wide ? light[at + 1] - light[at] : 0;
      const gy = y + 1 < high ? light[at + wide] - light[at] : 0;
      row[0] += light[at] * light[at];
      row[1] += gx * gx;
      row[2] += gy * gy;
      row[3] += ((gx + gy) * (gx + gy)) / 2;
      const to = (y + 1) * span + x + 1;
      for (let i = 0; i < 4; i++) sums[i][to] = sums[i][to - span] + row[i];
    }
  }
  return (x: number, y: number, out: Float32Array, to: number) => {
    const top = y * span + x;
    const low = top + side * span;
    for (let i = 0; i < 4; i++) {
      const all =
        sums[i][low + side] - sums[i][low] - sums[i][top + side] + sums[i][top];
      out[to + GRIT[i]] = Math.sqrt(Math.max(0, all) / (side * side)) * GRITTY;
    }
  };
}

/** The top left corners of every `side`-cell square, `step` apart, all of whose cells are known. */
function placesIn(
  known: Uint8Array,
  side: number,
  step: number,
  { wide, high }: Grid,
): Int32Array {
  const sums = new Int32Array((wide + 1) * (high + 1));
  for (let y = 0; y < high; y++) {
    let row = 0;
    for (let x = 0; x < wide; x++) {
      row += known[y * wide + x];
      sums[(y + 1) * (wide + 1) + x + 1] = sums[y * (wide + 1) + x + 1] + row;
    }
  }
  const found: number[] = [];
  for (let y = 0; y + side <= high; y += step) {
    for (let x = 0; x + side <= wide; x += step) {
      const top = y * (wide + 1) + x;
      const low = top + side * (wide + 1);
      if (
        sums[low + side] - sums[top + side] - sums[low] + sums[top] ===
        side * side
      ) {
        found.push(y * wide + x);
      }
    }
  }
  return Int32Array.from(found);
}

/** Whether a square of cells shows any of the quilt that is nowhere to be seen in a block that is all `none`. */
function shows(
  crisp: ArrayLike<number>,
  none: number,
  x: number,
  y: number,
  side: number,
): boolean {
  // A block's share fades into those beside it.
  const from = (v: number) => Math.max(0, Math.floor(v / BLOCK - 0.5));
  const to = (v: number) =>
    Math.min(BLOCKS - 1, Math.floor((v + side) / BLOCK + 0.5));
  for (let j = from(y); j <= to(y); j++) {
    for (let i = from(x); i <= to(x); i++) {
      if (crisp[j * BLOCKS + i] !== none) return true;
    }
  }
  return false;
}

/** Where pieces go: `side`-cell squares half over each other that hold any of the hole, where the quilt shows. */
function goalsIn(
  hole: Uint8Array,
  { side, none }: Cut,
  crisp: ArrayLike<number>,
  { left: startX, top: startY, wide, high }: Grid,
): Int32Array {
  let [left, top, right, bottom] = [wide, high, -1, -1];
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide; x++) {
      if (!hole[y * wide + x]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const half = side >> 1;
  const found: number[] = [];
  for (let y = Math.max(0, top - half); ; y += half) {
    const cy = Math.min(y, high - side);
    for (let x = Math.max(0, left - half); ; x += half) {
      const cx = Math.min(x, wide - side);
      let any = false;
      for (let j = 0; j < side && !any; j++) {
        for (let i = 0; i < side && !any; i++) {
          any = hole[(cy + j) * wide + cx + i] === 1;
        }
      }
      if (any && shows(crisp, none, startX + cx, startY + cy, side)) {
        found.push(cy * wide + cx);
      }
      if (cx < x || x + half > right) break;
    }
    if (cy < y || y + half > bottom) break;
  }
  return Int32Array.from(found);
}

/** The places' traits, `TRAITS` numbers each. */
function* lookedAt(
  places: Int32Array,
  guide: Planes,
  traits: ReturnType<typeof traitsOf>,
  grit: ReturnType<typeof gritIn>,
  { wide }: Grid,
): Steps<Float32Array> {
  const all = new Float32Array(places.length * TRAITS);
  for (let i = 0; i < places.length; i++) {
    const at = places[i];
    traits(guide, at % wide, (at / wide) | 0, all, i * TRAITS);
    grit(at % wide, (at / wide) | 0, all, i * TRAITS);
    if (i % 4096 === 4095) yield;
  }
  yield;
  return all;
}

/** Chooses a quilt's pieces: what `guide` has at a place against what `drawn` has at the goal. */
function* chosen(
  cut: Cut,
  /** What is there of the photo, and what of that texture may be taken of. */
  known: Uint8Array,
  sound: Uint8Array,
  hole: Uint8Array,
  crisp: ArrayLike<number>,
  /** What is laid of a place: the photo without what stays the model's. */
  detail: Planes,
  guide: Planes,
  drawn: Planes,
  at: readonly number[],
  /** What the photo and what was drawn have of texture, in lightness: how much of it belongs there. */
  grits: readonly [photo: Float32Array, drawn: Float32Array],
  /** Whether the nearest places are held against the goal cell by cell. */
  closely: boolean,
  grid: Grid,
): Steps<Pieces | null> {
  const { left, top, wide, high } = grid;
  const { side } = cut;
  const goals = goalsIn(hole, cut, crisp, grid);
  if (!goals.length) return new Float32Array();
  const places = placesIn(sound, side, stepFor(goals.length), grid);
  if (!places.length) return null;
  yield;
  const traits = traitsOf(at, grid);
  const all = yield* lookedAt(
    places,
    guide,
    traits,
    gritIn(grits[0], side, grid),
    grid,
  );
  const gritty = gritIn(grits[1], side, grid);
  const out = new Float32Array(goals.length * 4);
  // What lies there by now, and where anything does.
  const laid = detail.map((plane) => {
    const copy = new Float32Array(wide * high);
    for (let i = 0; i < wide * high; i++) copy[i] = known[i] ? plane[i] : 0;
    return copy;
  });
  const lies = Uint8Array.from(known);
  const used = new Uint16Array(wide * high);
  const mine = new Float32Array(TRAITS);
  const tree = yield* treeSteps(all, TRAITS);
  yield;
  const spent = new Uint8Array(places.length);
  const near = nearestIn(tree, NEAREST, LOOKS);
  const placeAt = new Int32Array(wide * high).fill(-1);
  for (let i = 0; i < places.length; i++) placeAt[places[i]] = i;
  const half = side >> 1;
  for (let g = 0; g < goals.length; g++) {
    const goal = goals[g];
    traits(drawn, goal % wide, (goal / wide) | 0, mine, 0);
    gritty(goal % wide, (goal / wide) | 0, mine, 0);
    // What was laid once isn't again, the same pebble twice is seen, but for
    // where all else is far from what was drawn.
    let count = near.ask(mine, spent);
    if (!count || near.far[0] > FARTHER * near.least() + SAME) {
      count = near.ask(mine);
    }
    let best = places[near.which[0]];
    let least = Number.POSITIVE_INFINITY;
    for (let c = 0; c < count; c++) {
      const which = near.which[c];
      const from = places[which];
      let beside = 0;
      let cells = 0;
      let texture = 0;
      let again = 0;
      let off = 0;
      let grim = 0;
      for (const t of GRIT) {
        const apart = all[which * TRAITS + t] - mine[t];
        grim += apart * apart;
      }
      for (let y = 0; y < side; y++) {
        const a = goal + y * wide;
        const b = from + y * wide;
        for (let x = 0; x < side; x++) {
          const p0 = detail[0][b + x];
          const p1 = detail[1][b + x];
          const p2 = detail[2][b + x];
          texture += p0 * p0 + p1 * p1 + p2 * p2;
          if (closely) {
            for (let p = 0; p < 3; p++) {
              const apart = guide[p][b + x] - drawn[p][a + x];
              off += apart * apart;
            }
          }
          if (used[b + x] > again) again = used[b + x];
          if (!lies[a + x]) continue;
          const d0 = p0 - laid[0][a + x];
          const d1 = p1 - laid[1][a + x];
          const d2 = p2 - laid[2][a + x];
          beside += d0 * d0 + d1 * d1 + d2 * d2;
          cells++;
        }
      }
      const cost =
        (closely ? off / (side * side * 3) + grim : near.far[c]) +
        (cells ? beside / (cells * 3) : 0) +
        AGAIN * again * (texture / (side * side * 3) + 4);
      if (cost < least) {
        least = cost;
        best = from;
      }
    }
    for (let y = 0; y < side; y++) {
      const a = goal + y * wide;
      const b = best + y * wide;
      for (let x = 0; x < side; x++) {
        used[b + x]++;
        if (lies[a + x]) continue;
        lies[a + x] = 1;
        for (let p = 0; p < 3; p++) laid[p][a + x] = detail[p][b + x];
      }
    }
    for (let y = -half; y <= half; y++) {
      for (let x = -half; x <= half; x++) {
        const at = best + y * wide + x;
        const place = at >= 0 && at < wide * high ? placeAt[at] : -1;
        if (place < 0) continue;
        if (used[at + half * wide + half]) spent[place] = 1;
      }
    }
    out[g * 4] = left + (goal % wide);
    out[g * 4 + 1] = top + ((goal / wide) | 0);
    out[g * 4 + 2] = left + (best % wide);
    out[g * 4 + 3] = top + ((best / wide) | 0);
    if (g % 32 === 31) yield;
  }
  return out;
}

/** The blocks' means, each with those round it. */
function blockMeans(sums: Float64Array, counts: Float64Array): Float64Array {
  const out = new Float64Array(sums.length);
  for (let y = 0; y < BLOCKS; y++) {
    for (let x = 0; x < BLOCKS; x++) {
      let sum = 0;
      let count = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(BLOCKS - 1, y + 1); j++) {
        for (
          let i = Math.max(0, x - 1);
          i <= Math.min(BLOCKS - 1, x + 1);
          i++
        ) {
          const w = (2 - Math.abs(j - y)) * (2 - Math.abs(i - x));
          sum += sums[j * BLOCKS + i] * w;
          count += counts[j * BLOCKS + i] * w;
        }
      }
      out[y * BLOCKS + x] = count ? sum / count : 0;
    }
  }
  return out;
}

/**
 * Where the drawing runs in lines, 0–255 a block: its steps all go one way
 * there. The hole's own edge is none: grain beside what was drawn smooth
 * looks like a line all along it.
 */
function linesIn(
  whole: Planes,
  hole: Uint8Array,
  { left, top, wide, high }: Grid,
): Uint8ClampedArray<ArrayBuffer> {
  const size = BLOCKS * BLOCKS;
  const [xx, yy, xy, cells] = [0, 1, 2, 3].map(() => new Float64Array(size));
  for (let y = 1; y < high - 1; y++) {
    const row = y * wide;
    for (let x = 1; x < wide - 1; x++) {
      const at = row + x;
      const beside =
        hole[at + 1] + hole[at - 1] + hole[at + wide] + hole[at - wide];
      if (beside !== hole[at] * 4) continue;
      const to =
        (((top + y) / BLOCK) | 0) * BLOCKS + (((left + x) / BLOCK) | 0);
      cells[to]++;
      for (const plane of whole) {
        const gx = plane[at + 1] - plane[at - 1];
        const gy = plane[at + wide] - plane[at - wide];
        xx[to] += gx * gx;
        yy[to] += gy * gy;
        xy[to] += gx * gy;
      }
    }
  }
  const [a, b, c] = [xx, yy, xy].map((sums) => blockMeans(sums, cells));
  return Uint8ClampedArray.from(a, (_, i) => {
    const all = a[i] + b[i];
    const one = Math.hypot(a[i] - b[i], 2 * c[i]);
    const share = one / (all + FAINT);
    return ramp(share, LOOSE, LINED) * 255;
  });
}

/** 0 up to `from`, 1 from `to` on, and smoothly between. */
function ramp(value: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** What `known` is but for what lies within `OFF` cells of the hole, or is `thin`. */
function soundIn(
  hole: Uint8Array,
  thin: Uint8Array,
  { left, top, wide, high }: Grid,
): Uint8Array {
  const sound = new Uint8Array(wide * high).fill(1);
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide; x++) {
      const at = y * wide + x;
      if (thin[(top + y) * CELLS + left + x]) sound[at] = 0;
      if (!hole[at]) continue;
      for (
        let j = Math.max(0, y - OFF);
        j <= Math.min(high - 1, y + OFF);
        j++
      ) {
        sound.fill(
          0,
          j * wide + Math.max(0, x - OFF),
          j * wide + Math.min(wide - 1, x + OFF) + 1,
        );
      }
    }
  }
  return sound;
}

/** What of the square is looked at for the hole in it (clear): as far round it as it takes to have enough to choose among. Null without a hole. */
function roundIn(given: Uint8ClampedArray): Grid | null {
  let [left, top, right, bottom] = [CELLS, CELLS, -1, -1];
  let cells = 0;
  for (let y = 0; y < CELLS; y++) {
    for (let x = 0; x < CELLS; x++) {
      if (given[(y * CELLS + x) * 4 + 3]) continue;
      cells++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (!cells) return null;
  const enough = Math.max(ROOM, cells * TIMES);
  for (let round = 2 * BLOCK; ; round += BLOCK) {
    const from = (at: number) =>
      Math.max(0, Math.floor((at - round) / BLOCK) * BLOCK);
    const to = (at: number) =>
      Math.min(CELLS, Math.ceil((at + 1 + round) / BLOCK) * BLOCK);
    const wide = to(right) - from(left);
    const high = to(bottom) - from(top);
    if (wide * high - cells >= enough || wide * high === CELLS * CELLS) {
      return { left: from(left), top: from(top), wide, high };
    }
  }
}

/** A quilt with nothing in it: the drawing stays as it is. */
const NONE = (): Quilt => ({
  coarse: new Float32Array(),
  fine: new Float32Array(),
  crisp: new Uint8ClampedArray(BLOCKS * BLOCKS).fill(255),
});

/** What a model was given (RGBA, a cell a pixel, clear where it is to draw), what it drew (RGB), and which cells of the picture aren't there in full (1). */
export type Drawn = {
  given: Uint8ClampedArray<ArrayBuffer>;
  drawn: Uint8ClampedArray<ArrayBuffer>;
  thin: Uint8Array;
};

/** What both quilts are chosen from. */
type Seen = {
  grid: Grid;
  known: Uint8Array;
  hole: Uint8Array;
  sound: Uint8Array;
  photo: Planes;
  /** The hole's picture is the model's, the rest the photo's own. */
  whole: Planes;
  crisp: Quilt['crisp'];
};

function* seenOf({ given, drawn, thin }: Drawn): Steps<Seen | null> {
  const grid = roundIn(given);
  if (!grid) return null;
  const { left, top, wide, high } = grid;
  const count = wide * high;
  const known = new Uint8Array(count);
  const hole = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const at = (top + ((i / wide) | 0)) * CELLS + left + (i % wide);
    known[i] = given[at * 4 + 3] ? 1 : 0;
    hole[i] = 1 - known[i];
  }
  const sound = soundIn(hole, thin, grid);
  yield;
  const photo = planesOf(given, 4, grid);
  const answer = planesOf(drawn, 3, grid);
  const whole = answer.map((plane, p) => {
    for (let i = 0; i < count; i++) if (known[i]) plane[i] = photo[p][i];
    return plane;
  }) as unknown as Planes;
  yield;
  const crisp = linesIn(whole, hole, grid);
  yield;
  return { grid, known, hole, sound, photo, whole, crisp };
}

/** The photo without what stays the model's, and that. */
function* without(
  { photo, known, grid }: Seen,
  cut: Cut,
): Steps<{ soft: Planes; detail: Planes }> {
  const soft = yield* knownBlurred(photo, known, cut.keeps, grid);
  const detail = photo.map((plane, p) =>
    plane.map((value, i) => value - soft[p][i]),
  );
  yield;
  return { soft, detail } as unknown as { soft: Planes; detail: Planes };
}

/** How each quilt is chosen; null when no whole place is there to take. */
const CHOOSE = {
  *coarse(seen: Seen): Steps<Pieces | null> {
    const { grid, known, sound, hole, crisp, whole } = seen;
    const broad = yield* without(seen, COARSE);
    const drawnBroad: Float32Array[] = [];
    for (const plane of whole) {
      drawnBroad.push(blurred(plane, COARSE.keeps, grid));
      yield;
    }
    const mush = whole[0].map((v, i) => v - drawnBroad[0][i]);
    return yield* chosen(
      COARSE,
      known,
      sound,
      hole,
      crisp,
      broad.detail,
      broad.soft,
      drawnBroad as unknown as Planes,
      [1, 3, 6, 8],
      [broad.detail[0], mush],
      false,
      grid,
    );
  },
  *fine(seen: Seen): Steps<Pieces | null> {
    const { grid, known, sound, hole, crisp, photo, whole } = seen;
    const close = yield* without(seen, FINE);
    const [softLight] = yield* knownBlurred([photo[0]], known, 1, grid);
    const photoFine = photo[0].map((v, i) => v - softLight[i]);
    const drawnSoft = blurred(whole[0], 1, grid);
    const drawnFine = whole[0].map((v, i) => v - drawnSoft[i]);
    return yield* chosen(
      FINE,
      known,
      sound,
      hole,
      crisp,
      close.detail,
      photo,
      whole,
      Array.from({ length: FINE.side }, (_, i) => i),
      [photoFine, drawnFine],
      true,
      grid,
    );
  },
};

/** The two quilts, by name. */
export type Half = keyof typeof CHOOSE;
/** One of them, with what says where which is; null when the photo round the hole has no whole place to take. */
export type Halved = { pieces: Pieces; crisp: Quilt['crisp'] } | null;

/** Chooses one quilt alone: each can be on a thread of its own. */
export function* halfSteps(half: Half, of: Drawn): Steps<Halved> {
  const seen = yield* seenOf(of);
  const pieces = seen && (yield* CHOOSE[half](seen));
  return seen && pieces && { pieces, crisp: seen.crisp };
}

/** The two as one: an empty one when either has nothing to take. */
export const joined = (coarse: Halved, fine: Halved): Quilt =>
  coarse && fine
    ? { coarse: coarse.pieces, fine: fine.pieces, crisp: coarse.crisp }
    : NONE();

/** Chooses both quilts for what a model drew. */
export function* quiltSteps(of: Drawn): Steps<Quilt> {
  const seen = yield* seenOf(of);
  if (!seen) return NONE();
  const { crisp } = seen;
  const coarse = yield* CHOOSE.coarse(seen);
  const fine = coarse && (yield* CHOOSE.fine(seen));
  return fine ? { coarse, fine, crisp } : NONE();
}
