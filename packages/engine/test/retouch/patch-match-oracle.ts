// The fill as it was (src/retouch/patch-match.ts at 0b131f45), word for
// word but its imports: the oracle the faster one must match bit for bit
// (patch-match-same.test.ts). Never change it.

import { seededRandom } from '../../src/render/random';
import { solveMembrane } from '../../src/retouch/membrane';
import {
  boundsOf,
  type LevelPixels,
  type Pixels,
} from '../../src/retouch/pixels';
import { dilate } from '../../src/retouch/spot';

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
};

function levelOf(
  pixels: Pixels | LevelPixels,
  hole: Uint8Array,
  avoid: Uint8Array | null,
): Level {
  return {
    width: pixels.width,
    height: pixels.height,
    image: Float32Array.from(pixels.data),
    hole,
    avoid,
  };
}

/**
 * Half the size: hole where any child is, the average of the children
 * elsewhere; kept from where any child is.
 */
function halve(level: Level): Level {
  const { width, height, image, hole, avoid } = level;
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const out = new Float32Array(w * h * 4);
  const outHole = new Uint8Array(w * h);
  const outAvoid = avoid ? new Uint8Array(w * h) : null;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = y * w + x;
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
  return { width: w, height: h, image: out, hole: outHole, avoid: outAvoid };
}

/**
 * Centers of patches wholly inside the picture, outside the hole and
 * outside what is not to be sampled.
 */
function sourcesOf(level: Level): Uint8Array {
  const { width, height, hole, avoid } = level;
  let off = hole;
  if (avoid) {
    off = new Uint8Array(hole.length);
    for (let i = 0; i < off.length; i++) off[i] = hole[i] | avoid[i];
  }
  const near = dilate(off, width, height, R);
  const valid = new Uint8Array(width * height);
  for (let y = R; y < height - R; y++) {
    for (let x = R; x < width - R; x++) {
      const i = y * width + x;
      if (!near[i]) valid[i] = 1;
    }
  }
  return valid;
}

/** One level's search: its patches touching the hole and their matches. */
class Field {
  readonly targets: Int32Array;
  readonly isTarget: Uint8Array;
  readonly match: Int32Array;
  readonly cost: Float32Array;
  readonly validList: Int32Array;

  constructor(
    readonly level: Level,
    readonly valid: Uint8Array,
    readonly random: () => number,
  ) {
    const { width, height, hole } = level;
    this.isTarget = dilate(hole, width, height, R);
    const list: number[] = [];
    for (let i = 0; i < this.isTarget.length; i++) {
      if (this.isTarget[i]) list.push(i);
    }
    this.targets = Int32Array.from(list);
    const sources: number[] = [];
    for (let i = 0; i < valid.length; i++) if (valid[i]) sources.push(i);
    this.validList = Int32Array.from(sources);
    this.match = new Int32Array(width * height).fill(-1);
    this.cost = new Float32Array(width * height);
  }

  randomSource(): number {
    return this.validList[Math.floor(this.random() * this.validList.length)];
  }

  /** Sum of squared differences of the patches at t and s, stopping past `bound`. */
  distance(t: number, s: number, bound: number): number {
    const { width, height, image } = this.level;
    const tx = t % width;
    const ty = (t - tx) / width;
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

  /** Recomputes every target's cost, its match kept (after the image changed). */
  measure() {
    for (const t of this.targets) {
      this.cost[t] = this.distance(t, this.match[t], Number.POSITIVE_INFINITY);
    }
  }

  /**
   * One PatchMatch pass: each patch tries its neighbour's match moved
   * along, then random places around its best, `reach` pixels away at
   * first and half as far each time.
   */
  pass(forward: boolean, reach: number) {
    const { width, height } = this.level;
    const { targets, isTarget, match, cost, valid, random } = this;
    const step = forward ? 1 : -1;
    const n = targets.length;
    const right = width - R;
    const bottom = height - R;
    for (let k = 0; k < n; k++) {
      const t = targets[forward ? k : n - 1 - k];
      const tx = t % width;
      const ty = (t - tx) / width;
      let best = match[t];
      let bestCost = cost[t];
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
        if (!valid[s]) continue;
        const d = this.distance(t, s, bestCost);
        if (d < bestCost) {
          best = s;
          bestCost = d;
        }
      }
      for (let radius = reach; radius >= 1; radius >>= 1) {
        const bx = best % width;
        const by = (best - bx) / width;
        const sx = bx + Math.round((random() * 2 - 1) * radius);
        const sy = by + Math.round((random() * 2 - 1) * radius);
        if (sx < R || sy < R || sx >= right || sy >= bottom) continue;
        const s = sy * width + sx;
        if (s === best || !valid[s]) continue;
        const d = this.distance(t, s, bestCost);
        if (d < bestCost) {
          best = s;
          bestCost = d;
        }
      }
      match[t] = best;
      cost[t] = bestCost;
    }
  }

  /**
   * Each hole pixel becomes the average of what the patches over it say,
   * the better matches weighing more (`uniform` while costs are stale).
   */
  vote(uniform = false) {
    const { width, height, image, hole } = this.level;
    const { targets, match, cost } = this;
    let spread = 1;
    if (!uniform) {
      // The 75th percentile of the costs sets how fast weight falls.
      const costs = Float32Array.from(targets, (t) => cost[t]).sort();
      spread = Math.max(1, costs[Math.floor(costs.length * 0.75)] ?? 1);
    }
    const sum = new Float32Array(width * height * 4);
    const weight = new Float32Array(width * height);
    for (const t of targets) {
      const w = uniform ? 1 : Math.exp(-cost[t] / (2 * spread)) + 1e-6;
      const tx = t % width;
      const ty = (t - tx) / width;
      const offset = match[t] - t;
      for (let dy = -R; dy <= R; dy++) {
        const y = ty + dy;
        if (y < 0 || y >= height) continue;
        for (let dx = -R; dx <= R; dx++) {
          const x = tx + dx;
          if (x < 0 || x >= width) continue;
          const p = y * width + x;
          if (!hole[p]) continue;
          const s = (p + offset) * 4;
          for (let c = 0; c < 4; c++) sum[p * 4 + c] += w * image[s + c];
          weight[p] += w;
        }
      }
    }
    for (let p = 0; p < hole.length; p++) {
      if (!hole[p] || !weight[p]) continue;
      for (let c = 0; c < 4; c++) image[p * 4 + c] = sum[p * 4 + c] / weight[p];
    }
  }

  /** Fill-and-vote rounds. */
  settle(rounds: number, reach: number) {
    for (let round = 0; round < rounds; round++) {
      this.pass(true, reach);
      this.pass(false, reach);
      this.vote();
      this.measure();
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
 * same fill. Bytes come back rounded; levels (floats) as the votes make them.
 */
export function inpaint<T extends Pixels | LevelPixels>(
  picture: T,
  hole: Uint8Array,
  options: { seed?: number; avoid?: Uint8Array } = {},
): T {
  const data = picture.data.slice();
  const { width, height } = picture;
  if (!boundsOf(hole, width, height)) return { width, height, data } as T;
  const random = seededRandom(options.seed ?? 1);

  // Levels from full size down to a hole a dozen or so pixels across, while
  // there is room for patches around it.
  const levels = [levelOf(picture, hole, options.avoid ?? null)];
  for (;;) {
    const last = levels[levels.length - 1];
    const box = boundsOf(last.hole, last.width, last.height);
    if (
      !box ||
      Math.max(box.width, box.height) <= COARSEST ||
      Math.min(last.width, last.height) < 4 * SIDE
    ) {
      break;
    }
    levels.push(halve(last));
  }

  let previous: Field | null = null;
  for (let index = levels.length - 1; index >= 0; index--) {
    const level = levels[index];
    const valid = sourcesOf(level);
    const field = new Field(level, valid, random);
    if (!field.validList.length) {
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
          if (sx < level.width && sy < level.height) {
            const at = sy * level.width + sx;
            if (valid[at]) s = at;
          }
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
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i]) continue;
    for (let c = 0; c < 4; c++) data[i * 4 + c] = filled[i * 4 + c];
  }
  return { width, height, data } as T;
}
