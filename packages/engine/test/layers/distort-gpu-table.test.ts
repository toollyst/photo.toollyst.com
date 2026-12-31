import { describe, expect, it } from 'vitest';

import { distortPassInputs } from '../../src/layers/distort/gpu';
import { FIXED_LIMBS, fixedPhase } from '../../src/render/gpu/math/phase';

/*
 * The GPU Distort's waves, phased in whole numbers: for every row and
 * column, the table's phases are the CPU's wave arguments
 * (`filters/distort.ts`: 2π y / length, 2.7 u + 1.3, and across) in turns,
 * to far below a pixel's share, however far down a big picture.
 */

const turns = (radians: number) => {
  const t = radians / (2 * Math.PI);
  return t - Math.floor(t);
};

function phaseAt(table: Float32Array, which: number, n: number) {
  const at = which * FIXED_LIMBS * 2;
  const k = [...table.subarray(at, at + FIXED_LIMBS)];
  const c = [...table.subarray(at + FIXED_LIMBS, at + FIXED_LIMBS * 2)];
  return fixedPhase(n, k, c).fraction;
}

const near = (a: number, b: number) =>
  Math.min(Math.abs(a - b), 1 - Math.abs(a - b));

describe('the GPU Distort’s wave phases', () => {
  it('are the CPU’s wave arguments for every row and column', () => {
    for (const [width, height, waves] of [
      [768, 512, 5],
      [6000, 4000, 40],
      [24000, 16000, 0.2],
    ]) {
      const { table } = distortPassInputs(width, height, {
        method: 'ripple',
        amount: 0,
        angle: 0,
        waves,
        height: 1.5,
      });
      const length = Math.min(width, height) / Math.max(0.5, waves);
      let worst = 0;
      for (let n = 0; n < Math.max(width, height); n += 7) {
        const u = (2 * Math.PI * n) / length;
        worst = Math.max(
          worst,
          near(phaseAt(table, 0, n), turns(u)),
          near(phaseAt(table, 1, n), turns(2.7 * u + 1.3)),
          near(phaseAt(table, 2, n), turns(u)),
          near(phaseAt(table, 3, n), turns(2.3 * u + 0.7)),
        );
      }
      expect(worst).toBeLessThan(1e-9);
    }
  });
});
