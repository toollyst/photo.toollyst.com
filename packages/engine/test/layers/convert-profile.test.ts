import { describe, expect, it } from 'vitest';
import type { Intent } from '../../src/color/icc';
import {
  RGB_SPACE_IDS,
  rgbProfile,
  srgbProfile,
} from '../../src/color/profiles';
import { colorTransform } from '../../src/color/transform';
import {
  convertRgb,
  rgbConversion,
} from '../../src/layers/convert-profile/linear';

const INTENTS: Intent[] = ['perceptual', 'relative', 'saturation', 'absolute'];

describe('convert to profile without tables', () => {
  it('gives what the profiles convert to, inside the space', () => {
    let seed = 5;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const colors = Array.from({ length: 300 }, () => [
      random(),
      random(),
      random(),
    ]);
    for (const space of RGB_SPACE_IDS) {
      for (const intent of INTENTS) {
        for (const blackPoint of [false, true]) {
          const profiles = colorTransform(srgbProfile(), rgbProfile(space), {
            intent,
            blackPoint,
          });
          const conversion = rgbConversion(space, intent);
          for (const color of colors) {
            const want = profiles(color);
            const got = convertRgb(conversion, color);
            // Inside the space (every sRGB color is, in these spaces); the
            // profiles' inverse curve is a table of 4096 steps.
            for (let c = 0; c < 3; c++) {
              expect(Math.abs(got[c] - want[c])).toBeLessThan(2e-4);
            }
          }
        }
      }
    }
  });

  it('keeps sRGB as it is and carries colors past 0–1', () => {
    const same = rgbConversion('srgb', 'relative');
    const [r, g, b] = convertRgb(same, [0.2, 0.5, 0.9]);
    expect(r).toBeCloseTo(0.2, 5);
    expect(g).toBeCloseTo(0.5, 5);
    expect(b).toBeCloseTo(0.9, 5);
    const [over] = convertRgb(
      rgbConversion('adobe-rgb', 'relative'),
      [1.5, 1.5, 1.5],
    );
    expect(over).toBeGreaterThan(1);
  });
});
