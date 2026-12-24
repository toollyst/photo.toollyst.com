import { describe, expect, it } from 'vitest';
import {
  belief,
  cellsOf,
  LEVEL,
  markFilled,
  solveSurface,
  stepAt,
  surfaceLevels,
} from '../../src/retouch/fill-match';
import { type Grid, quantize } from '../../src/retouch/kernels';
import { solveMembrane } from '../../src/retouch/membrane';
import { inpaint } from '../../src/retouch/patch-match';
import {
  cpuRunner,
  inpaintParallel,
  matchParallel,
} from '../../src/retouch/patch-match-parallel';
import { boxHole } from './helpers';

/*
 * What a fill is brought to round it (`retouch/fill-match.ts`), in levels
 * (1/255). The pictures are E-17's: a sky whose red climbs 0.18 of a level
 * a pixel (300 over 1,678 rows), its top left clear as a panorama leaves
 * it.
 */

const [W, H] = [480, 360];
/** The sky's red a row, in levels. */
const CLIMB = 300 / 1678;
const SEEDS = [1, 2, 3, 4, 5];

/** Uniform numbers from a seed (0–1), and a bell of them (a spread of 1). */
function randoms(seed: number) {
  let state = 12345 + seed * 7;
  const next = () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 2 ** 32;
  };
  const bell = () => {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += next();
    return sum - 6;
  };
  return { next, bell };
}

/** Three planes of a camera's grain: `spread` levels, neighbours alike as a blur of 0.7 px leaves them (0.6). */
function grain(seed: number, spread: number): Float32Array[] {
  const { bell } = randoms(seed);
  const reach = 3;
  const kernel = Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * 0.7 * 0.7)),
  );
  const clamp = (v: number, most: number) => Math.min(most, Math.max(0, v));
  return [0, 1, 2].map(() => {
    const noise = Float32Array.from({ length: W * H }, bell);
    const [across, both] = [new Float32Array(W * H), new Float32Array(W * H)];
    for (const [from, to, dx, dy] of [
      [noise, across, 1, 0],
      [across, both, 0, 1],
    ] as const) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          for (let i = -reach; i <= reach; i++) {
            const at = clamp(y + dy * i, H - 1) * W + clamp(x + dx * i, W - 1);
            to[y * W + x] += kernel[i + reach] * from[at];
          }
        }
      }
    }
    const square = both.reduce((sum, v) => sum + v * v, 0) / both.length;
    return both.map((v) => (v * spread) / Math.sqrt(square));
  });
}

/** The first row that is picture in column `x`, the clear `band` px deep at the left and none at the right. */
const topOf = (x: number, band: number) =>
  Math.round(band * Math.min(1, (1 - x / W) * 3.2));

/** The steep sky (0–1 floats), its top clear; `noise` planes of grain over it. */
function steepSky(band: number, noise: Float32Array[]) {
  const floats = new Float32Array(W * H * 4);
  const hole = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (y < topOf(x, band)) {
        hole[p] = 1;
        continue;
      }
      const t = y / 1678;
      floats[p * 4] = (40 + 300 * t + (25 * x) / W + noise[0][p]) / 255;
      floats[p * 4 + 1] = (60 + 240 * t + (20 * x) / W + noise[1][p]) / 255;
      floats[p * 4 + 2] = (150 + 140 * t + noise[2][p]) / 255;
      floats[p * 4 + 3] = 1;
    }
  }
  return { floats, hole };
}

/**
 * How far the red steps where the fill meets the picture, past the sky's
 * own climb: means of ten rows either side, two pixels off it, over 16
 * columns; the mean of its size along the edge.
 */
function edgeStep(filled: ArrayLike<number>, band: number): number {
  let sum = 0;
  let count = 0;
  for (let from = 0; from + 16 < W; from += 16) {
    if (topOf(from + 15, band) < 12) continue;
    let inside = 0;
    let outside = 0;
    for (let x = from; x < from + 16; x++) {
      const top = topOf(x, band);
      for (let k = 0; k < 10; k++) {
        inside += filled[((top - 3 - k) * W + x) * 4];
        outside += filled[((top + 2 + k) * W + x) * 4];
      }
    }
    sum += Math.abs(((outside - inside) / 160) * 255 - CLIMB * 14);
    count++;
  }
  return sum / count;
}

const meanOf = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;

describe('a filled sky meets the picture round it', () => {
  // A little noise, none alike, so a flat sky is not one value; and a
  // photo's at a high ISO, its neighbours alike.
  const flat = (seed: number) => {
    const { bell } = randoms(seed);
    return [0, 1, 2].map(() =>
      Float32Array.from({ length: W * H }, () => bell() * 0.3),
    );
  };
  for (const [name, band, noise] of [
    ['whose clear ends on a cell’s edge', 48, flat],
    ['whose clear ends within a cell', 50, flat],
    ['with a camera’s grain', 48, (seed: number) => grain(seed, 6)],
  ] as const) {
    it(`no step larger than the sequential fill leaves, ${name}`, () => {
      const steps = SEEDS.map((seed) => {
        const { floats, hole } = steepSky(band, noise(seed));
        const levels = {
          data: floats.map((v) => v * 255),
          width: W,
          height: H,
        };
        const old = inpaint(levels, hole, { seed }).data;
        return {
          old: edgeStep(
            old.map((v) => v / 255),
            band,
          ),
          now: edgeStep(inpaintParallel(floats, W, H, hole, { seed }), band),
        };
      });
      // Before the match: 2.93 against 2.16, 4.47 against 3.66, and with
      // grain 4.20 against 3.41.
      expect(meanOf(steps.map((s) => s.now))).toBeLessThanOrEqual(
        meanOf(steps.map((s) => s.old)),
      );
    }, 180_000);
  }
});

/** The bits of `hole` (`markFilled`). */
function bitsOf(hole: Uint8Array, width: number, height: number) {
  const { cellsW, cellsH } = cellsOf(width, height);
  const bits = new Uint32Array(cellsW * cellsH * 2);
  hole.forEach((v, p) => {
    if (v) markFilled(bits, cellsW, p % width, Math.floor(p / width));
  });
  return bits;
}

/** `filled` brought to what is round it, on its own. */
function matched(
  filled: Float32Array,
  width: number,
  height: number,
  hole: Uint8Array,
) {
  const data = filled.slice();
  matchParallel({ data, width, height }, bitsOf(hole, width, height));
  return data;
}

/** How far `now` is from `before` where `at` says, in levels: the mean, and what 99 in 100 are within. */
function changed(
  now: Float32Array,
  before: Float32Array,
  at: (p: number) => boolean,
) {
  const sizes: number[] = [];
  for (let p = 0; p < now.length / 4; p++) {
    if (!at(p)) continue;
    for (let c = 0; c < 3; c++) {
      sizes.push(Math.abs(now[p * 4 + c] - before[p * 4 + c]) * 255);
    }
  }
  sizes.sort((a, b) => a - b);
  return {
    mean: meanOf(sizes),
    most: sizes[Math.floor(sizes.length * 0.99)],
  };
}

describe('within a fill', () => {
  it('two parts copied from two places meet without a step', () => {
    // The same sky, its top 96 rows a fill whose left half is 5.5 levels
    // too light, let go over 60 px: the step two pieces of a panorama left.
    const band = 96;
    const { next } = randoms(1);
    const hole = boxHole(W, H, { x: 0, y: 0, width: W, height: band });
    const floats = new Float32Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const right = Math.max(0, Math.min(1, (x - W / 2) / 60 + 0.5));
        const off = y < band ? 5.5 * (1 - right) : 0;
        const n = (next() - 0.5) * 3;
        floats.set(
          [
            (60 + 0.18 * y + n + off) / 255,
            (80 + 0.14 * y + n + off * 0.8) / 255,
            (150 + 0.08 * y + n) / 255,
            1,
          ],
          (y * W + x) * 4,
        );
      }
    }
    /** The greatest step along the rows, 24 at a time: means of 60 columns, 10 between. */
    const step = (data: Float32Array) => {
      let most = 0;
      for (let from = 0; from + 24 <= band; from += 24) {
        const column = Array.from({ length: W }, (_, x) => {
          let sum = 0;
          for (let y = from; y < from + 24; y++) sum += data[(y * W + x) * 4];
          return (sum / 24) * 255;
        });
        const at = (x: number) => meanOf(column.slice(x, x + 60));
        for (let x = 0; x + 130 <= W; x++) {
          most = Math.max(most, Math.abs(at(x + 70) - at(x)));
        }
      }
      return most;
    };
    expect(step(floats)).toBeGreaterThan(4);
    expect(step(matched(floats, W, H, hole))).toBeLessThan(1);
  });
});

describe('what is content, not light, stays', () => {
  // A steep sky over a wall, the left of it all clear, as a tilted shot's.
  const [width, height] = [640, 420];
  const skyline = 200;
  const bricks = (x: number, y: number) => {
    const row = Math.floor((y - skyline) / 14);
    const along = x + (row % 2) * 16;
    if ((y - skyline) % 14 < 2 || along % 32 < 2) return [190, 184, 176];
    return [150 + ((row * 7 + Math.floor(along / 32) * 13) % 5) * 5, 86, 70];
  };
  for (const [name, wall] of [
    ['a plain wall', () => [172, 160, 146]],
    ['bricks', bricks],
  ] as const) {
    it(`${name} under a skyline the clear crosses`, () => {
      for (const seed of [1, 2]) {
        const floats = new Float32Array(width * height * 4);
        const hole = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) {
          const left = Math.round(30 + (90 * y) / height);
          for (let x = 0; x < width; x++) {
            const p = y * width + x;
            if (x < left) {
              hole[p] = 1;
              continue;
            }
            const t = y / 1678;
            const color =
              y < skyline
                ? [60 + 600 * t + (40 * x) / width, 90 + 480 * t, 150 + 140 * t]
                : wall(x, y);
            floats.set([...color.map((v) => v / 255), 1], p * 4);
          }
        }
        const before = inpaintParallel(floats, width, height, hole, {
          seed,
          match: false,
        });
        const now = matched(before, width, height, hole);
        const inWall = changed(
          now,
          before,
          (p) => hole[p] === 1 && p >= (skyline + 16) * width,
        );
        expect(inWall.mean).toBeLessThan(1);
        expect(inWall.most).toBeLessThan(3);
        // The sky's light was brought to its own.
        const inSky = changed(
          now,
          before,
          (p) => hole[p] === 1 && p < (skyline - 16) * width,
        );
        expect(inSky.most).toBeGreaterThan(1);
      }
    }, 120_000);
  }
});

describe('where there is nothing to match', () => {
  const allNumbers = (data: Float32Array) => data.every(Number.isFinite);
  const { floats: sky } = steepSky(0, grain(1, 0.3));

  it('a fill with nowhere to copy from stays the smooth one it is, to the bit', () => {
    const [w, h] = [120, 90];
    const image = new Float32Array(w * h * 4);
    for (let p = 0; p < w * h; p++) {
      const y = Math.floor(p / w);
      image.set([0.2 + y * 0.004, 0.3, 0.6, 1], p * 4);
    }
    const hole = boxHole(w, h, { x: 30, y: 20, width: 60, height: 40 });
    const avoid = hole.map((v) => 1 - v);
    const now = inpaintParallel(image, w, h, hole, { avoid });
    expect(now).toEqual(
      inpaintParallel(image, w, h, hole, { avoid, match: false }),
    );
    expect(now[(40 * w + 60) * 4]).toBeGreaterThan(0.2);
  });

  it('a hole with only clear round it stays as it was filled', () => {
    const [w, h] = [120, 90];
    const hole = boxHole(w, h, { x: 30, y: 20, width: 60, height: 40 });
    const image = new Float32Array(w * h * 4);
    for (let p = 0; p < w * h; p++) {
      const y = Math.floor(p / w);
      image.set([0.2 + y * 0.004, 0.3, 0.6, hole[p] ? 1 : 0.4], p * 4);
    }
    const now = inpaintParallel(image, w, h, hole);
    expect(now).toEqual(inpaintParallel(image, w, h, hole, { match: false }));
    // Clear on its left alone: brought to the picture on its right.
    for (let p = 0; p < w * h; p++) if (p % w >= 60) image[p * 4 + 3] = 1;
    const half = inpaintParallel(image, w, h, hole);
    expect(allNumbers(half)).toBe(true);
    for (let i = 0; i < half.length; i++) {
      if (!hole[i >> 2]) expect(half[i]).toBe(image[i]);
    }
  });

  it('a stroke 1 to 3 px wide across a sky is as near it as before', () => {
    for (const wide of [1, 2, 3]) {
      const hole = new Uint8Array(W * H);
      for (let x = 0; x < W; x++) {
        for (let k = 0; k < wide; k++) hole[(150 + (x >> 2) + k) * W + x] = 1;
      }
      const off = (match: boolean) => {
        const filled = inpaintParallel(sky, W, H, hole, { match });
        expect(allNumbers(filled)).toBe(true);
        return changed(filled, sky, (p) => hole[p] === 1).mean;
      };
      expect(off(true), `${wide} px`).toBeLessThan(off(false) + 0.05);
    }
  });

  it('a picture smaller than a cell comes out whole', () => {
    for (const [w, h, box] of [
      [7, 5, { x: 2, y: 1, width: 3, height: 2 }],
      [1, 1, { x: 0, y: 0, width: 1, height: 1 }],
      [3, 40, { x: 0, y: 10, width: 3, height: 12 }],
      [40, 7, { x: 0, y: 0, width: 20, height: 7 }],
    ] as const) {
      const image = new Float32Array(w * h * 4);
      for (let p = 0; p < w * h; p++) {
        image.set([0.5, 0.25 + (p % w) * 0.01, 0.75, 1], p * 4);
      }
      const hole = boxHole(w, h, box);
      const filled = inpaintParallel(image, w, h, hole);
      expect(allNumbers(filled)).toBe(true);
      for (let i = 0; i < filled.length; i++) {
        if (i % 4 === 0) expect(filled[i]).toBeCloseTo(0.5, 2);
        if (!hole[i >> 2]) expect(filled[i]).toBe(image[i]);
      }
    }
  });

  it('a sky brighter than white goes on brighter than white', () => {
    const { floats, hole } = steepSky(48, grain(1, 0.3));
    for (let i = 0; i < floats.length; i++) {
      if (i % 4 < 3 && !hole[i >> 2]) floats[i] += 1;
    }
    const filled = inpaintParallel(floats, W, H, hole);
    // The sky's own light above it: 1.16 at the top.
    expect(filled[(20 * W + 40) * 4]).toBeGreaterThan(1.1);
    expect(edgeStep(filled, 48)).toBeLessThan(1);
  });
});

describe('in whole numbers', () => {
  it('the surface is the healing brush’s membrane, to a tenth of a level', () => {
    // A ring of known cells, an odd size, and what it is off by along it.
    const [w, h] = [83, 61];
    const known = new Uint8Array(w * h);
    const real = new Float32Array(w * h * 3);
    const surface = cpuRunner.list(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (Math.abs(Math.hypot(x - 40, y - 28) - 24) > 1) continue;
        const p = y * w + x;
        known[p] = 1;
        const at = Math.atan2(y - 28, x - 40);
        const values = [9 * Math.sin(at), 5 * Math.cos(2 * at), at];
        for (const [c, v] of values.entries()) {
          real[p * 3 + c] = v;
          surface.data[p * 4 + c] = Math.round(v * LEVEL);
        }
        surface.data[p * 4 + 3] = 7;
      }
    }
    solveMembrane(real, known, w, h, 3);
    solveSurface(cpuRunner, surfaceLevels(cpuRunner, w, h), surface, 8);
    let apart = 0;
    for (let p = 0; p < w * h; p++) {
      for (let c = 0; c < 3; c++) {
        const v = (surface.data[p * 4 + c] | 0) / LEVEL;
        apart = Math.max(apart, Math.abs(v - real[p * 3 + c]));
      }
    }
    expect(apart).toBeLessThan(0.1);
  });

  it('the step at the edge is the one real numbers give, to a tenth of a level', () => {
    const [w, h] = [Math.ceil(W / 4), Math.ceil(H / 4)];
    let compared = 0;
    let worst = 0;
    for (const [seed, spread] of [
      [1, 0.3],
      [2, 6],
    ]) {
      const { floats, hole } = steepSky(48, grain(seed, spread));
      const filled = inpaintParallel(floats, W, H, hole, {
        seed,
        match: false,
      });
      const holes = cpuRunner.list(bitsOf(hole, W, H));
      const base: Grid = {
        width: W,
        height: H,
        channels: 4,
        data: filled,
        fixed: Int32Array.from(filled, quantize),
      };
      const [inner, outer] = [cpuRunner.picture(w, h), cpuRunner.picture(w, h)];
      const { cellsW, cellsH } = cellsOf(W, H);
      cpuRunner.run('means', [w, h], { base, holes, inner, outer }, { cellsW });
      for (let cy = 0; cy < cellsH; cy++) {
        for (let cx = 0; cx < cellsW; cx++) {
          const found = stepAt(outer, inner, cx, cy);
          if (!found || !belief(found)) continue;
          const real = realStep(outer, inner, cx, cy);
          for (let c = 0; c < 3; c++) {
            const apart = Math.abs(found.step[c] / LEVEL - real[c]);
            worst = Math.max(worst, apart);
          }
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(200);
    expect(worst).toBeLessThan(0.1);
  });
});

/** `stepAt` in real numbers, in levels: least squares with a quarter added a small cell to the slopes' squares. */
function realStep(outer: Grid, inner: Grid, cx: number, cy: number) {
  const points = (side: Grid) => {
    const out: { x: number; y: number; v: number[] }[] = [];
    for (let j = cy * 2 - 5; j <= cy * 2 + 6; j++) {
      for (let i = cx * 2 - 5; i <= cx * 2 + 6; i++) {
        if (i < 0 || j < 0 || i >= side.width || j >= side.height) continue;
        const p = (j * side.width + i) * 4;
        const [r, g, b, n] = side.data.subarray(p, p + 4);
        if (n * 65536 < 8) continue;
        out.push({
          x: i - cx * 2 - 0.5,
          y: j - cy * 2 - 0.5,
          v: [r, g, b].map((v) => v * 255),
        });
      }
    }
    return out;
  };
  const picture = points(outer);
  const fill = points(inner);
  return [0, 1, 2].map((c) => {
    const rows = [0, 1, 2].map(() => [0, 0, 0, 0]);
    for (const { x, y, v } of picture) {
      const at = [1, x, y];
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) rows[i][j] += at[i] * at[j];
        rows[i][3] += at[i] * v[c];
      }
    }
    rows[1][1] += picture.length / 4;
    rows[2][2] += picture.length / 4;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        if (j === i) continue;
        const by = rows[j][i] / rows[i][i];
        for (let k = i; k < 4; k++) rows[j][k] -= by * rows[i][k];
      }
    }
    const [a, b, d] = rows.map((row, i) => row[3] / row[i]);
    return -meanOf(fill.map(({ x, y, v }) => v[c] - a - b * x - d * y));
  });
}
