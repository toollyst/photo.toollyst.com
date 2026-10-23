import { describe, expect, it } from 'vitest';
import { profileLook } from '../../src/adjust/profile';
import {
  adjustNumbers,
  slidColor,
  slidersMove,
} from '../../src/layers/adjust/sliders';
import { COLORS, darkened, finite, flipped, hueOf } from './past-white';

/* The numbers both engines' Adjust layer works with. */

const STILL = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  vibrance: 0,
  temperature: 0,
  tint: 0,
};

describe('the Adjust layer’s numbers', () => {
  it('change nothing with every slider at 0', () => {
    expect(slidersMove(STILL)).toBe(false);
    const numbers = adjustNumbers(STILL);
    expect(numbers.gain).toBe(1);
    expect(numbers.lift).toBe(0);
    expect(numbers.contrast).toBe(1);
    expect(numbers.saturation).toBe(1);
    expect([...numbers.shift]).toEqual([0, -0, -0]);
    expect(slidersMove({ ...STILL, tint: 1 })).toBe(true);
  });

  it('give a profile’s look scaled by its amount', () => {
    expect(profileLook('standard', 100)).toBeNull();
    expect(profileLook('vivid', 0)).toBeNull();
    const vivid = profileLook('vivid', 50);
    expect(vivid?.chroma).toBeCloseTo(1.1, 9);
    expect(vivid?.contrast).toBeCloseTo(0.09, 9);
    // Black and white: no color anywhere at full amount.
    expect(profileLook('monochrome', 100)?.chroma).toBe(0);
    expect(profileLook('landscape', 200)?.hues[0].turn).toBeCloseTo(-8, 9);
  });
});

describe('the Adjust layer’s sliders past white', () => {
  it('never turn a color into its complement with Vibrance (RT-137)', () => {
    const out = slidColor(
      [3, 0.5, 0.5],
      adjustNumbers({ ...STILL, vibrance: 100 }),
    );
    expect(out[0]).toBeGreaterThan(out[1]);
    for (const vibrance of [-100, -40, 40, 100]) {
      const numbers = adjustNumbers({ ...STILL, vibrance });
      for (const color of COLORS) {
        const result = slidColor(color, numbers);
        expect(finite(result)).toBe(true);
        expect(flipped(color, result)).toBe(false);
        // Raising Vibrance never lowers saturation.
        if (vibrance > 0) {
          expect(hueOf(result).d).toBeGreaterThanOrEqual(hueOf(color).d - 1e-9);
        }
      }
    }
  });

  it('never darken light past white with Exposure or Brightness up', () => {
    for (const sliders of [{ exposure: 40 }, { brightness: 30 }]) {
      const numbers = adjustNumbers({ ...STILL, ...sliders });
      for (const color of COLORS) {
        expect(darkened(color, slidColor(color, numbers))).toBe(0);
      }
    }
  });
});
