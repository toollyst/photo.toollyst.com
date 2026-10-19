import { describe, expect, it } from 'vitest';

import {
  irisMask,
  mixByMask,
  tiltShiftMask,
} from '../../src/filters/blur-gallery';

describe('Blur Gallery', () => {
  const zone = { cx: 50, cy: 50, sharp: 10, fade: 20, angle: 0 };

  it('keeps a band sharp and blurs more away from it', () => {
    const mask = tiltShiftMask(100, 100, zone);
    const at = (x: number, y: number) => mask[y * 100 + x];
    expect(at(10, 50)).toBe(0);
    expect(at(90, 55)).toBe(0);
    expect(at(50, 70)).toBeCloseTo(0.5, 1);
    expect(at(50, 95)).toBe(1);
    expect(at(50, 5)).toBe(1);
    // Turned a quarter: the band runs down.
    const turned = tiltShiftMask(100, 100, { ...zone, angle: 90 });
    expect(turned[95 * 100 + 50]).toBe(0);
    expect(turned[50 * 100 + 95]).toBe(1);
  });

  it('keeps an ellipse sharp, wider when stretched', () => {
    const round = irisMask(100, 100, zone, 1);
    expect(round[50 * 100 + 50]).toBe(0);
    expect(round[50 * 100 + 95]).toBe(1);
    const wide = irisMask(100, 100, zone, 4);
    // Twice as wide, half as tall.
    expect(wide[50 * 100 + 68]).toBe(0);
    expect(wide[60 * 100 + 50]).toBeGreaterThan(0);
  });

  it('mixes the copies by the mask, smoothly', () => {
    const sharp = Uint8ClampedArray.from([0, 0, 0, 255, 0, 0, 0, 255]);
    const middle = Uint8ClampedArray.from([
      100, 100, 100, 255, 100, 100, 100, 255,
    ]);
    const full = Uint8ClampedArray.from([
      200, 200, 200, 255, 200, 200, 200, 255,
    ]);
    const out = mixByMask([sharp, middle, full], Float32Array.from([0.25, 1]));
    expect([...out.slice(0, 4)]).toEqual([50, 50, 50, 255]);
    expect([...out.slice(4, 8)]).toEqual([200, 200, 200, 255]);
  });
});
