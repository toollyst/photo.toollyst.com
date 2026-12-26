import { seededRandom } from '../render/random';
import { finish, type Steps } from '../selection/edging/plane';
import { solveMembrane } from './membrane';
import {
  boundsOf,
  type LevelPixels,
  type PixelBox,
  type Pixels,
} from './pixels';

/*
 * Content-aware fill without a model: the hole is rebuilt from patches of
 * the picture around it (Wexler, Shechtman and Irani's space-time
 * completion, with Barnes et al.'s PatchMatch to find the patches).
 *
 * Coarse to fine: at the coarsest level the hole is a dozen pixels across
 * and starts as a smooth fill; at each level, every patch touching the hole
 * finds its most similar patch outside it (PatchMatch: neighbours pass good
 * matches along, then random tries closer and closer around the best), and
 * each hole pixel becomes the weighted vote of the patches covering it.
 * Repeating the two settles on a fill made of real texture of the photo.
 * The matches go up a level as the start of the next.
 *
 * Sizes are in pixels of the level, and the levels stop at a hole about the
 * same few pixels across whatever the photo's size, so a preview computed
 * at 2048 px and the full-size result agree; full size only adds the finer
 * levels. Random tries come from a seed, so the same fill comes back.
 *
 * Fast without changing a bit (the old fill, kept in the tests, gives the
 * same floats): work that scales with the box the fill reads (a 24 MP
 * photo's is 9 MP) is a plain pass over typed arrays, and what the hole
 * needs (targets, votes, the copy back) keeps to the hole's box. A
 * patch's distance stops at the pixel its sum passes the best so far (a
 * sum of squares only grows, so the try loses either way: most stop at the
 * first pixel) and skips the edge checks inside the level. Each vote sums
 * a pixel's patches in the targets' order, so its float32 sums are those
 * of patch after patch.
 *
 * Large holes take many seconds, so the fill comes as steps
 * (`inpaintSteps`), a few milliseconds each, in the very order it was
 * always worked out: whoever waits on the same worker is answered between
 * them, and a fill no longer wanted is left there. What it has by then is
 * never shown nor gone on from (US 11,200,645).
 */

/** Patch radius: 7 × 7 patches. */
const R = 3;
const SIDE = 2 * R + 1;
/** The coarsest level: the hole's long side at most this many pixels. */
const COARSEST = 16;
/** Fill-and-vote rounds at the coarsest level, between, and at full size. */
const ROUNDS = { coarsest: 10, middle: 4, finest: 1 };
/** How far random tries reach above the coarsest level, in its pixels. */
const NEAR = 32;
/** Targets worked on in a step: a few milliseconds of tries. */
const FEW = 2048;
/** Values gone through in a step where each is a sum or a copy. */
const MANY = 1 << 20;

/** The runs of a step's length that `count` things are worked through in. */
function* runsOf(
  count: number,
  length: number,
): Generator<[from: number, to: number]> {
  for (let from = 0; from < count; from += length) {
    yield [from, Math.min(count, from + length)];
  }
}

type Level = {
  width: number;
  height: number;
  /** RGBA as numbers, so votes average without rounding. */
  image: Float32Array;
  hole: Uint8Array;
  /** Where no patch may come from (1), past the hole. */
  avoid: Uint8Array | null;
  /** The box round the hole. */
  box: PixelBox;
};

/** `data` as numbers of its own. */
function* floatsFrom(data: Uint8ClampedArray | Float32Array) {
  const out = new Float32Array(data.length);
  for (const [from, to] of runsOf(data.length, MANY)) {
    out.set(data.subarray(from, to), from);
    yield;
  }
  return out;
}

function* levelOf(
  pixels: Pixels | LevelPixels,
  hole: Uint8Array,
  avoid: Uint8Array | null,
  box: PixelBox,
  inPlace: boolean,
): Steps<Level> {
  return {
    width: pixels.width,
    height: pixels.height,
    image:
      inPlace && pixels.data instanceof Float32Array
        ? pixels.data
        : yield* floatsFrom(pixels.data),
    hole,
    avoid,
    box,
  };
}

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

/**
 * Half the size: hole where any child is, the average of the children
 * elsewhere; kept from where any child is. The sums are float32 as they
 * add, in the children's order.
 */
function* halve(level: Level): Steps<Level> {
  const w = Math.ceil(level.width / 2);
  const h = Math.ceil(level.height / 2);
  const half: Level = {
    width: w,
    height: h,
    image: new Float32Array(w * h * 4),
    hole: new Uint8Array(w * h),
    avoid: level.avoid ? new Uint8Array(w * h) : null,
    box: halvedBox(level.box),
  };
  for (const [from, to] of runsOf(h, Math.max(1, Math.floor(MANY / 4 / w)))) {
    halveRows(level, half, from, to);
    yield;
  }
  return half;
}

/** Rows `from` to `to` of the half. */
function halveRows(level: Level, half: Level, from: number, to: number) {
  const { width, height, image, hole, avoid } = level;
  const { width: w, image: out, hole: outHole, avoid: outAvoid } = half;
  const fround = Math.fround;
  for (let y = from; y < to; y++) {
    const whole = y * 2 + 1 < height;
    for (let x = 0; x < w; x++) {
      const at = y * w + x;
      if (whole && x * 2 + 1 < width) {
        // Four children: the sums of the loop below, unrolled.
        const i = y * 2 * width + x * 2;
        const j = i + width;
        if (hole[i] | hole[i + 1] | hole[j] | hole[j + 1]) outHole[at] = 1;
        if (
          outAvoid &&
          avoid &&
          avoid[i] | avoid[i + 1] | avoid[j] | avoid[j + 1]
        ) {
          outAvoid[at] = 1;
        }
        const a = i * 4;
        const b = j * 4;
        const o = at * 4;
        for (let c = 0; c < 4; c++) {
          const two = fround(0 + image[a + c] + image[a + 4 + c]);
          const three = fround(two + image[b + c]);
          out[o + c] = fround(three + image[b + 4 + c]) / 4;
        }
        continue;
      }
      let n = 0;
      let inHole = false;
      for (let dy = 0; dy < 2; dy++) {
        const sy = y * 2 + dy;
        if (sy >= height) continue;
        for (let dx = 0; dx < 2; dx++) {
          const sx = x * 2 + dx;
          if (sx >= width) continue;
          const i = sy * width + sx;
          if (hole[i]) inHole = true;
          if (outAvoid && avoid?.[i]) outAvoid[at] = 1;
          for (let c = 0; c < 4; c++) out[at * 4 + c] += image[i * 4 + c];
          n++;
        }
      }
      if (inHole) outHole[at] = 1;
      for (let c = 0; c < 4; c++) out[at * 4 + c] /= n;
    }
  }
}

/** Pixels of a mask gone through in a step. */
const MASKED = 1 << 19;

/** Rows of a `width`-wide mask a step goes through. */
const rowsOf = (width: number) => Math.max(1, Math.floor(MASKED / width));

/** `set` (1 or 0 a pixel) grown by a patch each way: 1 where one is within `R` across and down. */
function* grownSet(
  set: Uint8Array,
  width: number,
  height: number,
): Steps<Uint8Array> {
  const across = new Uint8Array(set.length);
  for (const [from, to] of runsOf(height, rowsOf(width))) {
    for (let y = from; y < to; y++) {
      const row = y * width;
      let count = 0;
      for (let x = 0; x < Math.min(R, width); x++) count += set[row + x];
      for (let x = 0; x < width; x++) {
        if (x + R < width) count += set[row + x + R];
        if (x - R - 1 >= 0) count -= set[row + x - R - 1];
        if (count) across[row + x] = 1;
      }
    }
    yield;
  }
  const out = new Uint8Array(set.length);
  for (const [from, to] of runsOf(height, rowsOf(width))) {
    for (let y = from; y < to; y++) {
      const row = y * width;
      const last = Math.min(height - 1, y + R);
      for (let other = Math.max(0, y - R); other <= last; other++) {
        const at = other * width;
        for (let x = 0; x < width; x++) out[row + x] |= across[at + x];
      }
    }
    yield;
  }
  return out;
}

/**
 * Where no patch may be centered past the picture's edge: within a patch
 * of the hole or of what is not to be sampled (`near`: the hole grown by
 * a patch). Patches come from centers wholly inside the picture and not
 * here.
 */
function* blockedOf(level: Level, near: Uint8Array): Steps<Uint8Array> {
  const { width, height, hole, avoid } = level;
  if (!avoid) return near;
  const off = new Uint8Array(hole.length);
  for (let i = 0; i < off.length; i++) off[i] = hole[i] | avoid[i];
  yield;
  return yield* grownSet(off, width, height);
}

/** The hole's box grown by a patch, cut to the level: where the targets are. */
function grownBox({ width, height, box }: Level): PixelBox {
  const x = Math.max(0, box.x - R);
  const y = Math.max(0, box.y - R);
  return {
    x,
    y,
    width: Math.min(width, box.x + box.width + R) - x,
    height: Math.min(height, box.y + box.height + R) - y,
  };
}

/**
 * The hole grown by a patch, worked out only round the hole's box: nothing
 * past it is near the hole.
 */
function* nearHole(level: Level): Steps<Uint8Array> {
  const { width, height, hole } = level;
  const { x: left, y: top, width: across, height: down } = grownBox(level);
  const part = new Uint8Array(across * down);
  for (let y = 0; y < down; y++) {
    const from = (y + top) * width + left;
    part.set(hole.subarray(from, from + across), y * across);
  }
  yield;
  const grown = yield* grownSet(part, across, down);
  const near = new Uint8Array(width * height);
  for (let y = 0; y < down; y++) {
    near.set(
      grown.subarray(y * across, (y + 1) * across),
      (y + top) * width + left,
    );
  }
  yield;
  return near;
}

/**
 * The indices where `set` (of a `width`-wide level) is 1 in `box`, in
 * order: all of them, when `box` holds them all.
 */
function* indicesIn(
  set: Uint8Array,
  width: number,
  box: PixelBox,
): Steps<Int32Array> {
  let count = 0;
  for (const [from, to] of runsOf(box.height, rowsOf(box.width))) {
    for (let y = box.y + from; y < box.y + to; y++) {
      const row = y * width + box.x;
      for (let i = row; i < row + box.width; i++) count += set[i];
    }
    yield;
  }
  const out = new Int32Array(count);
  let k = 0;
  for (const [from, to] of runsOf(box.height, rowsOf(box.width))) {
    for (let y = box.y + from; y < box.y + to; y++) {
      const row = y * width + box.x;
      for (let i = row; i < row + box.width; i++) if (set[i]) out[k++] = i;
    }
    yield;
  }
  return out;
}

/** How many places patches come from: centers wholly inside the level and not `blocked`. */
function* sourcesIn(
  { width, height }: Level,
  blocked: Uint8Array,
): Steps<number> {
  let sources = 0;
  for (const [from, to] of runsOf(Math.max(0, height - 2 * R), rowsOf(width))) {
    for (let y = R + from; y < R + to; y++) {
      for (let i = y * width + R; i < (y + 1) * width - R; i++) {
        if (!blocked[i]) sources++;
      }
    }
    yield;
  }
  return sources;
}

/** One level's search: its patches touching the hole and their matches. */
class Field {
  /** Each target's match and its cost (only targets' are read or set). */
  readonly match: Int32Array;
  readonly cost: Float32Array;
  /** Those places in order, when first picked from at random. */
  private sourceList: Int32Array | null = null;
  private readonly width: number;
  private readonly height: number;
  private readonly image: Float32Array;
  private constructor(
    readonly level: Level,
    /** The hole grown by a patch: where patches touch it. */
    readonly isTarget: Uint8Array,
    /** Those places, in order. */
    readonly targets: Int32Array,
    /** Where patches may not come from (`blockedOf`). */
    readonly blocked: Uint8Array,
    /** How many places patches come from. */
    readonly sources: number,
    readonly random: () => number,
  ) {
    const { width, height, image } = level;
    this.width = width;
    this.height = height;
    this.image = image;
    this.match = new Int32Array(width * height);
    this.cost = new Float32Array(width * height);
  }

  /** The search of a level, nothing matched yet. */
  static *of(level: Level, random: () => number): Steps<Field> {
    const near = yield* nearHole(level);
    const blocked = yield* blockedOf(level, near);
    const targets = yield* indicesIn(near, level.width, grownBox(level));
    const sources = yield* sourcesIn(level, blocked);
    return new Field(level, near, targets, blocked, sources, random);
  }

  /** Every target's first match: any place, or, twice as far, that of the level under it. */
  *start(under: Field | null): Steps<void> {
    for (const [from, to] of runsOf(this.targets.length, FEW * 8)) {
      this.startRun(under, from, to);
      yield;
    }
  }

  private startRun(under: Field | null, from: number, to: number) {
    const { targets, match, width } = this;
    if (!under) {
      for (let k = from; k < to; k++) match[targets[k]] = this.randomSource();
      return;
    }
    const { width: cw, height: ch } = under.level;
    for (let k = from; k < to; k++) {
      const t = targets[k];
      const x = t % width;
      const y = (t - x) / width;
      const parent = Math.min(ch - 1, y >> 1) * cw + Math.min(cw - 1, x >> 1);
      const m = under.isTarget[parent] ? under.match[parent] : -1;
      let s = -1;
      if (m >= 0) {
        const sx = (m % cw) * 2 + (x & 1);
        const sy = Math.floor(m / cw) * 2 + (y & 1);
        if (this.isSource(sx, sy)) s = sy * width + sx;
      }
      match[t] = s >= 0 ? s : this.randomSource();
    }
  }

  /** Whether a patch may come from (`x`, `y`): wholly inside and not blocked. */
  isSource(x: number, y: number): boolean {
    const { width, height } = this;
    return (
      x >= R &&
      y >= R &&
      x < width - R &&
      y < height - R &&
      !this.blocked[y * width + x]
    );
  }

  randomSource(): number {
    if (!this.sourceList) {
      const { width, height, blocked } = this;
      const list = new Int32Array(this.sources);
      let k = 0;
      for (let y = R; y < height - R; y++) {
        for (let i = y * width + R; i < (y + 1) * width - R; i++) {
          if (!blocked[i]) list[k++] = i;
        }
      }
      this.sourceList = list;
    }
    const list = this.sourceList;
    return list[Math.floor(this.random() * list.length)];
  }

  /**
   * Sum of squared differences of the patches at t and s, stopping past
   * `bound` (then any sum past it: the caller only keeps sums below it).
   * The sums add pixel by pixel, row by row, each pixel's four channels
   * in order.
   */
  distance(t: number, s: number, bound: number): number {
    const { width, height, image } = this;
    const tx = t % width;
    const ty = (t - tx) / width;
    if (tx >= R && ty >= R && tx < width - R && ty < height - R) {
      return this.within(t, s, bound);
    }
    const offset = (s - t) * 4;
    let sum = 0;
    for (let dy = -R; dy <= R; dy++) {
      const y = ty + dy;
      if (y < 0 || y >= height) continue;
      const row = y * width;
      for (let dx = -R; dx <= R; dx++) {
        const x = tx + dx;
        if (x < 0 || x >= width) continue;
        const a = (row + x) * 4;
        const b = a + offset;
        const d0 = image[a] - image[b];
        const d1 = image[a + 1] - image[b + 1];
        const d2 = image[a + 2] - image[b + 2];
        const d3 = image[a + 3] - image[b + 3];
        sum += d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3;
      }
      if (sum > bound) return sum;
    }
    return sum;
  }

  /** `distance` for a target patch wholly inside the level: no edge to check. */
  private within(t: number, s: number, bound: number): number {
    const { width, image } = this;
    const offset = (s - t) * 4;
    const next = (width - SIDE) * 4;
    let a = (t - R * width - R) * 4;
    let sum = 0;
    for (let dy = 0; dy < SIDE; dy++, a += next) {
      for (let dx = 0; dx < SIDE; dx++, a += 4) {
        const b = a + offset;
        const d0 = image[a] - image[b];
        const d1 = image[a + 1] - image[b + 1];
        const d2 = image[a + 2] - image[b + 2];
        const d3 = image[a + 3] - image[b + 3];
        sum += d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3;
        if (sum > bound) return sum;
      }
    }
    return sum;
  }

  /** Recomputes every target's cost, its match kept (after the image changed). */
  *measure(): Steps<void> {
    for (const [from, to] of runsOf(this.targets.length, FEW * 4)) {
      this.measureRun(from, to);
      yield;
    }
  }

  private measureRun(from: number, to: number) {
    const { width, height, image, targets, match, cost } = this;
    const next = (width - SIDE) * 4;
    for (let k = from; k < to; k++) {
      const t = targets[k];
      const tx = t % width;
      const ty = (t - tx) / width;
      if (tx < R || ty < R || tx >= width - R || ty >= height - R) {
        cost[t] = this.distance(t, match[t], Number.POSITIVE_INFINITY);
        continue;
      }
      // `within` with nothing to stop at.
      const offset = (match[t] - t) * 4;
      let a = (t - R * width - R) * 4;
      let sum = 0;
      for (let dy = 0; dy < SIDE; dy++, a += next) {
        for (let dx = 0; dx < SIDE; dx++, a += 4) {
          const b = a + offset;
          const d0 = image[a] - image[b];
          const d1 = image[a + 1] - image[b + 1];
          const d2 = image[a + 2] - image[b + 2];
          const d3 = image[a + 3] - image[b + 3];
          sum += d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3;
        }
      }
      cost[t] = sum;
    }
  }

  /**
   * One PatchMatch pass: each patch tries its neighbour's match moved
   * along, then random places around its best, `reach` pixels away at
   * first and half as far each time.
   */
  *pass(forward: boolean, reach: number): Steps<void> {
    for (const [from, to] of runsOf(this.targets.length, FEW)) {
      this.passRun(forward, reach, from, to);
      yield;
    }
  }

  private passRun(forward: boolean, reach: number, from: number, to: number) {
    const { width, height } = this;
    const { targets, isTarget, match, cost, blocked, random } = this;
    const step = forward ? 1 : -1;
    const n = targets.length;
    const right = width - R;
    const bottom = height - R;
    for (let k = from; k < to; k++) {
      const t = targets[forward ? k : n - 1 - k];
      const tx = t % width;
      const ty = (t - tx) / width;
      const inner = tx >= R && ty >= R && tx < right && ty < bottom;
      let best = match[t];
      let bestCost = cost[t];
      let bx = best % width;
      let by = (best - bx) / width;
      for (let tries = 0; tries < 2; tries++) {
        // The neighbour before, already done this pass: its match, moved along.
        const before = tries === 0 ? t - step : t - step * width;
        const inside =
          tries === 0
            ? tx - step >= 0 && tx - step < width
            : ty - step >= 0 && ty - step < height;
        if (!inside || !isTarget[before]) continue;
        const s = match[before] + (tries === 0 ? step : step * width);
        const sx = s % width;
        const sy = (s - sx) / width;
        if (s === best || sx < R || sy < R || sx >= right || sy >= bottom) {
          continue;
        }
        if (blocked[s]) continue;
        const d = inner
          ? this.within(t, s, bestCost)
          : this.distance(t, s, bestCost);
        if (d < bestCost) {
          best = s;
          bestCost = d;
          bx = sx;
          by = sy;
        }
      }
      for (let radius = reach; radius >= 1; radius >>= 1) {
        const sx = bx + Math.round((random() * 2 - 1) * radius);
        const sy = by + Math.round((random() * 2 - 1) * radius);
        if (sx < R || sy < R || sx >= right || sy >= bottom) continue;
        const s = sy * width + sx;
        if (s === best || blocked[s]) continue;
        const d = inner
          ? this.within(t, s, bestCost)
          : this.distance(t, s, bestCost);
        if (d < bestCost) {
          best = s;
          bestCost = d;
          bx = sx;
          by = sy;
        }
      }
      match[t] = best;
      cost[t] = bestCost;
    }
  }

  /**
   * Each hole pixel becomes the average of what the patches over it say,
   * the better matches weighing more (`uniform` while costs are stale).
   * Pixel by pixel, the patches over it in the targets' order: the float32
   * sums add as they would patch by patch.
   */
  *vote(uniform = false): Steps<void> {
    const { width } = this;
    const { box } = this.level;
    const { targets, match, cost } = this;
    // The 75th percentile of the costs sets how fast weight falls.
    const spread = uniform ? 1 : Math.max(1, yield* this.costAt(0.75));
    // Each target's weight and offset to its match, over the hole's box
    // grown by a patch (every patch over a hole pixel is a target there).
    const grown = grownBox(this.level);
    const { x: left, y: top, width: across, height: down } = grown;
    const weights = new Float64Array(across * down);
    const offsets = new Int32Array(across * down);
    for (const [from, to] of runsOf(targets.length, MANY / 4)) {
      for (let k = from; k < to; k++) {
        const t = targets[k];
        const tx = t % width;
        const ty = (t - tx) / width;
        const at = (ty - top) * across + tx - left;
        weights[at] = uniform ? 1 : Math.exp(-cost[t] / (2 * spread)) + 1e-6;
        offsets[at] = match[t] - t;
      }
      yield;
    }
    // Rows of about as many pixels of the hole's box as a step takes.
    const rows = Math.max(1, Math.floor((FEW * 4) / box.width));
    for (const [from, to] of runsOf(box.height, rows)) {
      this.voteRows(box.y + from, box.y + to, grown, weights, offsets);
      yield;
    }
  }

  /**
   * The cost a share (0–1) of the way up all the targets' costs, sorted:
   * told without sorting them. A cost is a float32 from 0 up, so its bits
   * order as it does: those that share the wanted one's upper bits are
   * found by counting, and only they are sorted.
   */
  private *costAt(share: number): Steps<number> {
    const { targets, cost } = this;
    if (!targets.length) return 1;
    const bits = new Uint32Array(cost.buffer, cost.byteOffset, cost.length);
    const counts = new Uint32Array(1 << 16);
    for (const [from, to] of runsOf(targets.length, MANY)) {
      for (let k = from; k < to; k++) counts[bits[targets[k]] >>> 16]++;
      yield;
    }
    let left = Math.floor(targets.length * share);
    let upper = 0;
    while (left >= counts[upper]) left -= counts[upper++];
    const same = new Float32Array(counts[upper]);
    let n = 0;
    for (const [from, to] of runsOf(targets.length, MANY)) {
      for (let k = from; k < to; k++) {
        const t = targets[k];
        if (bits[t] >>> 16 === upper) same[n++] = cost[t];
      }
      yield;
    }
    return same.sort()[left];
  }

  /** Rows `from` to `to` of the picture, voted on. */
  private voteRows(
    from: number,
    to: number,
    { x: left, y: top, width: across }: PixelBox,
    weights: Float64Array,
    offsets: Int32Array,
  ) {
    const { width, height, image } = this;
    const { hole, box } = this.level;
    const fround = Math.fround;
    for (let y = from; y < to; y++) {
      const y0 = Math.max(0, y - R);
      const y1 = Math.min(height - 1, y + R);
      for (let x = box.x; x < box.x + box.width; x++) {
        const p = y * width + x;
        if (!hole[p]) continue;
        const x0 = Math.max(0, x - R);
        const x1 = Math.min(width - 1, x + R);
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let weight = 0;
        for (let ty = y0; ty <= y1; ty++) {
          let at = (ty - top) * across + x0 - left;
          for (let tx = x0; tx <= x1; tx++, at++) {
            const w = weights[at];
            const s = (p + offsets[at]) * 4;
            r = fround(r + w * image[s]);
            g = fround(g + w * image[s + 1]);
            b = fround(b + w * image[s + 2]);
            a = fround(a + w * image[s + 3]);
            weight = fround(weight + w);
          }
        }
        if (!weight) continue;
        // In place: patches come from outside the hole, never from here.
        image[p * 4] = r / weight;
        image[p * 4 + 1] = g / weight;
        image[p * 4 + 2] = b / weight;
        image[p * 4 + 3] = a / weight;
      }
    }
  }

  /**
   * Fill-and-vote rounds. The costs after the last vote are left: nothing
   * reads them (the next level starts from the matches).
   */
  *settle(
    rounds: number,
    reach: number,
    told: (share: number) => void,
  ): Steps<void> {
    for (let round = 0; round < rounds; round++) {
      yield* this.pass(true, reach);
      told((round + 0.4) / rounds);
      yield* this.pass(false, reach);
      told((round + 0.8) / rounds);
      yield* this.vote();
      if (round < rounds - 1) yield* this.measure();
      told((round + 1) / rounds);
    }
  }
}

/** The hole smoothly filled from its edge: where the coarsest level starts. */
function smoothFill(level: Level) {
  const known = new Uint8Array(level.hole.length);
  for (let i = 0; i < known.length; i++) known[i] = level.hole[i] ? 0 : 1;
  solveMembrane(level.image, known, level.width, level.height, 4);
}

/**
 * `picture` with the pixels where `hole` is set (1) rebuilt from the rest
 * of it. Give a box of the photo with some room around the hole: the fill
 * takes its texture from anywhere in it but `avoid` (1 where not to sample:
 * Photoshop's sampling area, the other way round). The same seed gives the
 * same fill. Bytes come back rounded; levels (floats) as the votes make them,
 * in `picture`'s own array with `inPlace` (no copy: for a picture read only
 * to be filled). All at once; `inpaintSteps` gives the same a step at a time.
 */
export const inpaint = <T extends Pixels | LevelPixels>(
  picture: T,
  hole: Uint8Array,
  options: FillOptions = {},
): T => finish(inpaintSteps(picture, hole, options));

export type FillOptions = {
  seed?: number;
  avoid?: Uint8Array;
  inPlace?: boolean;
};

/** `inpaint`, a step of a few milliseconds at a time; `told` hears how much of it is done, 0–1. */
export function* inpaintSteps<T extends Pixels | LevelPixels>(
  picture: T,
  hole: Uint8Array,
  options: FillOptions = {},
  told: (done: number) => void = () => {},
): Steps<T> {
  const { width, height } = picture;
  const bounds = boundsOf(hole, width, height);
  if (!bounds) return { width, height, data: picture.data.slice() } as T;
  const random = seededRandom(options.seed ?? 1);

  // Levels from full size down to a hole a dozen or so pixels across, while
  // there is room for patches around it.
  const levels = [
    yield* levelOf(
      picture,
      hole,
      options.avoid ?? null,
      bounds,
      options.inPlace ?? false,
    ),
  ];
  for (;;) {
    const last = levels[levels.length - 1];
    if (
      Math.max(last.box.width, last.box.height) <= COARSEST ||
      Math.min(last.width, last.height) < 4 * SIDE
    ) {
      break;
    }
    levels.push(yield* halve(last));
  }

  const roundsAt = (index: number) =>
    index === levels.length - 1
      ? ROUNDS.coarsest
      : index === 0
        ? ROUNDS.finest
        : ROUNDS.middle;
  // Each level takes as long as it is large, over its rounds.
  const shares = levels.map(
    ({ box }, index) => box.width * box.height * roundsAt(index),
  );
  const all = shares.reduce((sum, share) => sum + share, 0);
  let before = 0;

  let previous: Field | null = null;
  for (let index = levels.length - 1; index >= 0; index--) {
    const level = levels[index];
    const field: Field = yield* Field.of(level, random);
    if (!field.sources) {
      // Nowhere to copy from: the smooth fill is all there is.
      smoothFill(level);
      previous = null;
      continue;
    }
    if (!previous) smoothFill(level);
    // The coarser matches, twice as far, as the start.
    yield* field.start(previous);
    if (previous) yield* field.vote(true);
    yield* field.measure();
    const coarsest = index === levels.length - 1;
    const share = shares[index];
    const done = before;
    yield* field.settle(
      roundsAt(index),
      // Matches from the coarser level are close: look near them.
      coarsest ? Math.max(level.width, level.height) : NEAR,
      (part) => told((done + share * part) / all),
    );
    before += share;
    previous = field;
  }

  const filled = levels[0].image;
  // Levels: the full-size level is the picture with the hole filled.
  if (picture.data instanceof Float32Array) {
    return { width, height, data: filled } as T;
  }
  const data = picture.data.slice();
  for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
    const row = y * width;
    for (let i = row + bounds.x; i < row + bounds.x + bounds.width; i++) {
      if (!hole[i]) continue;
      for (let c = 0; c < 4; c++) data[i * 4 + c] = filled[i * 4 + c];
    }
  }
  return { width, height, data } as T;
}
