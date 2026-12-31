import { describe, expect, it } from 'vitest';

import {
  turbulenceAt,
  turbulenceLattice,
  turbulencePlan,
} from '../../src/filters/svg-filter';
import { turbulenceTable } from '../../src/layers/svg-filter/gpu';
import { FIXED_LIMBS, fixedPhase } from '../../src/render/gpu/math/phase';

/*
 * The GPU's turbulence reads its lattice and each octave's place from one
 * table (`layers/svg-filter/gpu.ts`): the shader's arithmetic, mirrored
 * here on that table, gives the CPU's noise (`turbulenceAt`), a filter's
 * origin far out and stitched tiles too.
 */

const SELECTOR = 514;
const OCTAVES_AT = SELECTOR + 4 * SELECTOR * 2;
const OCTAVE = FIXED_LIMBS * 4 + 5;

/** What the shader works out for a pixel, from the table alone. */
function shaderNoise(
  table: Float32Array,
  octaves: number,
  fractal: boolean,
  x: number,
  y: number,
) {
  const sum = [0, 0, 0, 0];
  let ratio = 1;
  const limbs = (at: number) => Array.from(table.subarray(at, at + 5));
  const truncated = (whole: number, fraction: number) =>
    whole < 0 && fraction > 0 ? [whole + 1, fraction - 1] : [whole, fraction];
  for (let o = 0; o < octaves; o++) {
    const at = OCTAVES_AT + o * OCTAVE;
    const px = fixedPhase(x, limbs(at), limbs(at + 5));
    const py = fixedPhase(y, limbs(at + 10), limbs(at + 15));
    const [wx, rx0] = truncated(px.whole, px.fraction);
    const [wy, ry0] = truncated(py.whole, py.fraction);
    let bx0 = wx & 255;
    let bx1 = (bx0 + 1) & 255;
    let by0 = wy & 255;
    let by1 = (by0 + 1) & 255;
    const stitch = at + 20;
    if (table[stitch] === 1) {
      if (bx0 >= table[stitch + 2]) bx0 -= table[stitch + 1];
      if (bx1 >= table[stitch + 2]) bx1 -= table[stitch + 1];
      if (by0 >= table[stitch + 4]) by0 -= table[stitch + 3];
      if (by1 >= table[stitch + 4]) by1 -= table[stitch + 3];
      bx0 &= 255;
      bx1 &= 255;
      by0 &= 255;
      by1 &= 255;
    }
    const sel = (i: number) => table[i];
    const i = sel(bx0);
    const j = sel(bx1);
    const b00 = sel(i + by0);
    const b10 = sel(j + by0);
    const b01 = sel(i + by1);
    const b11 = sel(j + by1);
    const curve = (t: number) => t * t * (3 - 2 * t);
    const sx = curve(rx0);
    const sy = curve(ry0);
    for (let ch = 0; ch < 4; ch++) {
      const g = (b: number) => SELECTOR + ch * SELECTOR * 2 + b * 2;
      const dot = (b: number, rx: number, ry: number) =>
        rx * table[g(b)] + ry * table[g(b) + 1];
      const a =
        dot(b00, rx0, ry0) + sx * (dot(b10, rx0 - 1, ry0) - dot(b00, rx0, ry0));
      const b =
        dot(b01, rx0, ry0 - 1) +
        sx * (dot(b11, rx0 - 1, ry0 - 1) - dot(b01, rx0, ry0 - 1));
      const n = a + sy * (b - a);
      sum[ch] += (fractal ? n : Math.abs(n)) / ratio;
    }
    ratio *= 2;
  }
  return sum;
}

describe('the GPU turbulence table', () => {
  for (const [name, settings, space] of [
    [
      'fractal noise, an origin far out',
      { baseX: 0.05, baseY: 0.05, octaves: 2, fractal: true, tile: null },
      { scale: 25.75, originX: 25000, originY: 25000 },
    ],
    [
      'turbulence, 9 octaves',
      { baseX: 0.13, baseY: 0.02, octaves: 9, fractal: false, tile: null },
      { scale: 1, originX: -7000.5, originY: 3 },
    ],
    [
      'stitched tiles',
      {
        baseX: 0.07,
        baseY: 0.09,
        octaves: 4,
        fractal: true,
        tile: { x: 10, y: -4, width: 64, height: 40 },
      },
      { scale: 1.5, originX: 10, originY: -4 },
    ],
  ] as const) {
    it(`reads the lattice as the CPU does: ${name}`, () => {
      const plan = turbulencePlan(settings);
      const lattice = turbulenceLattice(7);
      const table = turbulenceTable({ plan, lattice, space });
      let worst = 0;
      for (let y = 0; y < 400; y += 7) {
        for (let x = 0; x < 6000; x += 37) {
          const gpu = shaderNoise(
            table,
            settings.octaves,
            settings.fractal,
            x,
            y,
          );
          for (let c = 0; c < 4; c++) {
            const cpu = turbulenceAt(
              lattice,
              c,
              space.originX + x / space.scale,
              space.originY + y / space.scale,
              plan,
            );
            worst = Math.max(worst, Math.abs(gpu[c] - cpu));
          }
        }
      }
      // The table holds the gradients as f32: no more than their rounding.
      expect(worst).toBeLessThan(1e-6);
    });
  }
});
