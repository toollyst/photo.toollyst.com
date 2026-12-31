import { describe, expect, it } from 'vitest';
import { equalize, equalizeLevels } from '../../src/adjust/tones';
import {
  channelsAt,
  colorAt,
  gradientStops,
} from '../../src/core/paint/paint-geometry';

/*
 * The GPU engine reads these tables as floats; the 8-bit engine rounds
 * the same numbers.
 */

describe('the tables the tone adjustments share', () => {
  it('equalize: the 8-bit table is the float one, rounded', () => {
    const data = Uint8ClampedArray.from(
      Array.from({ length: 300 }, (_, p) => [
        40 + (p % 90),
        60 + ((p * 7) % 50),
        30 + ((p * 3) % 120),
        255,
      ]).flat(),
    );
    const counts = new Float64Array(256);
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) counts[data[i + c]]++;
    }
    const levels = equalizeLevels(counts, 0.7);
    expect(levels).not.toBeNull();
    const before = data.slice();
    equalize(data, 0.7);
    for (let i = 0; i < data.length; i++) {
      if (i % 4 === 3) continue;
      expect(
        Math.abs(data[i] - (levels?.[before[i]] ?? 0)),
      ).toBeLessThanOrEqual(0.5);
    }
  });

  it('equalize: nothing to spread changes nothing', () => {
    const counts = new Float64Array(256);
    counts[80] = 30;
    expect(equalizeLevels(counts, 1)).toBeNull();
    expect(equalizeLevels(counts.fill(1), 0)).toBeNull();
  });

  it('gradient colors: channelsAt is colorAt before rounding', () => {
    const stops = gradientStops(
      '#102030',
      [
        { at: 30, color: '#ff8000' },
        { at: 70, color: 'transparent' },
      ],
      '#20e0a0',
    );
    for (let i = 0; i <= 100; i++) {
      const at = i / 100;
      const hex = colorAt(stops, at);
      const channels = channelsAt(stops, at);
      if (!channels) {
        expect(hex).toBe('transparent');
        continue;
      }
      const value = Number.parseInt(hex.slice(1, 7), 16);
      expect(channels.map(Math.round)).toEqual([
        value >> 16,
        (value >> 8) & 255,
        value & 255,
      ]);
    }
  });
});
