import { describe, expect, it } from 'vitest';
import { profileLook } from '../../src/adjust/profile';
import { adjustNumbers, slidersMove } from '../../src/layers/adjust/sliders';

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
