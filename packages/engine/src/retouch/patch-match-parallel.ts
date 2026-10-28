import { boundsOf, type PixelBox } from './pixels';

/*
 * Content-aware fill made parallel: the GPU engine's fill, and this its
 * reference. `patch-match.ts` is the sequential fill the 8-bit engine
 * keeps.
 *
 * The same idea (Wexler, Shechtman and Irani's completion with Barnes et
 * al.'s PatchMatch): levels halved until the hole is a dozen or so pixels
 * across; at the coarsest the hole starts smooth; at each level every
 * 7 × 7 patch touching the hole looks for its most similar patch outside
 * it, then each hole pixel becomes the weighted vote of the patches over
 * it; the matches go up a level as the next one's start.
 *
 * What changes is that no step reads what another pixel of the same step
 * writes. A search pass reads the matches the pass before left (two
 * fields, one read, one written) and tries, for each patch, its four
 * neighbours' matches a jump away (jump flooding: 2^k down to 1, so a good
 * match crosses the hole in a few passes), then random places round its
 * best, closer each time, drawn from a hash of the seed, the pass and the
 * pixel (no shared sequence). The vote gathers, for each hole pixel, the
 * patches over it.
 *
 * Every decision is exact and the same on any GPU: values are fixed point
 * (`FIXED` a unit, held as floats that are whole numbers of it, so the
 * levels stay float pictures), a patch distance is a sum of squares of
 * whole numbers that cannot pass 32 bits, a candidate wins only when
 * strictly nearer (a tie keeps the one tried first, in a fixed order), and
 * the vote's weights and sums are whole numbers too (a table of weights, a
 * weighted mean rounded by integer division). So the GPU's fill is this
 * one to the bit, and a seed gives the same fill on any machine.
 *
 * The steps are kernels (`KERNELS`): one thread a pixel, reading grids and
 * writing its own place in one, as `render/gpu/patch-match.ts` writes each
 * in WGSL, line for line. `FillDriver` runs them in order on a `Runner`:
 * the CPU's here (`inpaintParallel`), the GPU's there.
 */

/** Patch radius: 7 × 7 patches. */
export const R = 3;
/** The coarsest level: the hole's long side at most this many pixels. */
const COARSEST = 16;
/**
 * Fill-and-vote rounds at the coarsest level, between, and at full size:
 * the sequential fill's, but twice as many at the coarsest (a few dozen
 * pixels, little to work out), where the passes settle what goes where,
 * and eight between, where the structure is laid. There a hole can come
 * out as two regions each copied whole from its own place, bars sheared
 * where they meet (Straighten with Fill's corners on some seeds: three of
 * 24 with six, the sequential fill five); the seam moves only as a
 * round's vote redraws what the matches are measured against, so it
 * takes rounds, each passing matches from far (rounds of short jumps
 * only, or a vote after every pass, leave more seams). With eight, none
 * of 72 seeds. Fewer (three between, none at full size, random tries on
 * a round's last pass only) is faster and fills worse: `director-tools`'
 * `inpaint-quality.test.ts` (RT-192).
 */
const ROUNDS = { coarsest: 20, middle: 8, finest: 1 };
/**
 * The longest jump at full size, below the coarsest level: there the
 * matches come up from the level below, laid already, and long jumps
 * only find again what they carry (a 24 MP hole's longest search pass,
 * half its time). Short jumps on the level above too leave seams as too
 * few rounds do (`inpaint-quality.test.ts`' seeds); at full size alone
 * the fill is as good.
 */
const FINEST_JUMP = 8;
/** How far random tries reach above the coarsest level, in its pixels. */
const NEAR = 32;
/** Fixed point: this many to a unit (0–1). */
export const FIXED = 65536;
/** Values are held to ± this many units (white is 1). */
export const FIXED_MOST = 63;
/** No match (a field's match), or no cost. */
export const NONE = 0xffffffff;
/** Random places tried for a patch with no match yet. */
export const SOURCE_TRIES = 32;
/** The costs' histogram: 8 buckets a power of two. */
export const BUCKETS = 240;
/** Weights: e^−k/`WEIGHT_STEPS`, k a cost in the vote's steps, at most `WEIGHT_MOST`. */
export const WEIGHT_COUNT = 512;
const WEIGHT_STEPS = 64;
const WEIGHT_MOST = 4095;
/**
 * The vote's cost step: the spread's 1/128ths, this many. 4 is Wexler's
 * weight, e^−cost / (2 × spread), kept for the last vote (full size): a
 * smooth fill. Coarser, 2 falls twice as fast, so a pixel takes more of
 * its best patches and the structure the finer levels start from stays
 * crisp (an edge across the hole, texture).
 */
export const SHARE = { coarser: 2, finest: 4 };

/**
 * The vote's weight of a patch `k` steps of cost from a perfect one:
 * e^−k/64 in whole numbers, at least 1 (as the sequential fill's
 * `+ 1e-6`: even the worst patches over a pixel count a little).
 */
export const WEIGHTS = Uint32Array.from({ length: WEIGHT_COUNT }, (_, k) =>
  Math.max(1, Math.round(WEIGHT_MOST * Math.exp(-k / WEIGHT_STEPS))),
);

/** A value (0–1 floats) in fixed point. */
export function quantize(v: number): number {
  return Math.floor(
    Math.min(FIXED_MOST, Math.max(-FIXED_MOST, v)) * FIXED + 0.5,
  );
}

/** ⌊a / b⌋ of whole numbers, b > 0 (WGSL's i32 division truncates). */
export function floorDiv(a: number, b: number): number {
  let q = Math.trunc(a / b);
  if (q * b > a) q -= 1;
  return q;
}

/** a / n rounded to the nearest, halves up; n > 0. */
export function roundDiv(a: number, n: number): number {
  return floorDiv(2 * a + n, 2 * n);
}

/**
 * The weighted mean of fixed-point values whose weighted sums come in two
 * parts, Σ w·(v >> 12) and Σ w·(v & 4095), over Σ w: rounded to the
 * nearest, in whole numbers that fit 32 bits.
 */
export function weightedMean(
  high: number,
  low: number,
  weight: number,
): number {
  const a = floorDiv(high, weight);
  const rest = (high - a * weight) * 4096 + low;
  return a * 4096 + Math.floor((2 * rest + weight) / (2 * weight));
}

/** A 32-bit hash of three 32-bit numbers. */
export function hash3(a: number, b: number, c: number): number {
  let h =
    (Math.imul(a, 0x9e3779b1) +
      Math.imul(b, 0x85ebca77) +
      Math.imul(c, 0xc2b2ae3d)) >>>
    0;
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** The histogram's bucket of a cost: 8 to a power of two. */
export function bucketOf(cost: number): number {
  if (cost < 8) return cost;
  const m = 31 - Math.clz32(cost);
  return (m - 2) * 8 + ((cost >>> (m - 3)) & 7);
}

/** The least cost in a bucket. */
export function bucketFloor(bucket: number): number {
  if (bucket < 8) return bucket;
  const m = (bucket >> 3) + 2;
  return (8 + (bucket & 7)) * 2 ** (m - 3);
}

/** A place (each side under 2^16) in one number, and back. */
const pack = (x: number, y: number) => (y * 65536 + x) >>> 0;
const xOf = (m: number) => m & 0xffff;
const yOf = (m: number) => m >>> 16;

/** One level of the fill: its size, and boxes on it. */
export type FillLevel = {
  width: number;
  height: number;
  /** The box round the hole. */
  box: PixelBox;
  /** The box grown by a patch, cut to the level: where the patches touching the hole are. */
  grown: PixelBox;
  /** Where random places are drawn from (only those patches may come from are kept); null for nowhere. */
  sources: PixelBox | null;
  /** Where the hole and what is not sampled are grown by a patch: all of it when some is not sampled. */
  region: PixelBox;
};

/** The box round a hole at half the size: a parent is hole where any child is. */
function halvedBox(box: PixelBox): PixelBox {
  const x = box.x >> 1;
  const y = box.y >> 1;
  return {
    x,
    y,
    width: ((box.x + box.width - 1) >> 1) - x + 1,
    height: ((box.y + box.height - 1) >> 1) - y + 1,
  };
}

function intersect(a: PixelBox, b: PixelBox): PixelBox | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

/**
 * The levels of a fill of a `width` × `height` area whose hole is in
 * `box`: halved while the hole is more than `COARSEST` across and there is
 * room for patches (as the sequential fill's). `sampled` is the box of
 * where patches may come from at full size (all of it when nothing is
 * avoided, null when nothing may be), `avoids` whether some is avoided.
 */
export function planFill(
  width: number,
  height: number,
  box: PixelBox,
  sampled: PixelBox | null,
  avoids: boolean,
): FillLevel[] {
  const levels: FillLevel[] = [];
  let level = { width, height, box, sampled };
  for (;;) {
    const { width: w, height: h, box: b } = level;
    const x = Math.max(0, b.x - R);
    const y = Math.max(0, b.y - R);
    const grown = {
      x,
      y,
      width: Math.min(w, b.x + b.width + R) - x,
      height: Math.min(h, b.y + b.height + R) - y,
    };
    const inner =
      w > 2 * R && h > 2 * R
        ? { x: R, y: R, width: w - 2 * R, height: h - 2 * R }
        : null;
    levels.push({
      width: w,
      height: h,
      box: b,
      grown,
      sources: inner && level.sampled && intersect(inner, level.sampled),
      region: avoids ? { x: 0, y: 0, width: w, height: h } : grown,
    });
    if (
      Math.max(b.width, b.height) <= COARSEST ||
      Math.min(w, h) < 4 * (2 * R + 1)
    ) {
      break;
    }
    level = {
      width: Math.ceil(w / 2),
      height: Math.ceil(h / 2),
      box: halvedBox(b),
      sampled: level.sampled && halvedBox(level.sampled),
    };
  }
  return levels;
}

/** One search pass: neighbours' matches `jump` away, then `tries` random places from `reach` away down to 1. */
export type Search = {
  jump: number;
  tries: number;
  reach: number;
  key: number;
};

/** What a level does: its start's random key, and its rounds' search passes. */
export type LevelSchedule = { start: number; rounds: Search[][] };

/** The passes of level `index` of `levels` (the last the coarsest). */
export function scheduleOf(
  levels: FillLevel[],
  index: number,
  seed: number,
): LevelSchedule {
  const level = levels[index];
  const coarsest = index === levels.length - 1;
  const count = coarsest
    ? ROUNDS.coarsest
    : index === 0
      ? ROUNDS.finest
      : ROUNDS.middle;
  const reach = coarsest ? Math.max(level.width, level.height) : NEAR;
  let tries = 0;
  for (let r = reach; r >= 1; r >>= 1) tries++;
  // Jumps from about half the targets' box down to 1.
  const longest = Math.max(level.grown.width, level.grown.height);
  const jumps: number[] = [];
  let jump = 1;
  while (jump * 4 <= longest) jump *= 2;
  for (; jump >= 1; jump >>= 1) {
    if (coarsest || index > 0 || jump <= FINEST_JUMP) jumps.push(jump);
  }
  let step = 0;
  const key = () => hash3(seed >>> 0, index, step++);
  const start = key();
  const rounds: Search[][] = [];
  for (let round = 0; round < count; round++) {
    rounds.push(jumps.map((j) => ({ jump: j, tries, reach, key: key() })));
  }
  return { start, rounds };
}

/** Mark bits: near the hole (a target), not a source, in the hole. */
const TARGET = 1;
const BLOCKED = 2;
const HOLE = 4;
/** Flag bits of a level: in the hole, not sampled. */
const IN_HOLE = 1;
const AVOID = 2;

/** Neighbours a search reads, in order: left, right, up, down. */
const NEIGHBOURS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
/** Where the smooth start looks for the nearest pixel not in the hole, in order. */
const DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
] as const;

/**
 * What kernels read and write: a level's picture (`channels` 4, RGBA
 * floats; `fixed` its values in fixed point when kept beside them), a
 * level's flags or marks (1, a u32), a field (2: a match and its cost), or
 * a list (1, height 1: the histogram, the spread, the weights).
 */
export type Grid = {
  width: number;
  height: number;
  channels: 1 | 2 | 4;
  data: Float32Array | Uint32Array;
  fixed?: Int32Array;
};

/** Value `i` of a picture (pixel × 4 + channel), in fixed point. */
function fixedAt(grid: Grid, i: number): number {
  return grid.fixed ? grid.fixed[i] : quantize(grid.data[i]);
}

const u32At = (grid: Grid, x: number, y: number) =>
  grid.data[(y * grid.width + x) * grid.channels];

type U = Record<string, number>;
type IO = Record<string, Grid>;

/** Whether a patch may come from (x, y): wholly inside, not near the hole or what is not sampled. */
function isSource(marks: Grid, x: number, y: number): boolean {
  return (
    x >= R &&
    y >= R &&
    x < marks.width - R &&
    y < marks.height - R &&
    (u32At(marks, x, y) & BLOCKED) === 0
  );
}

/** A random place patches may come from in the uniforms' `sources` box, or NONE after `SOURCE_TRIES`. */
function randomSource(marks: Grid, u: U, x: number, y: number, key: number) {
  if (u.sourcesW === 0) return NONE;
  for (let i = 0; i < SOURCE_TRIES; i++) {
    const sx = u.sourcesX + (hash3(x, y, hash3(key, i, 1)) % u.sourcesW);
    const sy = u.sourcesY + (hash3(x, y, hash3(key, i, 2)) % u.sourcesH);
    if (isSource(marks, sx, sy)) return pack(sx, sy);
  }
  return NONE;
}

/**
 * The patches at (tx, ty) and (sx, sy) of `base`: the sum of squares of
 * their values' differences in 1/1024ths of a unit, each at most 4095 (so
 * the sum fits 32 bits), the target's pixels past the edge left out;
 * stopping past `bound` after a pixel (then only more than it).
 */
function distance(
  base: Grid,
  tx: number,
  ty: number,
  sx: number,
  sy: number,
  bound: number,
): number {
  const { width: w, height: h } = base;
  let sum = 0;
  for (let dy = -R; dy <= R; dy++) {
    const y = ty + dy;
    if (y < 0 || y >= h) continue;
    for (let dx = -R; dx <= R; dx++) {
      const x = tx + dx;
      if (x < 0 || x >= w) continue;
      const a = (y * w + x) * 4;
      const b = ((sy + dy) * w + sx + dx) * 4;
      for (let c = 0; c < 4; c++) {
        const d = Math.min(
          4095,
          Math.abs(fixedAt(base, a + c) - fixedAt(base, b + c)) >> 6,
        );
        sum += d * d;
      }
      if (sum > bound) return sum;
    }
  }
  return sum;
}

/** Writes a picture's pixel from fixed point. */
function storeFixed(grid: Grid, i: number, q: number[]) {
  for (let c = 0; c < 4; c++) grid.data[i * 4 + c] = q[c] / FIXED;
}

/** Copies pixel `from` of `source` to pixel `to` of a picture as it is. */
function storeAsIs(grid: Grid, to: number, source: Grid, from: number) {
  for (let c = 0; c < 4; c++) {
    grid.data[to * 4 + c] = source.data[from * 4 + c];
  }
}

/** One thread of a kernel: (x, y) its place, as WGSL's `global_invocation_id`. */
export type Kernel = (x: number, y: number, io: IO, u: U) => void;

type KernelSpec = {
  /** Its uniforms, u32, in order. */
  uniforms: readonly string[];
  /** What it reads, then what it writes, in binding order after the uniforms. */
  reads: readonly string[];
  writes: readonly string[];
  thread: Kernel;
};

/**
 * The kernels, as `render/gpu/patch-match.ts` writes each in WGSL. Threads
 * past what a kernel covers return at once.
 */
export const KERNELS = {
  /** Level 0's flags: the hole (in its box) and what is not sampled. */
  flags: {
    uniforms: ['boxX', 'boxY', 'boxW', 'boxH', 'avoids'],
    reads: ['hole', 'avoid'],
    writes: ['flags'],
    thread: (x, y, { hole, avoid, flags }, u) => {
      if (x >= flags.width || y >= flags.height) return;
      let bits = 0;
      const bx = x - u.boxX;
      const by = y - u.boxY;
      if (
        bx >= 0 &&
        by >= 0 &&
        bx < u.boxW &&
        by < u.boxH &&
        u32At(hole, bx, by) !== 0
      ) {
        bits = IN_HOLE;
      }
      if (u.avoids !== 0 && u32At(avoid, x, y) !== 0) bits |= AVOID;
      flags.data[y * flags.width + x] = bits;
    },
  },
  /** Half the size: the rounded mean of the children, hole or not sampled where any child is. */
  halve: {
    uniforms: [],
    reads: ['base', 'flags'],
    writes: ['next', 'nextFlags'],
    thread: (x, y, { base, flags, next, nextFlags }) => {
      if (x >= next.width || y >= next.height) return;
      let n = 0;
      let flag = 0;
      const sum = [0, 0, 0, 0];
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const cx = x * 2 + dx;
          const cy = y * 2 + dy;
          if (cx >= base.width || cy >= base.height) continue;
          const c = cy * base.width + cx;
          flag |= flags.data[c];
          for (let k = 0; k < 4; k++) sum[k] += fixedAt(base, c * 4 + k);
          n++;
        }
      }
      const p = y * next.width + x;
      storeFixed(
        next,
        p,
        sum.map((s) => roundDiv(s, n)),
      );
      nextFlags.data[p] = flag;
    },
  },
  /** The flags a patch's width round each pixel of the region (rows), its own hole kept. */
  rows: {
    uniforms: ['regionX', 'regionY', 'regionW', 'regionH'],
    reads: ['flags'],
    writes: ['rows'],
    thread: (tx, ty, { flags, rows }, u) => {
      if (tx >= u.regionW || ty >= u.regionH) return;
      const x = tx + u.regionX;
      const y = ty + u.regionY;
      let any = 0;
      for (let dx = -R; dx <= R; dx++) {
        const sx = x + dx;
        if (sx < 0 || sx >= flags.width) continue;
        any |= u32At(flags, sx, y);
      }
      const own = u32At(flags, x, y) & IN_HOLE;
      rows.data[y * rows.width + x] =
        (any & IN_HOLE ? TARGET | BLOCKED : 0) |
        (any & AVOID ? BLOCKED : 0) |
        (own ? HOLE : 0);
    },
  },
  /** And a patch's height (columns): the marks. */
  columns: {
    uniforms: ['regionX', 'regionY', 'regionW', 'regionH'],
    reads: ['rows'],
    writes: ['marks'],
    thread: (tx, ty, { rows, marks }, u) => {
      if (tx >= u.regionW || ty >= u.regionH) return;
      const x = tx + u.regionX;
      const y = ty + u.regionY;
      let any = 0;
      for (let dy = -R; dy <= R; dy++) {
        const sy = y + dy;
        if (sy < 0 || sy >= rows.height) continue;
        any |= u32At(rows, x, sy);
      }
      marks.data[y * marks.width + x] =
        (any & (TARGET | BLOCKED)) | (u32At(rows, x, y) & HOLE);
    },
  },
  /**
   * Whether level `level` has any place patches may come from in its
   * `sources` box (`found`, a word a level, set to 1), as the sequential
   * fill counts its sources: a level with none is only filled smoothly
   * (its start, measure and search pass the field on as it is, all NONE,
   * and its votes keep what is there), and the level above starts from
   * that smooth fill made larger (`upsample`), its random matches measured
   * against it, not voted in (RT-192).
   */
  sources: {
    uniforms: ['sourcesX', 'sourcesY', 'sourcesW', 'sourcesH', 'level'],
    reads: ['marks'],
    writes: ['found'],
    thread: (tx, ty, { marks, found }, u) => {
      if (tx >= u.sourcesW || ty >= u.sourcesH) return;
      if (isSource(marks, tx + u.sourcesX, ty + u.sourcesY)) {
        found.data[u.level] = 1;
      }
    },
  },
  /**
   * The coarsest hole smoothly filled (into `part`, the box's size): each
   * pixel the mean of the nearest pixel not in the hole each of eight ways,
   * weighed by 1 / distance².
   */
  smooth: {
    uniforms: ['boxX', 'boxY', 'boxW', 'boxH'],
    reads: ['base', 'marks'],
    writes: ['part'],
    thread: (tx, ty, { base, marks, part }, u) => {
      if (tx >= u.boxW || ty >= u.boxH) return;
      const x = tx + u.boxX;
      const y = ty + u.boxY;
      const p = y * base.width + x;
      const o = ty * part.width + tx;
      if ((u32At(marks, x, y) & HOLE) === 0) {
        storeAsIs(part, o, base, p);
        return;
      }
      const high = [0, 0, 0, 0];
      const low = [0, 0, 0, 0];
      let weight = 0;
      for (let d = 0; d < 8; d++) {
        const [dx, dy] = DIRECTIONS[d];
        for (let k = 1; ; k++) {
          const sx = x + dx * k;
          const sy = y + dy * k;
          if (sx < 0 || sy < 0 || sx >= base.width || sy >= base.height) {
            break;
          }
          if (u32At(marks, sx, sy) & HOLE) continue;
          const wk = Math.floor(16384 / (k * k * (dx * dx + dy * dy)));
          const s = (sy * base.width + sx) * 4;
          for (let c = 0; c < 4; c++) {
            const v = fixedAt(base, s + c);
            high[c] += wk * (v >> 12);
            low[c] += wk * (v & 4095);
          }
          weight += wk;
          break;
        }
      }
      if (weight === 0) {
        storeAsIs(part, o, base, p);
        return;
      }
      storeFixed(
        part,
        o,
        high.map((h, c) => weightedMean(h, low[c], weight)),
      );
    },
  },
  /**
   * The hole as the coarser level filled it (into `part`): each pixel its
   * parent's; when the coarser level had nowhere to copy from (`found`),
   * its smooth fill made larger smoothly (each pixel between its four
   * nearest parents by 9, 3, 3 and 1 sixteenths), never walked for again:
   * that walk crosses the hole, at full size a picture's width a pixel.
   */
  upsample: {
    uniforms: ['boxX', 'boxY', 'boxW', 'boxH', 'coarserLevel'],
    reads: ['base', 'marks', 'coarser', 'found'],
    writes: ['part'],
    thread: (tx, ty, { base, marks, coarser, found, part }, u) => {
      if (tx >= u.boxW || ty >= u.boxH) return;
      const x = tx + u.boxX;
      const y = ty + u.boxY;
      const o = ty * part.width + tx;
      if ((u32At(marks, x, y) & HOLE) === 0) {
        storeAsIs(part, o, base, y * base.width + x);
        return;
      }
      const px = Math.min(coarser.width - 1, x >> 1);
      const py = Math.min(coarser.height - 1, y >> 1);
      if (found.data[u.coarserLevel] === 0) {
        // The other parent: left of (above) an even pixel, else right of (below).
        const ox = Math.min(
          coarser.width - 1,
          Math.max(0, px + (x & 1) * 2 - 1),
        );
        const oy = Math.min(
          coarser.height - 1,
          Math.max(0, py + (y & 1) * 2 - 1),
        );
        const at = (cx: number, cy: number, c: number) =>
          fixedAt(coarser, (cy * coarser.width + cx) * 4 + c);
        storeFixed(
          part,
          o,
          [0, 1, 2, 3].map((c) =>
            roundDiv(
              9 * at(px, py, c) +
                3 * (at(ox, py, c) + at(px, oy, c)) +
                at(ox, oy, c),
              16,
            ),
          ),
        );
        return;
      }
      storeAsIs(part, o, coarser, py * coarser.width + px);
    },
  },
  /**
   * Each target's first match (the field over `grown`): the coarser
   * level's moved up when patches may come from there (`coarser`), else
   * random; no cost yet.
   */
  start: {
    uniforms: [
      'grownX',
      'grownY',
      'grownW',
      'grownH',
      'sourcesX',
      'sourcesY',
      'sourcesW',
      'sourcesH',
      'key',
      'coarser',
      'coarserX',
      'coarserY',
      'level',
    ],
    reads: ['marks', 'coarserMarks', 'coarserField', 'found'],
    writes: ['field'],
    thread: (
      tx,
      ty,
      { marks, coarserMarks, coarserField, found, field },
      u,
    ) => {
      if (tx >= u.grownW || ty >= u.grownH) return;
      const x = tx + u.grownX;
      const y = ty + u.grownY;
      let s = NONE;
      if (u32At(marks, x, y) & TARGET && found.data[u.level] !== 0) {
        if (u.coarser !== 0) {
          const px = Math.min(coarserMarks.width - 1, x >> 1);
          const py = Math.min(coarserMarks.height - 1, y >> 1);
          if (u32At(coarserMarks, px, py) & TARGET) {
            const m = u32At(coarserField, px - u.coarserX, py - u.coarserY);
            if (m !== NONE) {
              const sx = xOf(m) * 2 + (x & 1);
              const sy = yOf(m) * 2 + (y & 1);
              if (isSource(marks, sx, sy)) s = pack(sx, sy);
            }
          }
        }
        if (s === NONE) s = randomSource(marks, u, x, y, u.key);
      }
      const f = (ty * field.width + tx) * 2;
      field.data[f] = s;
      field.data[f + 1] = NONE;
    },
  },
  /** Each target's cost for its match (into `next`). */
  measure: {
    uniforms: ['grownX', 'grownY', 'grownW', 'grownH', 'level'],
    reads: ['base', 'marks', 'field', 'found'],
    writes: ['next'],
    thread: (tx, ty, { base, marks, field, found, next }, u) => {
      if (tx >= u.grownW || ty >= u.grownH) return;
      const x = tx + u.grownX;
      const y = ty + u.grownY;
      const f = (ty * field.width + tx) * 2;
      const m = field.data[f];
      let cost = NONE;
      if (u32At(marks, x, y) & TARGET && m !== NONE && found.data[u.level]) {
        cost = distance(base, x, y, xOf(m), yOf(m), NONE);
      }
      next.data[f] = m;
      next.data[f + 1] = cost;
    },
  },
  /**
   * A search pass (into `next`): the neighbours' matches `jump` away moved
   * back by it, then `tries` random places round the best, `reach` away
   * and half as far each time (with no best yet, anywhere).
   */
  search: {
    uniforms: [
      'grownX',
      'grownY',
      'grownW',
      'grownH',
      'sourcesX',
      'sourcesY',
      'sourcesW',
      'sourcesH',
      'jump',
      'tries',
      'reach',
      'key',
      'level',
    ],
    reads: ['base', 'marks', 'field', 'found'],
    writes: ['next'],
    thread: (tx, ty, { base, marks, field, found, next }, u) => {
      if (tx >= u.grownW || ty >= u.grownH) return;
      const x = tx + u.grownX;
      const y = ty + u.grownY;
      const f = (ty * field.width + tx) * 2;
      let best = field.data[f];
      let cost = field.data[f + 1];
      // A perfect match stays: nothing can cost less.
      if (
        u32At(marks, x, y) & TARGET &&
        found.data[u.level] !== 0 &&
        cost !== 0
      ) {
        // A place another neighbour gave is measured once.
        const tried = [NONE, NONE, NONE];
        for (let n = 0; n < 4; n++) {
          const dx = NEIGHBOURS[n][0] * u.jump;
          const dy = NEIGHBOURS[n][1] * u.jump;
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= u.grownW || ny >= u.grownH) continue;
          if ((u32At(marks, x + dx, y + dy) & TARGET) === 0) continue;
          const m = u32At(field, nx, ny);
          if (m === NONE) continue;
          const sx = xOf(m) - dx;
          const sy = yOf(m) - dy;
          if (!isSource(marks, sx, sy)) continue;
          const s = pack(sx, sy);
          if (s === best || tried.includes(s)) continue;
          if (n < 3) tried[n] = s;
          const e = distance(base, x, y, sx, sy, cost);
          if (e < cost) {
            best = s;
            cost = e;
          }
        }
        for (let i = 0; i < u.tries; i++) {
          let s: number;
          if (best === NONE) {
            s = randomSource(marks, u, x, y, hash3(u.key, i, 3));
            if (s === NONE) continue;
          } else {
            const radius = u.reach >> i;
            const span = 2 * radius + 1;
            const sx =
              xOf(best) + (hash3(x, y, hash3(u.key, i, 1)) % span) - radius;
            const sy =
              yOf(best) + (hash3(x, y, hash3(u.key, i, 2)) % span) - radius;
            if (!isSource(marks, sx, sy)) continue;
            s = pack(sx, sy);
            if (s === best) continue;
          }
          const e = distance(base, x, y, xOf(s), yOf(s), cost);
          if (e < cost) {
            best = s;
            cost = e;
          }
        }
      }
      next.data[f] = best;
      next.data[f + 1] = cost;
    },
  },
  /** The targets' costs counted by bucket (atomics on the GPU). */
  count: {
    uniforms: ['grownX', 'grownY', 'grownW', 'grownH'],
    reads: ['marks', 'field'],
    writes: ['counts'],
    thread: (tx, ty, { marks, field, counts }, u) => {
      if (tx >= u.grownW || ty >= u.grownH) return;
      const cost = field.data[(ty * field.width + tx) * 2 + 1];
      const x = tx + u.grownX;
      const y = ty + u.grownY;
      if (u32At(marks, x, y) & TARGET && cost !== NONE) {
        counts.data[bucketOf(cost)]++;
      }
    },
  },
  /** One thread: the spread (the floor of the bucket the 75th percentile is in, at least 1); the counts cleared. */
  spread: {
    uniforms: [],
    reads: [],
    writes: ['counts', 'spread'],
    thread: (x, y, { counts, spread }) => {
      if (x > 0 || y > 0) return;
      let total = 0;
      for (let b = 0; b < BUCKETS; b++) total += counts.data[b];
      const at = Math.floor((total * 3) / 4);
      let seen = 0;
      let found = 1;
      for (let b = 0; b < BUCKETS; b++) {
        seen += counts.data[b];
        if (seen > at) {
          found = Math.max(1, bucketFloor(b));
          break;
        }
      }
      for (let b = 0; b < BUCKETS; b++) counts.data[b] = 0;
      spread.data[0] = found;
    },
  },
  /**
   * Each hole pixel (into `part`, the box's size) the weighted mean of the
   * pixels the patches over it bring, weighed by the table at their cost
   * in steps of the spread (`share`; all 1 for `uniform`, the start's
   * vote of the matches come up, kept as it is when the coarser level had
   * nowhere to copy from and they are random).
   */
  vote: {
    uniforms: [
      'boxX',
      'boxY',
      'boxW',
      'boxH',
      'grownX',
      'grownY',
      'uniform',
      'share',
      'level',
      'coarserLevel',
    ],
    reads: ['base', 'marks', 'field', 'weights', 'spread', 'found'],
    writes: ['part'],
    thread: (
      tx,
      ty,
      { base, marks, field, weights, spread, found, part },
      u,
    ) => {
      if (tx >= u.boxW || ty >= u.boxH) return;
      const x = tx + u.boxX;
      const y = ty + u.boxY;
      const o = ty * part.width + tx;
      if (
        (u32At(marks, x, y) & HOLE) === 0 ||
        found.data[u.level] === 0 ||
        (u.uniform !== 0 && found.data[u.coarserLevel] === 0)
      ) {
        storeAsIs(part, o, base, y * base.width + x);
        return;
      }
      const unit = Math.max(1, (spread.data[0] >>> 7) * u.share);
      const high = [0, 0, 0, 0];
      const low = [0, 0, 0, 0];
      let weight = 0;
      const bottom = Math.min(base.height - 1, y + R);
      const right = Math.min(base.width - 1, x + R);
      for (let py = Math.max(0, y - R); py <= bottom; py++) {
        for (let px = Math.max(0, x - R); px <= right; px++) {
          const f = ((py - u.grownY) * field.width + px - u.grownX) * 2;
          const m = field.data[f];
          if (m === NONE) continue;
          const wt =
            u.uniform !== 0
              ? 1
              : weights.data[
                  Math.min(
                    WEIGHT_COUNT - 1,
                    Math.floor(field.data[f + 1] / unit),
                  )
                ];
          const s = ((yOf(m) + y - py) * base.width + xOf(m) + x - px) * 4;
          for (let c = 0; c < 4; c++) {
            const v = fixedAt(base, s + c);
            high[c] += wt * (v >> 12);
            low[c] += wt * (v & 4095);
          }
          weight += wt;
        }
      }
      if (weight === 0) {
        storeAsIs(part, o, base, y * base.width + x);
        return;
      }
      storeFixed(
        part,
        o,
        high.map((h, c) => weightedMean(h, low[c], weight)),
      );
    },
  },
} satisfies Record<string, KernelSpec>;

export type KernelName = keyof typeof KERNELS;

/** Where the kernels run: grids made, kernels run over a size of threads, pictures copied. */
export interface Runner<G> {
  /** A new picture (RGBA floats), flags or marks (one u32), or field (two u32), cleared. */
  picture(width: number, height: number): G;
  bits(width: number, height: number): G;
  field(width: number, height: number): G;
  /** A list of u32 (`values`, or that many zeros), as the GPU's storage buffers. */
  list(values: Uint32Array | number): G;
  /** Bits (0 or more, one a pixel) as a grid of one u32. */
  bitsOf(values: Uint8Array, width: number, height: number): G;
  run(
    kernel: KernelName,
    threads: [number, number],
    grids: Record<string, G>,
    uniforms: Record<string, number>,
  ): void;
  /** `part` laid into `picture` with its corner at (x, y). */
  copy(part: G, picture: G, x: number, y: number): void;
  free(grid: G): void;
  /** A level is done: work so far may be sent. */
  flush(): void;
}

type DriverLevel<G> = {
  plan: FillLevel;
  base: G;
  flags: G;
  marks: G | null;
  fields: [G, G] | null;
  /** The field read now. */
  current: 0 | 1;
};

/**
 * The fill's steps as kernels on a runner, over levels whose first picture
 * is the area (`base`, the caller's: its hole is filled in it) and whose
 * flags the hole (`hole`, its box's size) and `avoid` (the area's size)
 * make. `result` is the hole's box as filled.
 */
export class FillDriver<G> {
  readonly levels: DriverLevel<G>[];
  result: G | null = null;
  private readonly counts: G;
  private readonly spreadOut: G;
  private readonly weights: G;
  /** A word a level: whether it has anywhere to copy from (`sources`). */
  private readonly found: G;

  constructor(
    private readonly runner: Runner<G>,
    plans: FillLevel[],
    base: G,
    hole: G,
    avoid: G | null,
  ) {
    const first = plans[0];
    const flags = runner.bits(first.width, first.height);
    runner.run(
      'flags',
      [first.width, first.height],
      { hole, avoid: avoid ?? hole, flags },
      {
        boxX: first.box.x,
        boxY: first.box.y,
        boxW: first.box.width,
        boxH: first.box.height,
        avoids: avoid ? 1 : 0,
      },
    );
    this.levels = plans.map((plan, i) => ({
      plan,
      base: i === 0 ? base : runner.picture(plan.width, plan.height),
      flags: i === 0 ? flags : runner.bits(plan.width, plan.height),
      marks: null,
      fields: null,
      current: 0,
    }));
    this.counts = runner.list(BUCKETS);
    this.spreadOut = runner.list(4);
    this.weights = runner.list(WEIGHTS);
    this.found = runner.list(plans.length);
  }

  halve(index: number) {
    const from = this.levels[index];
    const to = this.levels[index + 1];
    this.runner.run(
      'halve',
      [to.plan.width, to.plan.height],
      {
        base: from.base,
        flags: from.flags,
        next: to.base,
        nextFlags: to.flags,
      },
      {},
    );
  }

  marks(index: number) {
    const level = this.levels[index];
    const { width, height, region, grown } = level.plan;
    const rows = this.runner.bits(width, height);
    const marks = this.runner.bits(width, height);
    const box = {
      regionX: region.x,
      regionY: region.y,
      regionW: region.width,
      regionH: region.height,
    };
    const threads: [number, number] = [region.width, region.height];
    this.runner.run('rows', threads, { flags: level.flags, rows }, box);
    this.runner.run('columns', threads, { rows, marks }, box);
    this.runner.free(rows);
    // The levels were halved first: the flags are read no more.
    this.runner.free(level.flags);
    level.marks = marks;
    const { sources } = level.plan;
    if (sources) {
      this.runner.run(
        'sources',
        [sources.width, sources.height],
        { marks, found: this.found },
        { ...this.sourcesOf(index), level: index },
      );
    }
    level.fields = [
      this.runner.field(grown.width, grown.height),
      this.runner.field(grown.width, grown.height),
    ];
  }

  /** `kernel` writing the hole's box (`part`), laid back into the level's picture. */
  private filled(
    index: number,
    kernel: 'smooth' | 'upsample' | 'vote',
    grids: Record<string, G>,
    uniforms: Record<string, number> = {},
  ) {
    const level = this.levels[index];
    const { box } = level.plan;
    const part = this.runner.picture(box.width, box.height);
    this.runner.run(
      kernel,
      [box.width, box.height],
      { base: level.base, marks: level.marks as G, ...grids, part },
      {
        boxX: box.x,
        boxY: box.y,
        boxW: box.width,
        boxH: box.height,
        ...uniforms,
      },
    );
    this.runner.copy(part, level.base, box.x, box.y);
    if (index === 0) {
      if (this.result) this.runner.free(this.result);
      this.result = part;
    } else {
      this.runner.free(part);
    }
  }

  smooth(index: number) {
    this.filled(index, 'smooth', {});
  }

  upsample(index: number) {
    this.filled(
      index,
      'upsample',
      { coarser: this.levels[index + 1].base, found: this.found },
      { coarserLevel: index + 1 },
    );
  }

  private grownOf(index: number) {
    const { grown } = this.levels[index].plan;
    return {
      grownX: grown.x,
      grownY: grown.y,
      grownW: grown.width,
      grownH: grown.height,
    };
  }

  private sourcesOf(index: number) {
    const { sources } = this.levels[index].plan;
    return {
      sourcesX: sources?.x ?? 0,
      sourcesY: sources?.y ?? 0,
      sourcesW: sources?.width ?? 0,
      sourcesH: sources?.height ?? 0,
    };
  }

  /** A kernel from the field read now into the other, which is read next. */
  private stepField(
    index: number,
    kernel: 'start' | 'measure' | 'search',
    grids: Record<string, G>,
    uniforms: Record<string, number>,
  ) {
    const level = this.levels[index];
    const fields = level.fields as [G, G];
    const { grown } = level.plan;
    const written = fields[level.current ^ 1];
    this.runner.run(
      kernel,
      [grown.width, grown.height],
      kernel === 'start'
        ? { ...grids, field: written }
        : { ...grids, field: fields[level.current], next: written },
      { ...this.grownOf(index), ...uniforms },
    );
    level.current = (level.current ^ 1) as 0 | 1;
  }

  start(index: number, key: number, coarser: boolean) {
    const level = this.levels[index];
    const marks = level.marks as G;
    const parent = coarser ? this.levels[index + 1] : null;
    this.stepField(
      index,
      'start',
      {
        marks,
        // Unread without a coarser level: grids not written here.
        coarserMarks: parent ? (parent.marks as G) : marks,
        coarserField: parent
          ? (parent.fields as [G, G])[parent.current]
          : (level.fields as [G, G])[level.current],
        found: this.found,
      },
      {
        ...this.sourcesOf(index),
        level: index,
        key,
        coarser: parent ? 1 : 0,
        coarserX: parent?.plan.grown.x ?? 0,
        coarserY: parent?.plan.grown.y ?? 0,
      },
    );
  }

  measure(index: number) {
    const level = this.levels[index];
    this.stepField(
      index,
      'measure',
      { base: level.base, marks: level.marks as G, found: this.found },
      { level: index },
    );
  }

  search(index: number, { jump, tries, reach, key }: Search) {
    const level = this.levels[index];
    this.stepField(
      index,
      'search',
      { base: level.base, marks: level.marks as G, found: this.found },
      { ...this.sourcesOf(index), jump, tries, reach, key, level: index },
    );
  }

  /** How fast the vote's weight falls: the costs' 75th percentile. */
  spread(index: number) {
    const level = this.levels[index];
    const { grown } = level.plan;
    this.runner.run(
      'count',
      [grown.width, grown.height],
      {
        marks: level.marks as G,
        field: (level.fields as [G, G])[level.current],
        counts: this.counts,
      },
      this.grownOf(index),
    );
    this.runner.run(
      'spread',
      [1, 1],
      { counts: this.counts, spread: this.spreadOut },
      {},
    );
  }

  vote(index: number, uniform: boolean) {
    const level = this.levels[index];
    this.filled(
      index,
      'vote',
      {
        field: (level.fields as [G, G])[level.current],
        weights: this.weights,
        spread: this.spreadOut,
        found: this.found,
      },
      {
        grownX: level.plan.grown.x,
        grownY: level.plan.grown.y,
        uniform: uniform ? 1 : 0,
        share: index === 0 ? SHARE.finest : SHARE.coarser,
        level: index,
        coarserLevel: Math.min(index + 1, this.levels.length - 1),
      },
    );
  }

  /** Level `index` is done: lets go of the coarser one (its picture, marks and fields). */
  done(index: number) {
    const parent = this.levels[index + 1];
    if (parent) {
      this.runner.free(parent.base);
      if (parent.marks) this.runner.free(parent.marks);
      for (const field of parent.fields ?? []) this.runner.free(field);
      parent.marks = null;
      parent.fields = null;
    }
    this.runner.flush();
  }

  /** Lets go of everything but level 0's picture and the result. */
  close() {
    const first = this.levels[0];
    if (first.marks) this.runner.free(first.marks);
    for (const field of first.fields ?? []) this.runner.free(field);
    first.marks = null;
    first.fields = null;
    this.runner.free(this.counts);
    this.runner.free(this.spreadOut);
    this.runner.free(this.weights);
    this.runner.free(this.found);
    this.runner.flush();
  }
}

/** A fill: every step in order, coarse to fine. */
export function runFill<G>(
  driver: FillDriver<G>,
  levels: FillLevel[],
  seed: number,
) {
  for (let i = 0; i + 1 < levels.length; i++) driver.halve(i);
  for (let index = levels.length - 1; index >= 0; index--) {
    const coarsest = index === levels.length - 1;
    const { start, rounds } = scheduleOf(levels, index, seed);
    driver.marks(index);
    if (coarsest) driver.smooth(index);
    else driver.upsample(index);
    driver.start(index, start, !coarsest);
    if (!coarsest) driver.vote(index, true);
    driver.measure(index);
    rounds.forEach((passes, round) => {
      for (const search of passes) driver.search(index, search);
      driver.spread(index);
      driver.vote(index, false);
      if (round < rounds.length - 1) driver.measure(index);
    });
    driver.done(index);
  }
  driver.close();
}

/** The box of where patches may come from: all of it without `avoid`, null when all is avoided. */
export function sampledBox(
  avoid: Uint8Array | undefined,
  width: number,
  height: number,
): PixelBox | null {
  if (!avoid) return { x: 0, y: 0, width, height };
  let left = width;
  let top = -1;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let first = -1;
    let last = -1;
    for (let x = 0; x < width; x++) {
      if (avoid[row + x]) continue;
      if (first < 0) first = x;
      last = x;
    }
    if (first < 0) continue;
    if (top < 0) top = y;
    bottom = y;
    left = Math.min(left, first);
    right = Math.max(right, last);
  }
  return top < 0
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** The hole's bits in its box (`box` of a `width`-wide hole). */
export function holeIn(
  hole: Uint8Array,
  width: number,
  box: PixelBox,
): Uint8Array {
  const out = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (y + box.y) * width + box.x;
    out.set(hole.subarray(from, from + box.width), y * box.width);
  }
  return out;
}

/** Runs the kernels on the CPU, a thread at a time; pictures keep their values in fixed point beside them. */
export const cpuRunner: Runner<Grid> = {
  picture: (width, height) => ({
    width,
    height,
    channels: 4,
    data: new Float32Array(width * height * 4),
    fixed: new Int32Array(width * height * 4),
  }),
  bits: (width, height) => ({
    width,
    height,
    channels: 1,
    data: new Uint32Array(width * height),
  }),
  field: (width, height) => ({
    width,
    height,
    channels: 2,
    data: new Uint32Array(width * height * 2),
  }),
  list: (values) => {
    const data =
      typeof values === 'number' ? new Uint32Array(values) : values.slice();
    return { width: data.length, height: 1, channels: 1, data };
  },
  bitsOf: (values, width, height) => ({
    width,
    height,
    channels: 1,
    data: Uint32Array.from(values),
  }),
  run(kernel, [width, height], grids, uniforms) {
    const { thread, writes } = KERNELS[kernel] as KernelSpec;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) thread(x, y, grids, uniforms);
    }
    // The fixed point beside a written picture follows it.
    for (const name of writes) {
      const grid = grids[name];
      if (!grid.fixed) continue;
      for (let i = 0; i < grid.data.length; i++) {
        grid.fixed[i] = quantize(grid.data[i]);
      }
    }
  },
  copy(part, picture, x, y) {
    for (let row = 0; row < part.height; row++) {
      const from = row * part.width * 4;
      const to = ((row + y) * picture.width + x) * 4;
      const length = part.width * 4;
      picture.data.set(part.data.subarray(from, from + length), to);
      picture.fixed?.set(
        (part.fixed as Int32Array).subarray(from, from + length),
        to,
      );
    }
  },
  free() {},
  flush() {},
};

/**
 * `picture` (RGBA, 0–1 floats, `width` × `height`) with the pixels where
 * `hole` is set (1) rebuilt from the rest of it, never from where `avoid`
 * is: a new array, the rest of the picture as it was, the hole in whole
 * steps of 1/`FIXED`. The same seed gives the same fill.
 */
export function inpaintParallel(
  picture: Float32Array,
  width: number,
  height: number,
  hole: Uint8Array,
  options: { seed?: number; avoid?: Uint8Array } = {},
): Float32Array {
  const box = boundsOf(hole, width, height);
  const out = picture.slice();
  if (!box) return out;
  const { avoid } = options;
  const levels = planFill(
    width,
    height,
    box,
    sampledBox(avoid, width, height),
    Boolean(avoid),
  );
  const base: Grid = {
    width,
    height,
    channels: 4,
    data: out,
    fixed: Int32Array.from(out, quantize),
  };
  const driver = new FillDriver(
    cpuRunner,
    levels,
    base,
    cpuRunner.bitsOf(holeIn(hole, width, box), box.width, box.height),
    avoid ? cpuRunner.bitsOf(avoid, width, height) : null,
  );
  runFill(driver, levels, options.seed ?? 1);
  return out;
}
