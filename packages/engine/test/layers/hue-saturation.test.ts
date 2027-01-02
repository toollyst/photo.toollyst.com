import { describe, expect, it } from 'vitest';

import {
  HUE_RANGES,
  hueSaturationColor,
  hueSaturationOf,
  isNeutralHueSaturation,
} from '../../src/layers/hue-saturation/color';
import { hueSaturation } from '../../src/layers/hue-saturation/spec';
import { COLORS, darkened, finite, flipped } from '../adjust/past-white';

const DEFAULTS = Object.fromEntries(
  Object.entries(hueSaturation.props).map(([key, spec]) => [key, spec.default]),
);
const through = (given: Record<string, number>) => {
  const settings = hueSaturationOf({ ...DEFAULTS, ...given });
  return (rgb: readonly number[]) => hueSaturationColor(rgb, settings);
};
const close = (a: readonly number[], b: readonly number[]) => {
  for (const [i, v] of a.entries()) expect(v).toBeCloseTo(b[i], 9);
};

describe('Hue/Saturation', () => {
  it('changes nothing at its defaults', () => {
    expect(isNeutralHueSaturation(hueSaturationOf(DEFAULTS))).toBe(true);
    close(through({})([0.8, 0.3, 0.2]), [0.8, 0.3, 0.2]);
  });

  it('has ranges that meet: every hue is in them once in all', () => {
    for (const { edges, id } of HUE_RANGES) {
      const next = HUE_RANGES.find((other) => other.edges[0] === edges[2]);
      expect(next, id).toBeDefined();
      expect(next?.edges[1]).toBe(edges[3]);
    }
  });

  it('turns, strengthens and lightens a range and leaves the others', () => {
    const red = [0.8, 0.3, 0.3];
    const green = [0.3, 0.8, 0.3];
    const turned = through({ redsHue: 120 });
    close(turned(red), green);
    close(turned(green), green);
    // All of it takes a color as strong as HSL goes at its lightness.
    close(through({ redsSaturation: 100 })(red), [1, 0.1, 0.1]);
    close(through({ redsSaturation: -100 })(red), [0.55, 0.55, 0.55]);
    // Toward its own brightest and darkest channel.
    close(through({ redsLightness: 50 })(red), [0.8, 0.55, 0.55]);
    close(through({ redsLightness: -50 })(red), [0.55, 0.3, 0.3]);
  });

  it('fades between a range’s edges, and keeps to ones moved', () => {
    // 30°: halfway from full (15) to none (45).
    const orange = [0.8, 0.55, 0.3];
    close(through({ redsLightness: 100 })(orange), [0.8, 0.675, 0.55]);
    close(
      through({ redsLightness: 100, redsFades: 35, redsTo: 40 })(orange),
      [0.8, 0.8, 0.8],
    );
    close(
      through({ redsLightness: 100, redsFades: 20, redsTo: 25 })(orange),
      orange,
    );
  });

  it('lightens all toward white, then the ranges on top', () => {
    close(through({ lightness: 50 })([0.8, 0.3, 0.3]), [0.9, 0.65, 0.65]);
    close(through({ lightness: -50 })([0.8, 0.3, 0.3]), [0.4, 0.15, 0.15]);
    close(
      through({ lightness: 50, redsSaturation: -100 })([0.8, 0.3, 0.3]),
      [0.775, 0.775, 0.775],
    );
  });

  it('keeps light past white and colors past sRGB (G2)', () => {
    const tried: Record<string, number>[] = [
      { lightness: 60 },
      { lightness: -50 },
      { saturation: 100 },
      { hue: 90, redsSaturation: 80, bluesLightness: -60 },
    ];
    for (const given of tried) {
      const change = through(given);
      for (const color of COLORS) expect(finite(change(color))).toBe(true);
    }
    for (const color of COLORS) {
      expect(darkened(color, through({ lightness: 60 })(color))).toBeLessThan(
        1e-9,
      );
      expect(flipped(color, through({ lightness: 60 })(color))).toBe(false);
      expect(flipped(color, through({ saturation: 100 })(color))).toBe(false);
    }
  });
});
