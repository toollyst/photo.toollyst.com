import { describe, expect, it } from 'vitest';

import {
  type ExposureTry,
  lightKey,
  nextExposure,
  STOPS_PER_EXPOSURE,
} from '../../../src/core/color/exposure';

const gray = (value: number, alpha = 255, count = 4) =>
  Uint8ClampedArray.from(
    Array.from({ length: count }, () => [value, value, value, alpha]).flat(),
  );

describe('lightKey', () => {
  it('reads light as it is: twice the light is one stop more', () => {
    // sRGB 188 is about twice the light of sRGB 137.
    const one = lightKey(gray(137)) ?? 0;
    const two = lightKey(gray(188)) ?? 0;
    expect(two - one).toBeGreaterThan(0.95);
    expect(two - one).toBeLessThan(1.05);
  });

  it('leaves clear pixels out, and is null when nothing shows', () => {
    const half = Uint8ClampedArray.from([...gray(120), ...gray(255, 0)]);
    expect(lightKey(half)).toBeCloseTo(lightKey(gray(120)) ?? 0, 6);
    expect(lightKey(gray(200, 0))).toBeNull();
  });

  it('does not let pure black outweigh the rest', () => {
    const mixed = Uint8ClampedArray.from([
      ...gray(0, 255, 1),
      ...gray(128, 255, 3),
    ]);
    expect(lightKey(mixed)).toBeGreaterThan(-6);
  });
});

describe('nextExposure', () => {
  it('starts from the usual slope, then follows the measured one', () => {
    const first: ExposureTry[] = [{ exposure: 0, light: -4 }];
    expect(nextExposure(first, -3)).toBe(Math.round(1 / STOPS_PER_EXPOSURE));
    // A picture that answers half as much as usual (clipping, curves after).
    const tries: ExposureTry[] = [
      { exposure: 0, light: -4 },
      { exposure: 23, light: -3.5 },
    ];
    expect(nextExposure(tries, -3)).toBe(46);
  });

  it('stays in the range, and keeps the usual slope when the light did not move', () => {
    expect(nextExposure([{ exposure: 0, light: -12 }], 0)).toBe(100);
    expect(nextExposure([{ exposure: 0, light: 2 }], -12)).toBe(-100);
    const flat: ExposureTry[] = [
      { exposure: 80, light: -1 },
      { exposure: 100, light: -1 },
    ];
    expect(nextExposure(flat, -2)).toBe(
      Math.round(100 - 1 / STOPS_PER_EXPOSURE),
    );
  });
});
