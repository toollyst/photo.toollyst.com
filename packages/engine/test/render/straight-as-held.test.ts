import { describe, expect, it } from 'vitest';
import { straightAsHeld } from '../../src/render/drawing-exact';

/*
 * The exact drawing reads a canvas's colors as the GPU takes them up: the
 * premultiplied byte divided by the alpha byte, unrounded, found again
 * from the straight byte `getImageData` rounds it to.
 */
describe('straightAsHeld', () => {
  it('finds every premultiplied byte again from its rounded straight byte', () => {
    for (let alpha = 1; alpha <= 255; alpha++) {
      for (let held = 0; held <= alpha; held++) {
        // As the canvas un-premultiplies: rounded to the nearest byte.
        const straight = Math.min(255, Math.round((held * 255) / alpha));
        expect(straightAsHeld(straight, alpha)).toBeCloseTo(held / alpha, 12);
      }
    }
  });

  it('is the straight byte where the pixel is opaque, nothing where it is clear', () => {
    expect(straightAsHeld(200, 255)).toBeCloseTo(200 / 255, 12);
    expect(straightAsHeld(200, 0)).toBe(0);
  });

  it('differs from the straight byte where a see-through pixel rounded', () => {
    // Held 100 at alpha 217: straight 117.51…, given as 118.
    const straight = Math.round((100 * 255) / 217);
    expect(straight).toBe(118);
    expect(straightAsHeld(straight, 217) * 255 - straight).toBeCloseTo(
      (100 * 255) / 217 - 118,
      9,
    );
  });
});
