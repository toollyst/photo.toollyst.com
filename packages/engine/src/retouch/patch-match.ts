import { seededRandom } from '../render/random';
import { solveMembrane } from './membrane';
import {
  boundsOf,
  type LevelPixels,
  type PixelBox,
  type Pixels,
} from './pixels';
import { dilate } from './spot';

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

function levelOf(
  pixels: Pixels | LevelPixels,
  hole: Uint8Array,
  avoid: Uint8Array | null,
  box: PixelBox,
  inPlace: boolean,
): Level {
  return {
    width: pixels.width,
    height: pixels.height,
    image:
      inPlace && pixels.data instanceof Float32Array
        ? pixels.data
        : new Float32Array(pixels.data),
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
function halve(level: Level): Level {
  const { width, height, image, hole, avoid } = level;
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const out = new Float32Array(w * h * 4);
  const outHole = new Uint8Array(w * h);
  const outAvoid = avoid ? new Uint8Array(w * h) : null;
  const fround = Math.fround;
  for (let y = 0; y < h; y++) {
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
  return {
    width: w,
    height: h,
    image: out,
    hole: outHole,
    avoid: outAvoid,
    box: halvedBox(level.box),
  };
}

/**
 * Where no patch may be centered past the picture's edge: within a patch
 * of the hole or of what is not to be sampled (`near`: the hole grown by
 * a patch). Patches come from centers wholly inside the picture and not
 * here.
 */
function blockedOf(level: Level, near: Uint8Array): Uint8Array {
  const { width, height, hole, avoid } = level;
  if (!avoid) return near;
  const off = new Uint8Array(hole.length);
  for (let i = 0; i < off.length; i++) off[i] = hole[i] | avoid[i];
  return dilate(off, width, height, R);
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
 * The hole grown by a patch (`dilate` by `R`), worked out only round the
 * hole's box: nothing past it is near the hole.
 */
function nearHole(level: Level): Uint8Array {
  const { width, height, hole } = level;
  const { x: left, y: top, width: across, height: down } = grownBox(level);
  const part = new Uint8Array(across * down);
  for (let y = 0; y < down; y++) {
    const from = (y + top) * width + left;
    part.set(hole.subarray(from, from + across), y * across);
  }
  const grown = dilate(part, across, down, R);
  const near = new Uint8Array(width * height);
  for (let y = 0; y < down; y++) {
    near.set(
      grown.subarray(y * across, (y + 1) * across),
      (y + top) * width + left,
    );
  }
  return near;
}

/**
 * The indices where `set` (of a `width`-wide level) is 1 in `box`, in
 * order: all of them, when `box` holds them all.
 */
function indicesIn(set: Uint8Array, width: number, box: PixelBox): Int32Array {
  let count = 0;
  for (let y = box.y; y < box.y + box.height; y++) {
    const row = y * width;
    for (let i = row + box.x; i < row + box.x + box.width; i++) count += set[i];
  }
  const out = new Int32Array(count);
  let k = 0;
  for (let y = box.y; y < box.y + box.height; y++) {
    const row = y * width;
    for (let i = row + box.x; i < row + box.x + box.width; i++) {
      if (set[i]) out[k++] = i;
    }
  }
  return out;
}

/** One level's search: its patches touching the hole and their matches. */
class Field {
  readonly targets: Int32Array;
  /** Each target's match and its cost (only targets' are read or set). */
  readonly match: Int32Array;
  readonly cost: Float32Array;
  /** How many places patches come from. */
  readonly sources: number;
  /** Those places in order, when first picked from at random. */
  private sourceList: Int32Array | null = null;
  private readonly width: number;
  private readonly height: number;
  private readonly image: Float32Array;
  constructor(
    readonly level: Level,
    /** The hole grown by a patch: where patches touch it. */
    readonly isTarget: Uint8Array,
    /** Where patches may not come from (`blockedOf`). */
    readonly blocked: Uint8Array,
    readonly random: () => number,
  ) {
    const { width, height, image } = level;
    this.width = width;
    this.height = height;
    this.image = image;
    this.targets = indicesIn(isTarget, width, grownBox(level));
    this.match = new Int32Array(width * height);
    this.cost = new Float32Array(width * height);
    let sources = 0;
    for (let y = R; y < height - R; y++) {
      for (let i = y * width + R; i < (y + 1) * width - R; i++) {
        if (!blocked[i]) sources++;
      }
    }
    this.sources = sources;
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
  measure() {
    const { width, height, image, targets, match, cost } = this;
    const next = (width - SIDE) * 4;
    for (let k = 0; k < targets.length; k++) {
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
  pass(forward: boolean, reach: number) {
    const { width, height } = this;
    const { targets, isTarget, match, cost, blocked, random } = this;
    const step = forward ? 1 : -1;
    const n = targets.length;
    const right = width - R;
    const bottom = height - R;
    for (let k = 0; k < n; k++) {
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
  vote(uniform = false) {
    const { width, height, image } = this;
    const { hole, box } = this.level;
    const { targets, match, cost } = this;
    let spread = 1;
    if (!uniform) {
      // The 75th percentile of the costs sets how fast weight falls.
      const costs = new Float32Array(targets.length);
      for (let k = 0; k < targets.length; k++) costs[k] = cost[targets[k]];
      costs.sort();
      spread = Math.max(1, costs[Math.floor(costs.length * 0.75)] ?? 1);
    }
    // Each target's weight and offset to its match, over the hole's box
    // grown by a patch (every patch over a hole pixel is a target there).
    const {
      x: left,
      y: top,
      width: across,
      height: down,
    } = grownBox(this.level);
    const weights = new Float64Array(across * down);
    const offsets = new Int32Array(across * down);
    for (let k = 0; k < targets.length; k++) {
      const t = targets[k];
      const tx = t % width;
      const ty = (t - tx) / width;
      const at = (ty - top) * across + tx - left;
      weights[at] = uniform ? 1 : Math.exp(-cost[t] / (2 * spread)) + 1e-6;
      offsets[at] = match[t] - t;
    }
    const fround = Math.fround;
    for (let y = box.y; y < box.y + box.height; y++) {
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
  settle(rounds: number, reach: number) {
    for (let round = 0; round < rounds; round++) {
      this.pass(true, reach);
      this.pass(false, reach);
      this.vote();
      if (round < rounds - 1) this.measure();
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
 * to be filled).
 */
export function inpaint<T extends Pixels | LevelPixels>(
  picture: T,
  hole: Uint8Array,
  options: { seed?: number; avoid?: Uint8Array; inPlace?: boolean } = {},
): T {
  const { width, height } = picture;
  const bounds = boundsOf(hole, width, height);
  if (!bounds) return { width, height, data: picture.data.slice() } as T;
  const random = seededRandom(options.seed ?? 1);

  // Levels from full size down to a hole a dozen or so pixels across, while
  // there is room for patches around it.
  const levels = [
    levelOf(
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
    levels.push(halve(last));
  }

  let previous: Field | null = null;
  for (let index = levels.length - 1; index >= 0; index--) {
    const level = levels[index];
    const near = nearHole(level);
    const field = new Field(level, near, blockedOf(level, near), random);
    if (!field.sources) {
      // Nowhere to copy from: the smooth fill is all there is.
      smoothFill(level);
      previous = null;
      continue;
    }
    if (!previous) {
      smoothFill(level);
      for (const t of field.targets) field.match[t] = field.randomSource();
    } else {
      // The coarser matches, twice as far, as the start.
      const up = previous;
      const cw = up.level.width;
      for (const t of field.targets) {
        const x = t % level.width;
        const y = (t - x) / level.width;
        const parent =
          Math.min(up.level.height - 1, y >> 1) * cw + Math.min(cw - 1, x >> 1);
        const m = up.isTarget[parent] ? up.match[parent] : -1;
        let s = -1;
        if (m >= 0) {
          const sx = (m % cw) * 2 + (x & 1);
          const sy = Math.floor(m / cw) * 2 + (y & 1);
          if (field.isSource(sx, sy)) s = sy * level.width + sx;
        }
        field.match[t] = s >= 0 ? s : field.randomSource();
      }
      field.vote(true);
    }
    field.measure();
    const coarsest = index === levels.length - 1;
    field.settle(
      coarsest ? ROUNDS.coarsest : index === 0 ? ROUNDS.finest : ROUNDS.middle,
      // Matches from the coarser level are close: look near them.
      coarsest ? Math.max(level.width, level.height) : NEAR,
    );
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
