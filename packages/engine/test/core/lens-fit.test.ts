import { describe, expect, it } from 'vitest';

import { everyRadius, fitLens, measuredOn } from '../../src/core/lens-fit';
import {
  normalizeLensProfile,
  profileFringes,
  profileLift,
  profilePlace,
  profileStretch,
} from '../../src/core/lens-profile';

/* Profiles drawn through what was measured of a lens at a number of radii. */

/** The pixels from the middle of a 24-megapixel photo to its corner. */
const HALF = 3605;
const RADII = [0.05, 0.2, 0.4, 0.6, 0.8, 0.95, 1];

const fitted = (lens: Parameters<typeof fitLens>[0]) => {
  const fit = fitLens(lens);
  if (!fit) throw new Error('no profile');
  return fit;
};
const evenly = (value: (r: number) => number) =>
  Array.from({ length: 60 }, (_, i) => {
    const r = ((i + 1) * 1.06) / 60;
    return [r, value(r)] as const;
  });

describe('a lens profile through a table', () => {
  // A kit zoom at its widest, as Fujifilm's cameras write it (hundredths).
  const bend = [
    0, -0.172, -0.483, -1.068, -2.061, -3.427, -4.994, -6.72, -8.512, -10.231,
    -11.679,
  ].map((n, i) => [i / 10, 1 + n / 100] as const);
  const light = [
    100, 97.47, 94.65, 91.21, 86.88, 81.96, 77.1, 72.09, 67.35, 59.31, 47.84,
  ].map((n, i) => [i / 10, n / 100] as const);

  it('puts every place within a pixel, and the light within a fiftieth', () => {
    const { profile, missed } = fitted({
      name: 'Zoom',
      bend: everyRadius(bend).map(([r, by]) => [r / by, r] as const),
      light: everyRadius(light),
    });
    expect(missed.bend * HALF).toBeLessThan(1);
    expect(missed.light).toBeLessThan(0.02);
    expect(1 / profileLift(profile, 0.6)).toBeCloseTo(0.771, 1);
    // Kept as it is, all its terms.
    expect(normalizeLensProfile(profile)?.vignetting).toHaveLength(5);
  });

  it('goes straight on past the last place', () => {
    const line = everyRadius([
      [0, 1],
      [0.5, 1.1],
      [1, 1.2],
    ]);
    for (const [r, value] of line) expect(value).toBeCloseTo(1 + r * 0.2, 6);
  });
});

describe('a lens profile through a warp', () => {
  const warp = (r: number) => r * (1 - 0.06 * r ** 2 + 0.02 * r ** 4);

  it('is that warp, its colors and its lean too', () => {
    const { profile, missed } = fitted({
      name: 'Pocket',
      bend: evenly(warp),
      red: evenly((r) => 1.0004 - 0.0002 * r * r),
      middle: [0.01, -0.02],
      lean: [0.001, 0.002],
    });
    expect(missed.bend * HALF).toBeLessThan(0.01);
    for (const r of RADII) {
      expect(r * profileStretch(profile, r)).toBeCloseTo(warp(r), 5);
      expect(profileFringes(profile, r).red).toBeCloseTo(
        1.0004 - 0.0002 * r * r,
        6,
      );
      expect(profileFringes(profile, r).blue).toBe(1);
    }
    expect(profile).toMatchObject({
      middle: [0.01, -0.02],
      vignetting: [0, 0, 0],
    });
    expect(profile.lean?.[0]).toBeCloseTo(0.001, 6);
  });

  it('leaves the middle as large as it was where the warp enlarges it all', () => {
    const size = 0.94;
    const { profile } = fitted({
      name: 'Pocket',
      bend: evenly((r) => warp(r * size)),
      lean: [0.001 * size ** 2, 0],
    });
    for (const r of RADII) {
      expect(r * profileStretch(profile, r)).toBeCloseTo(warp(r), 5);
    }
    expect(profile.lean?.[0]).toBeCloseTo(0.001, 6);
  });

  it('is the same lens on a photo of another size, turned', () => {
    const lens = {
      name: 'Pocket',
      bend: evenly(warp),
      light: evenly((r) => 1 - 0.3 * r * r),
      middle: [0.05, 0] as [number, number],
      lean: [0.004, 0] as [number, number],
    };
    const own = fitted(lens).profile;
    // The photo has a border round it the lens's numbers don't count.
    const times = 0.98;
    const turned = fitted(measuredOn(lens, times, 90)).profile;
    for (const [x, y] of [
      [0.3, 0.2],
      [-0.5, 0.4],
      [0.1, -0.7],
    ]) {
      const [u, v] = profilePlace(own, x, y);
      const [a, b] = profilePlace(turned, -y * times, x * times);
      expect(a).toBeCloseTo(-v * times, 4);
      expect(b).toBeCloseTo(u * times, 4);
    }
    expect(1 / profileLift(turned, 0.5 * times)).toBeCloseTo(0.925, 4);
  });

  it('is none where a table has no more than a place or two', () => {
    expect(fitLens({ name: '', bend: [[1, 1]] })).toBeNull();
  });
});
