import { describe, expect, test } from 'vitest';

import {
  hasColor,
  pulledInGray,
  pulledInMixer,
  pulledTo,
} from '../src/features/color-pull-tool/lib/pull';

const NONE: Record<string, unknown> = new Proxy({}, { get: () => 0 });
/** A pure color of the wheel. */
const pure = (hue: number) => {
  const at = (shift: number) => {
    const k = (shift + hue / 60) % 6;
    return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [at(5), at(3), at(1)] as const;
};

describe('the mixer’s values of a color', () => {
  test('in the middle of a band are that band’s alone, moved step by step', () => {
    const blue = pulledInMixer(pure(240), 'Saturation', NONE);
    expect(blue.map(({ key }) => key)).toEqual(['blueSaturation']);
    expect(pulledTo(blue, -37)).toEqual({ blueSaturation: -37 });
    expect(pulledInMixer(pure(0), 'Hue', NONE)[0].key).toBe('redHue');
  });

  test('between two are both, so the color itself moves by what was dragged', () => {
    for (const hue of [15, 45, 90, 200, 255, 320, 345]) {
      const pulled = pulledInMixer(pure(hue), 'Luminance', NONE);
      expect(pulled).toHaveLength(2);
      const [most, least] = pulled;
      expect(most.share).toBeGreaterThanOrEqual(least.share);
      const to = pulledTo(pulled, 40);
      const moved = pulled.reduce(
        (sum, { key, share }) => sum + share * to[key],
        0,
      );
      expect(Math.abs(moved - 40)).toBeLessThanOrEqual(0.5);
    }
  });

  test('halfway from magenta to red moves both by the same', () => {
    const pulled = pulledInMixer(pure(330), 'Saturation', NONE);
    expect(pulled.map(({ key }) => key).sort()).toEqual([
      'magentaSaturation',
      'redSaturation',
    ]);
    expect(pulledTo(pulled, 30)).toEqual({
      magentaSaturation: 30,
      redSaturation: 30,
    });
  });

  test('one at its end stays there; the other goes on by its own part', () => {
    const values = { ...NONE, magentaSaturation: 95, redSaturation: 0 };
    const pulled = pulledInMixer(pure(330), 'Saturation', values);
    expect(pulledTo(pulled, 30)).toEqual({
      magentaSaturation: 100,
      redSaturation: 30,
    });
    expect(pulledTo(pulled, -300).magentaSaturation).toBe(-100);
  });
});

test('black & white’s are the two of six a color’s gray is made from', () => {
  const values = { cyans: 60, blues: 20 };
  const sky = pulledInGray([110, 160, 220], values);
  expect(sky.map(({ key }) => key)).toEqual(['blues', 'cyans']);
  const to = pulledTo(sky, -50);
  // Its gray moves as if each had moved by its share of 50.
  const moved = sky.reduce(
    (sum, { key, share, from }) => sum + share * (to[key] - from),
    0,
  );
  expect(Math.abs(moved + 50)).toBeLessThanOrEqual(0.5);
  expect(pulledTo(sky, -900)).toEqual({ blues: -200, cyans: -200 });
  expect(pulledTo(sky, 900)).toEqual({ blues: 300, cyans: 300 });
});

test('a gray has no color to drag', () => {
  expect(hasColor([128, 128, 128])).toBe(false);
  expect(hasColor([130, 128, 126])).toBe(false);
  expect(hasColor([140, 128, 126])).toBe(true);
});
