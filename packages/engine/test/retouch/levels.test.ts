import { describe, expect, it } from 'vitest';

import { healPatch } from '../../src/retouch/membrane';
import {
  alphaIn,
  areaIn,
  holeOf,
  patchPlan,
  throughAlpha,
} from '../../src/retouch/patch-area';
import { inpaint } from '../../src/retouch/patch-match';
import type { LevelPixels } from '../../src/retouch/pixels';
import {
  FLAT_PLANE,
  movedAlpha,
  planeMover,
  readAt,
} from '../../src/retouch/plane';
import { spotOffset } from '../../src/retouch/spot';
import { boxHole, discHole, picture } from './helpers';

/*
 * The retouching math on the GPU engine's unrounded levels (0–255 as
 * floats): the same as on bytes, nothing rounded or clipped, so light past
 * white and colors past sRGB heal and fill as they are.
 */

/** `pixels` as levels, each value moved by `by` (a part of a level, or past 255). */
const levels = (
  pixels: { width: number; height: number; data: ArrayLike<number> },
  by: (value: number, i: number) => number = (v) => v,
): LevelPixels => ({
  width: pixels.width,
  height: pixels.height,
  data: Float32Array.from(pixels.data, (v, i) => (i % 4 === 3 ? v : by(v, i))),
});

describe('healing on levels', () => {
  it('heals as on bytes, unrounded', () => {
    const [w, h] = [40, 40];
    const dest = picture(w, h, (x) => [150 + x, 160, 170]);
    const source = picture(w, h, (x, y) =>
      (x + y) % 2 ? [60, 70, 80] : [40, 50, 60],
    );
    const hole = discHole(w, h, 20, 20, 12);
    const bytes = healPatch(dest, source, hole);
    const floats = healPatch(levels(dest), levels(source), hole);
    expect(floats.data).toBeInstanceOf(Float32Array);
    let apart = 0;
    let whole = true;
    for (let i = 0; i < bytes.data.length; i++) {
      apart = Math.max(apart, Math.abs(bytes.data[i] - floats.data[i]));
      if (hole[i >> 2] && floats.data[i] % 1 !== 0) whole = false;
    }
    expect(apart).toBeLessThanOrEqual(0.5);
    expect(whole).toBe(false);
  });

  it('keeps light past white where it heals', () => {
    const [w, h] = [30, 30];
    const dest = levels(
      picture(w, h, () => [200, 200, 200]),
      () => 400,
    );
    const source = levels(picture(w, h, () => [100, 100, 100]));
    const healed = healPatch(dest, source, discHole(w, h, 15, 15, 8));
    expect(healed.data[(15 * w + 15) * 4]).toBeGreaterThan(380);
  });
});

describe('spot healing on levels', () => {
  it('finds the same source as on bytes', () => {
    const [w, h] = [160, 80];
    const image = picture(w, h, (x, y) => {
      if ((x - 110) ** 2 + (y - 40) ** 2 <= 25) return [255, 0, 0];
      const on = x < 80 ? x % 6 < 3 : y % 6 < 3;
      return on ? [220, 220, 220] : [40, 40, 40];
    });
    const hole = discHole(w, h, 110, 40, 6);
    expect(spotOffset(levels(image), hole, 12)).toEqual(
      spotOffset(image, hole, 12),
    );
  });
});

describe('filling on levels', () => {
  it('fills from the levels around, past white too', () => {
    const [w, h] = [64, 64];
    const image = levels(
      picture(w, h, (x, y) =>
        x > 20 && x < 30 && y > 20 && y < 30 ? [0, 0, 0] : [10, 120, 200],
      ),
      (v) => (v === 200 ? 300.25 : v),
    );
    const hole = boxHole(w, h, { x: 21, y: 21, width: 9, height: 9 });
    const filled = inpaint(image, hole);
    expect(filled.data).toBeInstanceOf(Float32Array);
    const at = (25 * w + 25) * 4;
    expect(filled.data[at]).toBeCloseTo(10, 3);
    expect(filled.data[at + 2]).toBeCloseTo(300.25, 3);
  });
});

describe('a patch area on levels', () => {
  const [W, H] = [20, 10];
  const area = new Float32Array(W * H);
  area[3 * W + 4] = 127.25;
  area[3 * W + 5] = 3.5;

  it('moves, crops and shows through as on bytes, unrounded', () => {
    const on = areaIn(area, W, H);
    if (!on) throw new Error('nothing there');
    // 2 and 1 pixels, of a shorter side of 10.
    const { landing } = patchPlan(on, W, H, {
      mode: 'move',
      byX: 20,
      byY: 10,
      planeTop: FLAT_PLANE.top,
      planeBottom: FLAT_PLANE.bottom,
    });
    if (!landing) throw new Error('nowhere');
    expect(landing.alpha).toBeInstanceOf(Float32Array);
    expect([...holeOf(landing.alpha)].filter(Boolean)).toHaveLength(1);
    const crop = alphaIn(landing, { x: 6, y: 4, width: 2, height: 1 });
    expect([...crop]).toEqual([127.25, 3.5]);
    const shown = throughAlpha(
      {
        width: 2,
        height: 1,
        data: Float32Array.from([10, 20, 30, 255, 1, 2, 3, 128]),
      },
      crop,
    );
    expect(shown.data[3]).toBeCloseTo(127.25, 4);
    expect(shown.data[7]).toBeCloseTo((128 * 3.5) / 255, 4);
  });

  it('moves along the picture itself without rounding', () => {
    const mover = planeMover(FLAT_PLANE, [4.5, 3.5], [7.5, 5.5], W, H);
    if (!mover) throw new Error('no mover');
    const moved = movedAlpha(area, W, H, mover);
    expect(moved).toBeInstanceOf(Float32Array);
    expect(moved[5 * W + 7]).toBeCloseTo(127.25, 3);
    // Bytes still round.
    const bytes = movedAlpha(Uint8Array.from(area, Math.round), W, H, mover);
    expect(bytes[5 * W + 8]).toBe(4);
  });
});

describe('reading along a plane on levels', () => {
  it('reads between pixels unrounded, past white too', () => {
    const picture: LevelPixels = {
      width: 2,
      height: 1,
      data: Float32Array.from([300, 0, 0, 255, 0, 0, 255, 255]),
    };
    const from = { x: 10, y: 10, width: 2, height: 1 };
    const sources = new Float64Array([10.5, 10.5, 11.25, 10.5, 30, 30]);
    const out = readAt(picture, from, sources, { width: 3, height: 1 });
    expect(out.data).toBeInstanceOf(Float32Array);
    expect([...out.data.slice(0, 4)]).toEqual([300, 0, 0, 255]);
    expect(out.data[4]).toBeCloseTo(75, 4);
    expect(out.data[6]).toBeCloseTo(191.25, 4);
    expect(out.data[11]).toBe(0);
  });
});
