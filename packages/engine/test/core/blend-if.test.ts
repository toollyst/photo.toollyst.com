import { describe, expect, it } from 'vitest';

import {
  blendIfMask,
  blendIfWeight,
  FULL_RANGE,
  rangeWeight,
} from '../../src/core/blend-if';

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
});
