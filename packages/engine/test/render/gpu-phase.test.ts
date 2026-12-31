import { describe, expect, it } from 'vitest';

import { fixedLimbs, fixedPhase } from '../../src/render/gpu/math/phase';

/*
 * A shader works out n × k + c (a pixel's place along a wave, a noise's
 * lattice) in whole numbers, so a float's 24 bits don't lose the
 * fraction far from 0 (`render/gpu/math/phase.ts`): the CPU mirror of it
 * against the same in doubles.
 */

describe('fixed phases', () => {
  it('keeps a value to its whole part and 48 bits of fraction', () => {
    for (const v of [0, 1, 0.5, 1250.123456789, 4096.75, -3.25, -5000.001]) {
      const [high, low, f2, f1, f0] = fixedLimbs(v);
      const whole = (high << 16) | low | 0;
      const fraction = (f2 * 2 ** 32 + f1 * 2 ** 16 + f0) / 2 ** 48;
      expect(whole + fraction).toBeCloseTo(v, 12);
      expect(fraction).toBeGreaterThanOrEqual(0);
      expect(fraction).toBeLessThan(1);
    }
  });

  it('works out n × k + c as doubles do, far from 0 too', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 2000; i++) {
      // A noise's octave: up to 2⁹ times a base frequency, an origin far out.
      const k = random() * 2 ** (i % 10) * (i % 3 ? 0.05 : 3);
      const c = (random() - 0.3) * 2 ** 20 + 4096;
      const n = Math.floor(random() * 65537);
      const { whole, fraction } = fixedPhase(n, fixedLimbs(k), fixedLimbs(c));
      const exact = n * k + c;
      const floor = Math.floor(exact);
      // Off by a hair at a whole number at most, never more.
      expect(Math.abs(whole + fraction - exact)).toBeLessThan(1e-7);
      if (exact - floor > 1e-6 && floor + 1 - exact > 1e-6) {
        expect(whole).toBe(floor);
      }
    }
  });

  it('wraps the whole part as 32 bits do, as JavaScript’s & does', () => {
    const { whole } = fixedPhase(3, fixedLimbs(2 ** 31), fixedLimbs(5.5));
    expect(whole).toBe(((3 * 2 ** 31 + 5) | 0) >> 0);
  });
});
