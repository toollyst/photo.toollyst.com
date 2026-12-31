import { describe, expect, it } from 'vitest';

import {
  blendIfMask,
  blendIfWeight,
  FULL_RANGE,
  rangeWeight,
} from '../../../src/core/color/blend-if';

describe('blend if', () => {
  it('a range lets through between its ends, fading over split halves', () => {
    const range = { black: 50, blackSplit: 100, whiteSplit: 200, white: 220 };
    expect(rangeWeight(40, range)).toBe(0);
    expect(rangeWeight(75, range)).toBeCloseTo(0.5);
    expect(rangeWeight(150, range)).toBe(1);
    expect(rangeWeight(210, range)).toBeCloseTo(0.5);
    expect(rangeWeight(230, range)).toBe(0);
    expect(rangeWeight(0, FULL_RANGE)).toBe(1);
  });

  it('hides the layer where what is under it is too bright, and where it is itself dark', () => {
    const layer = new Uint8ClampedArray([10, 10, 10, 255, 200, 200, 200, 255]);
    const under = new Uint8ClampedArray([255, 255, 255, 255, 30, 30, 30, 255]);
    const underDark = blendIfMask(layer, under, {
      channel: 'gray',
      self: FULL_RANGE,
      under: { black: 0, blackSplit: 0, whiteSplit: 128, white: 128 },
    });
    expect([...underDark]).toEqual([0, 255]);
    const selfLight = blendIfMask(layer, under, {
      channel: 'red',
      self: { black: 64, blackSplit: 64, whiteSplit: 255, white: 255 },
      under: FULL_RANGE,
    });
    expect([...selfLight]).toEqual([0, 255]);
  });

  it('weighs levels in between without rounding, as the GPU does', () => {
    const settings = {
      channel: 'blue' as const,
      self: { black: 0, blackSplit: 100, whiteSplit: 255, white: 255 },
      under: FULL_RANGE,
    };
    // 33.3 levels of blue: a third of the way in.
    const layer = [0, 0, 33.3, 255];
    expect(blendIfWeight(layer, layer, 0, settings)).toBeCloseTo(0.333, 6);
    // Bytes: the mask rounds that weight to a level.
    const bytes = new Uint8ClampedArray([0, 0, 33, 255]);
    expect(blendIfMask(bytes, bytes, settings)[0]).toBe(
      Math.round(blendIfWeight(bytes, bytes, 0, settings) * 255),
    );
  });

  /**
   * The rule past 0–255 (RT-122): an end with both its points at the far
   * end is open (a white pair both at 255 lets everything above through, a
   * black pair both at 0 everything below); an end with a point moved in
   * keeps its limit, and a fade to the far end goes on past it (nothing
   * past it shows: the weight runs on from the end, never jumps).
   */
  function meant(
    v: number,
    r: { black: number; blackSplit: number; whiteSplit: number; white: number },
  ) {
    const black = Math.min(r.black, r.blackSplit);
    const blackFull = Math.max(r.black, r.blackSplit);
    const white = Math.max(r.white, r.whiteSplit);
    const whiteFull = Math.min(r.white, r.whiteSplit);
    if (v > 255 && whiteFull >= 255) return 1;
    if (v < 0 && blackFull <= 0) return 1;
    if (v < black || v > white) return 0;
    let w = 1;
    if (v < blackFull) w = (v - black) / (blackFull - black);
    if (v > whiteFull) w = Math.min(w, (white - v) / (white - whiteFull));
    return w;
  }

  it('lets values past white and below black through an end left at its far point', () => {
    const ranges = [
      // Only the black end moved: a highlight past white still shows.
      { black: 40, blackSplit: 80, whiteSplit: 255, white: 255 },
      // A split white pair whose upper point is 255: a fade, not open.
      { black: 0, blackSplit: 0, whiteSplit: 200, white: 255 },
      // A split black pair whose lower point is 0: a fade, not open.
      { black: 0, blackSplit: 50, whiteSplit: 255, white: 255 },
      // Both ends moved in: their limits hold past 0–255 too.
      { black: 30, blackSplit: 90, whiteSplit: 200, white: 250 },
      { black: 10, blackSplit: 0, whiteSplit: 255, white: 230 },
      FULL_RANGE,
    ];
    for (const range of ranges) {
      for (const v of [
        -80, -0.5, 0, 20, 60, 128, 215, 254.5, 255, 255.5, 765,
      ]) {
        expect(rangeWeight(v, range), `${v} ${JSON.stringify(range)}`).toBe(
          meant(v, range),
        );
      }
    }
    // An HDR highlight under the layer, only Underlying's black end moved.
    const settings = {
      channel: 'gray' as const,
      self: FULL_RANGE,
      under: { black: 40, blackSplit: 80, whiteSplit: 255, white: 255 },
    };
    const layer = [100, 100, 100, 255];
    expect(blendIfWeight(layer, [600, 650, 700, 255], 0, settings)).toBe(1);
    // Under black, an end moved in still hides it.
    expect(blendIfWeight(layer, [-20, -10, -5, 255], 0, settings)).toBe(0);
  });

  it('runs on across a split end at the far point, never jumping', () => {
    // Fading out over 200–255: just under and just over 255 alike.
    const out = { black: 0, blackSplit: 0, whiteSplit: 200, white: 255 };
    expect(rangeWeight(254.9, out)).toBeCloseTo(0.1 / 55, 9);
    expect(rangeWeight(255.1, out)).toBe(0);
    expect(rangeWeight(600, out)).toBe(0);
    // Fading in over 0–50: just over and just under 0 alike.
    const fadeIn = { black: 0, blackSplit: 50, whiteSplit: 255, white: 255 };
    expect(rangeWeight(0.01, fadeIn)).toBeCloseTo(0.01 / 50, 9);
    expect(rangeWeight(-0.01, fadeIn)).toBe(0);
    // The same pairs written the other way round.
    expect(rangeWeight(255.1, { ...out, whiteSplit: 255, white: 200 })).toBe(0);
    expect(rangeWeight(-0.01, { ...fadeIn, black: 50, blackSplit: 0 })).toBe(0);
    // Both points at the far end: open, and continuous there too.
    expect(rangeWeight(254.9, FULL_RANGE)).toBe(1);
    expect(rangeWeight(255.1, FULL_RANGE)).toBe(1);
    expect(rangeWeight(-0.01, FULL_RANGE)).toBe(1);
  });
});
