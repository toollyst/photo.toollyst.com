import { describe, expect, it } from 'vitest';

import { blueNoise, NOISE_SIDE } from '../../../src/core/pixels/blue-noise';

describe('a square of turns with no pattern', () => {
  const turns = blueNoise();

  it('has every turn once', () => {
    expect([...turns].sort((a, b) => a - b)).toEqual(
      Array.from({ length: NOISE_SIDE ** 2 }, (_, i) => i),
    );
  });

  it('keeps those under any cut apart, across its edges too', () => {
    for (const share of [1 / 64, 1 / 16, 1 / 4]) {
      const cut = NOISE_SIDE ** 2 * share;
      const points = [...turns.keys()].filter((at) => turns[at] < cut);
      const around = (a: number, b: number) => {
        const d = Math.abs(a - b);
        return Math.min(d, NOISE_SIDE - d);
      };
      const nearest = points.map((at) =>
        Math.min(
          ...points
            .filter((other) => other !== at)
            .map((other) =>
              Math.hypot(
                around(at % NOISE_SIDE, other % NOISE_SIDE),
                around(
                  Math.floor(at / NOISE_SIDE),
                  Math.floor(other / NOISE_SIDE),
                ),
              ),
            ),
        ),
      );
      // Put anywhere, some of so many would touch.
      const apart = Math.sqrt(1 / share);
      expect(Math.min(...nearest)).toBeGreaterThanOrEqual(apart * 0.5);
    }
  });
});
