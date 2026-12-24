import { describe, expect, it } from 'vitest';
import { inpaint } from '../../src/retouch/patch-match';
import { inpaintParallel } from '../../src/retouch/patch-match-parallel';

/*
 * Where something was moved from (Content-Aware Move), filled by the
 * parallel fill the GPU runs and by the sequential one it had before
 * (E-21): a person's shape cut out of a picture whose every pixel is known,
 * so what the fill is off by at its edge can be told from the picture
 * itself. The parallel one leaves no more than half a level over the
 * sequential one, which nothing shows.
 */

const W = 480;
const H = 320;
/** The hole: an ellipse as tall for its width as a person. */
const HOLE = { cx: 220, cy: 165, rx: 36, ry: 64 };
/** How far from the hole's middle a pixel is, 1 at its edge, and which way of 24. */
function placeOf(x: number, y: number) {
  const u = (x - HOLE.cx) / HOLE.rx;
  const v = (y - HOLE.cy) / HOLE.ry;
  const turn = Math.atan2(v, u) / Math.PI / 2 + 0.5;
  return { far: Math.hypot(u, v), way: Math.floor(turn * 24) % 24 };
}
const SEEDS = [1, 2, 3, 4, 5];

type Paint = (x: number, y: number, grain: () => number) => number[];
const sky = (v: number) => [v, v * 1.05 + 20, v * 0.8 + 90];
const PICTURES: Record<string, Paint> = {
  'a steep sky': (x, y) => sky(40 + y * 0.36 + x * 0.02),
  'a sky with grain': (x, y, grain) =>
    sky(40 + y * 0.36 + x * 0.02 + grain() * 12),
  bricks: (x, y, grain) => {
    const row = Math.floor(y / 14);
    const mortar = y % 14 < 2 || (x + (row % 2) * 16) % 32 < 2;
    const v = (mortar ? 185 : 120) + grain() * 14;
    return mortar ? [v, v, v - 6] : [v + 30, v - 30, v - 45];
  },
  'soft marks': (x, y, grain) => {
    const v =
      110 +
      30 * Math.sin(x * 0.05 + Math.sin(y * 0.03) * 2) +
      20 * Math.sin(y * 0.11 + x * 0.02) +
      grain() * 16;
    return [v, v * 0.9, v * 0.7];
  },
};

/** The picture's levels, them with the hole painted over, and the hole. */
function pictureOf(paint: Paint) {
  let state = 9;
  const grain = () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 8) / 2 ** 24 - 0.5;
  };
  const whole = new Float32Array(W * H * 4);
  const hole = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      whole.set([...paint(x, y, grain), 255], p * 4);
      hole[p] = placeOf(x, y).far < 1 ? 1 : 0;
    }
  }
  const cut = whole.slice();
  for (let p = 0; p < hole.length; p++) {
    if (hole[p]) cut.set([200, 60, 50, 255], p * 4);
  }
  return { whole, cut, hole };
}

/** How far green is off just inside the hole's edge: its mean over each of 24 arcs, the mean of their sizes. */
function edgeOff(filled: Float32Array, whole: Float32Array) {
  const sums = new Float64Array(24);
  const counts = new Float64Array(24);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const { far, way } = placeOf(x, y);
      if (far >= 1 || far <= 0.86) continue;
      const p = (y * W + x) * 4 + 1;
      sums[way] += filled[p] - whole[p];
      counts[way]++;
    }
  }
  return sums.reduce((all, sum, i) => all + Math.abs(sum / counts[i]), 0) / 24;
}

describe('where a person was moved from', () => {
  it.each(Object.entries(PICTURES))(
    'the edge shows no more than it did: %s',
    { timeout: 120_000 },
    (_, paint) => {
      const { whole, cut, hole } = pictureOf(paint);
      const meanOff = (fill: (seed: number) => Float32Array) =>
        SEEDS.reduce((sum, seed) => sum + edgeOff(fill(seed), whole), 0) /
        SEEDS.length;
      const levels = { width: W, height: H, data: cut };
      const sequential = meanOff(
        (seed) => inpaint(levels, hole, { seed }).data,
      );
      const units = cut.map((v) => v / 255);
      const parallel = meanOff((seed) =>
        inpaintParallel(units, W, H, hole, { seed }).map((v) => v * 255),
      );
      expect(parallel).toBeLessThanOrEqual(sequential + 0.5);
    },
  );
});
