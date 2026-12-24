import { describe, expect, it } from 'vitest';

import {
  blackWhite,
  DEFAULT_GRAY_WEIGHTS,
  type GrayWeights,
  grayShares,
} from '../../src/adjust/channels';
import { bandShares, bandsAt, colorIn } from '../../src/layers/mixer/bands';
import { MIXER_BANDS } from '../../src/layers/mixer/spec';

type Values = Parameters<typeof bandsAt>[0];
const NONE = Object.fromEntries(
  MIXER_BANDS.flatMap(({ id }) =>
    ['Hue', 'Saturation', 'Luminance'].map((of) => [`${id}${of}`, 0]),
  ),
) as Values;

describe('bandShares', () => {
  it('gives a color in the middle of a band to that band alone', () => {
    for (const { id, hue } of MIXER_BANDS) {
      expect(bandShares(hue)[0]).toEqual({ id, share: 1 });
      expect(bandShares(hue)[1].share).toBe(0);
    }
  });

  it('shares a color between two with the mixer’s own weights, past magenta to red too', () => {
    for (let hue = 0; hue < 360; hue += 7) {
      const [one, other] = bandShares(hue);
      expect(one.share + other.share).toBeCloseTo(1, 12);
      for (const { id, share } of [one, other]) {
        const alone = { ...NONE, [`${id}Saturation`]: 100 };
        expect(bandsAt(alone, hue).saturate).toBeCloseTo(share, 12);
      }
    }
    expect(bandShares(330).map(({ id }) => id)).toEqual(['magenta', 'red']);
    expect(bandShares(330)[0].share).toBeCloseTo(0.5, 12);
  });
});

describe('grayShares', () => {
  it('splits a color between the two of six its gray is made from', () => {
    // Sky: blue the most, then cyan.
    expect(grayShares(110, 160, 220)).toEqual([
      { id: 'cyans', share: 50 / 110 },
      { id: 'blues', share: 60 / 110 },
    ]);
    // Skin: red, then yellow.
    const [second, first] = grayShares(214, 160, 130);
    expect([second.id, first.id]).toEqual(['yellows', 'reds']);
    expect(first.share + second.share).toBeCloseTo(1, 12);
  });

  it('is how much of a change of one of them the gray takes', () => {
    const colors = [
      [110, 160, 220],
      [214, 160, 130],
      [40, 200, 90],
      [200, 30, 180],
      [90, 90, 200],
    ];
    const gray = (color: number[], weights: GrayWeights) => {
      const data = Uint8ClampedArray.from([...color, 255]);
      blackWhite(data, weights);
      return data[0];
    };
    for (const color of colors) {
      const spread = Math.max(...color) - Math.min(...color);
      const [r, g, b] = color;
      for (const { id, share } of grayShares(r, g, b)) {
        const more = {
          ...DEFAULT_GRAY_WEIGHTS,
          [id]: DEFAULT_GRAY_WEIGHTS[id] + 50,
        };
        const moved = gray(color, more) - gray(color, DEFAULT_GRAY_WEIGHTS);
        expect(Math.abs(moved - 0.5 * share * spread)).toBeLessThanOrEqual(1);
      }
    }
  });
});

it('takes a color this near gray as none, where the mixer moves nothing', () => {
  expect(colorIn(128, 128, 128)).toBe(0);
  expect(colorIn(130, 128, 126)).toBe(0);
  expect(colorIn(133, 128, 128)).toBe(0);
  expect(colorIn(135, 128, 128)).toBeGreaterThan(0);
  expect(colorIn(200, 128, 100)).toBe(1);
});
