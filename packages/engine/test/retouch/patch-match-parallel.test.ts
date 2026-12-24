import { describe, expect, it } from 'vitest';
import {
  FIXED,
  floorDiv,
  quantize,
  roundDiv,
  weightedMean,
} from '../../src/retouch/kernels';
import {
  bucketFloor,
  bucketOf,
  cpuRunner,
  inpaintParallel,
  planFill,
  sampledBox,
  scheduleOf,
  WEIGHTS,
} from '../../src/retouch/patch-match-parallel';
import { boundsOf } from '../../src/retouch/pixels';
import { boxHole, discHole } from './helpers';

/** RGBA 0–1 floats `width` × `height` colored by `color(x, y)`. */
function floats(
  width: number,
  height: number,
  color: (x: number, y: number) => number[],
): Float32Array {
  const out = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 1] = color(x, y);
      out.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return out;
}

const stripes = (x: number) =>
  x % 8 < 4 ? [0.9, 0.9, 0.9] : [0.1, 0.25, 0.35];

describe('the parallel fill', () => {
  it('rebuilds stripes under a box from the stripes around it', () => {
    const [w, h] = [96, 96];
    const image = floats(w, h, (x, y) =>
      x >= 40 && x < 56 && y >= 40 && y < 56 ? [1, 0, 0] : stripes(x),
    );
    const hole = boxHole(w, h, { x: 40, y: 40, width: 16, height: 16 });
    const filled = inpaintParallel(image, w, h, hole, { seed: 3 });
    let error = 0;
    for (let y = 40; y < 56; y++) {
      for (let x = 40; x < 56; x++) {
        error += Math.abs(filled[(y * w + x) * 4] - stripes(x)[0]);
        // No red left.
        expect(filled[(y * w + x) * 4 + 1]).toBeGreaterThan(0.05);
      }
    }
    expect(error / 256).toBeLessThan(0.1);
    // Outside the hole nothing changes, to the bit.
    for (let i = 0; i < image.length; i++) {
      if (!hole[i >> 2]) expect(filled[i]).toBe(image[i]);
    }
  });

  it('fills a large hole across a horizon with what is beside it at each height', () => {
    // The coarsest level has nowhere to copy from: it is filled smoothly,
    // and the level above starts from that, not from random matches voted
    // in (which turned the ground under the horizon into sky, RT-192).
    const [w, h] = [160, 120];
    const sky = [0.6, 0.75, 0.9];
    const ground = [0.4, 0.5, 0.3];
    const image = floats(w, h, (_, y) => (y < 64 ? sky : ground));
    const box = { x: 40, y: 24, width: 80, height: 72 };
    const filled = inpaintParallel(image, w, h, boxHole(w, h, box), {
      seed: 1,
    });
    let error = 0;
    for (let y = box.y; y < box.y + box.height; y++) {
      for (let x = box.x; x < box.x + box.width; x++) {
        const want = y < 64 ? sky : ground;
        for (let c = 0; c < 3; c++) {
          error += Math.abs(filled[(y * w + x) * 4 + c] - want[c]);
        }
      }
    }
    expect(error / (box.width * box.height * 3)).toBeLessThan(0.01);
  });

  it('copies into a hole spread over the whole picture, its box all of it', () => {
    // Four corner triangles, as Straighten with Fill leaves: the hole's box
    // is the picture, but there is plenty to copy from between them (as the
    // sequential fill counts it, not by the box).
    const [w, h] = [128, 96];
    const image = floats(w, h, (x) => stripes(x));
    const hole = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y);
        if (a < 20) hole[y * w + x] = 1;
      }
    }
    const filled = inpaintParallel(image, w, h, hole, { seed: 2 });
    let error = 0;
    let count = 0;
    for (let i = 0; i < hole.length; i++) {
      if (!hole[i]) continue;
      error += Math.abs(filled[i * 4] - stripes(i % w)[0]);
      count++;
    }
    // Stripes, not the smooth fill's grey between them.
    expect(error / count).toBeLessThan(0.1);
  });

  it('fills smoothly when nothing may be sampled, never walking the hole at full size', () => {
    // Sampling painted out everywhere: no level has anywhere to copy from.
    // Only the coarsest is filled by walking to the hole's edge; each level
    // above makes that larger smoothly (a walk at full size would cross the
    // hole a pixel at a time, a picture's width each).
    const [w, h] = [160, 120];
    const image = floats(w, h, (x, y) => [x / w, y / h, 0.5]);
    const box = { x: 30, y: 20, width: 100, height: 80 };
    const hole = boxHole(w, h, box);
    const avoid = hole.map((v) => 1 - v);
    const filled = inpaintParallel(image, w, h, hole, { seed: 1, avoid });
    let error = 0;
    let jump = 0;
    for (let y = box.y; y < box.y + box.height; y++) {
      for (let x = box.x; x < box.x + box.width; x++) {
        const p = (y * w + x) * 4;
        error += Math.abs(filled[p] - x / w) + Math.abs(filled[p + 1] - y / h);
        // Smooth: no steps between neighbours, as a blockier fill shows.
        jump = Math.max(
          jump,
          Math.abs(filled[p] - filled[p - 4]),
          Math.abs(filled[p + 1] - filled[p - w * 4 + 1]),
        );
      }
    }
    // Walked to the hole's edge at each level instead: 0.061 and 0.043.
    expect(error / (box.width * box.height)).toBeLessThan(0.1);
    expect(jump).toBeLessThan(0.035);
  });

  it('fills flat color with that color, exactly', () => {
    const image = floats(64, 64, (x, y) =>
      x > 20 && x < 30 && y > 20 && y < 30 ? [0, 0, 0] : [0.25, 0.5, 0.75],
    );
    const hole = boxHole(64, 64, { x: 21, y: 21, width: 9, height: 9 });
    const filled = inpaintParallel(image, 64, 64, hole);
    expect([
      ...filled.subarray((25 * 64 + 25) * 4, (25 * 64 + 26) * 4),
    ]).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('gives the same fill for the same seed and another for another', () => {
    const [w, h] = [80, 64];
    let state = 7;
    const image = floats(w, h, () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      const v = (state % 1000) / 1000;
      return [v, 1 - v, v * 0.5];
    });
    const hole = discHole(w, h, 40, 32, 9);
    const a = inpaintParallel(image, w, h, hole, { seed: 4 });
    const b = inpaintParallel(image, w, h, hole, { seed: 4 });
    const c = inpaintParallel(image, w, h, hole, { seed: 5 });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('fills as it did where patches match perfectly, searching no further there', () => {
    // Stripes and a repeated tile with noise in it, through several
    // levels: most patches find their twin, and a perfect match is kept
    // as it is found. The fills' bits as they were before (at 4f9af6ca).
    let state = 11;
    const tile = Array.from({ length: 12 * 12 }, () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return (state % 1000) / 1000;
    });
    const tiled = (x: number, y: number) => {
      const v = tile[(y % 12) * 12 + (x % 12)];
      return [v, v * 0.6 + 0.2, 1 - v];
    };
    const fills = [
      [
        96,
        96,
        stripes,
        boxHole(96, 96, { x: 40, y: 40, width: 16, height: 16 }),
        3,
      ],
      [96, 96, stripes, discHole(96, 96, 30, 60, 11), 8],
      [256, 192, tiled, discHole(256, 192, 120, 90, 40), 1],
      [
        256,
        192,
        tiled,
        boxHole(256, 192, { x: 0, y: 60, width: 90, height: 70 }),
        2,
      ],
    ] as const;
    const digests = fills.map(([w, h, color, hole, seed]) => {
      const filled = inpaintParallel(floats(w, h, color), w, h, hole, { seed });
      const bytes = new Uint8Array(filled.buffer);
      let digest = 2166136261;
      for (const byte of bytes)
        digest = Math.imul(digest ^ byte, 16777619) >>> 0;
      return digest.toString(16);
    });
    expect(digests).toEqual(['ae5b8dc5', '6908160f', '804172cc', '6c3c843c']);
  });

  it('keeps alpha and values past 0–1, with no NaN', () => {
    const [w, h] = [72, 60];
    const image = floats(w, h, (x, y) => [
      -0.2 + x / 20,
      3 - y / 30,
      x % 6 < 3 ? 7.5 : -1.25,
      x < 36 ? 0.5 : 1,
    ]);
    const hole = boxHole(w, h, { x: 30, y: 24, width: 12, height: 10 });
    const filled = inpaintParallel(image, w, h, hole, { seed: 2 });
    let most = Number.NEGATIVE_INFINITY;
    let least = Number.POSITIVE_INFINITY;
    let alphas = new Set<number>();
    for (let p = 0; p < w * h; p++) {
      if (!hole[p]) continue;
      for (let c = 0; c < 4; c++)
        expect(Number.isFinite(filled[p * 4 + c])).toBe(true);
      most = Math.max(most, filled[p * 4 + 2]);
      least = Math.min(least, filled[p * 4 + 2]);
      alphas.add(filled[p * 4 + 3]);
    }
    expect(most).toBeGreaterThan(7);
    expect(least).toBeLessThan(-1);
    alphas = new Set([...alphas].map((a) => Math.round(a * 10) / 10));
    expect([...alphas].every((a) => a >= 0.5 && a <= 1)).toBe(true);
  });

  it('takes patches only from where it may sample', () => {
    const [w, h] = [128, 64];
    const blue = [0.05, 0.45, 0.8];
    const image = floats(w, h, (x) => (x < 64 ? stripes(x) : blue));
    const hole = boxHole(w, h, { x: 20, y: 24, width: 16, height: 16 });
    const meanRed = (filled: Float32Array) => {
      let sum = 0;
      for (let y = 24; y < 40; y++) {
        for (let x = 20; x < 36; x++) sum += filled[(y * w + x) * 4];
      }
      return sum / 256;
    };
    expect(
      meanRed(inpaintParallel(image, w, h, hole, { seed: 2 })),
    ).toBeGreaterThan(0.4);
    const avoid = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < 64; x++) avoid[y * w + x] = 1;
    expect(
      meanRed(inpaintParallel(image, w, h, hole, { seed: 2, avoid })),
    ).toBeCloseTo(blue[0], 3);
  });

  it('fills a hole at the picture’s edge', () => {
    const [w, h] = [64, 48];
    const image = floats(w, h, (x, y) => [x / w, y / h, 0.5]);
    const hole = boxHole(w, h, { x: 0, y: 10, width: 8, height: 12 });
    const filled = inpaintParallel(image, w, h, hole, { seed: 1 });
    for (let p = 0; p < w * h; p++) {
      if (!hole[p]) continue;
      expect(Math.abs(filled[p * 4 + 2] - 0.5)).toBeLessThan(1e-4);
      expect(Math.abs(filled[p * 4 + 1] - Math.floor(p / w) / h)).toBeLessThan(
        0.15,
      );
    }
  });
});

describe('sampledBox', () => {
  it('is the box round what is not avoided, all of it without avoid', () => {
    expect(sampledBox(undefined, 30, 20)).toEqual({
      x: 0,
      y: 0,
      width: 30,
      height: 20,
    });
    let seed = 3;
    const random = () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return seed / 2 ** 32;
    };
    for (const kept of [0, 0.0005, 0.01, 0.5, 1]) {
      const avoid = Uint8Array.from({ length: 70 * 50 }, () =>
        random() < kept ? 0 : 1,
      );
      expect(sampledBox(avoid, 70, 50)).toEqual(
        boundsOf(
          avoid.map((v) => (v ? 0 : 1)),
          70,
          50,
        ),
      );
    }
  });
});

describe('its whole-number steps', () => {
  it('rounds to fixed point the same way past 0–1', () => {
    expect(quantize(1)).toBe(FIXED);
    expect(quantize(-0.5 / FIXED)).toBe(0);
    expect(quantize(0.5 / FIXED)).toBe(1);
    expect(quantize(100)).toBe(63 * FIXED);
    expect(quantize(-100)).toBe(-63 * FIXED);
  });

  it('divides and rounds whole numbers as WGSL’s truncating division corrected', () => {
    expect(floorDiv(-7, 2)).toBe(-4);
    expect(floorDiv(7, 2)).toBe(3);
    expect(floorDiv(-8, 2)).toBe(-4);
    expect(roundDiv(5, 2)).toBe(3);
    expect(roundDiv(-5, 2)).toBe(-2);
    expect(roundDiv(-7, 4)).toBe(-2);
  });

  it('takes a weighted mean exactly, without passing 32 bits', () => {
    let state = 3;
    const random = () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state / 0x7fffffff;
    };
    for (let n = 0; n < 2000; n++) {
      let high = 0;
      let low = 0;
      let weight = 0;
      let exact = 0;
      for (let k = 0; k < 49; k++) {
        const w = 1 + Math.floor(random() * 4095);
        const v = Math.round((random() * 2 - 1) * 63 * FIXED);
        high += w * (v >> 12);
        low += w * (v & 4095);
        weight += w;
        exact += w * v;
      }
      expect(Math.abs(high)).toBeLessThan(2 ** 31);
      expect(low).toBeLessThan(2 ** 31);
      expect(weightedMean(high, low, weight)).toBe(
        Math.floor(exact / weight + 0.5),
      );
    }
  });

  it('buckets costs eight to a power of two', () => {
    for (const cost of [0, 7, 8, 15, 16, 100, 2 ** 20 + 5, 3_287_000_000]) {
      const b = bucketOf(cost);
      expect(bucketFloor(b)).toBeLessThanOrEqual(cost);
      expect(b).toBeLessThan(240);
      if (b + 1 < 240) expect(bucketFloor(b + 1)).toBeGreaterThan(cost);
    }
    // The spread: the floor of the 75th percentile's bucket, the counts cleared.
    const spreadOf = (values: Uint32Array) => {
      const counts = cpuRunner.list(values);
      const spread = cpuRunner.list(4);
      cpuRunner.run('spread', [1, 1], { counts, spread }, {});
      expect([...counts.data].every((n) => n === 0)).toBe(true);
      return spread.data[0];
    };
    const counts = new Uint32Array(240);
    counts[bucketOf(10)] = 3;
    counts[bucketOf(1000)] = 1;
    expect(spreadOf(counts)).toBe(bucketFloor(bucketOf(1000)));
    expect(spreadOf(new Uint32Array(240))).toBe(1);
  });

  it('weighs a worse patch less, never nothing', () => {
    expect(WEIGHTS[0]).toBe(4095);
    expect(WEIGHTS[511]).toBe(1);
    for (let k = 1; k < 512; k++)
      expect(WEIGHTS[k]).toBeLessThanOrEqual(WEIGHTS[k - 1]);
  });

  it('plans the sequential fill’s levels', () => {
    const levels = planFill(
      3000,
      2960,
      { x: 1200, y: 888, width: 600, height: 560 },
      { x: 0, y: 0, width: 3000, height: 2960 },
      false,
    );
    expect(levels.map((l) => l.box.width)).toEqual([
      600, 300, 150, 75, 38, 20, 11,
    ]);
    // At full size, short jumps only: the matches come up laid.
    const { rounds } = scheduleOf(levels, 0, 1);
    expect(rounds).toHaveLength(1);
    expect(rounds[0].map((s) => s.jump)).toEqual([8, 4, 2, 1]);
    // Above it, from about half the targets' box down to 1, eight rounds.
    const above = scheduleOf(levels, 1, 1).rounds;
    expect(above).toHaveLength(8);
    for (const round of above) {
      expect(round.map((s) => s.jump)).toEqual([128, 64, 32, 16, 8, 4, 2, 1]);
    }
    const coarsest = scheduleOf(levels, levels.length - 1, 1).rounds;
    expect(coarsest).toHaveLength(20);
    expect(coarsest[0].map((s) => s.jump)).toEqual([8, 4, 2, 1]);
  });

  it('jumps as far as it may when the hole is one level', () => {
    const levels = planFill(
      40,
      40,
      { x: 10, y: 10, width: 12, height: 12 },
      { x: 0, y: 0, width: 40, height: 40 },
      false,
    );
    expect(levels).toHaveLength(1);
    const { rounds } = scheduleOf(levels, 0, 1);
    expect(rounds).toHaveLength(20);
  });
});
