import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import wabt from 'wabt';
import { aligner } from '../../src/stack/align';
import { ALIGN_WASM } from '../../src/stack/align-wasm';
import { aligner as scalar } from './align-scalar';

/*
 * Lining photos up in WebAssembly SIMD (`align.wat`) gives the warps the
 * same loops give in TypeScript (`align-scalar.ts`), bit for bit: another
 * warp would be another merge, and the goldens hold those.
 */

/** Shots of one scene, seeded: moved, turned, lit apart, with grain. */
function shot(width: number, height: number, k: number, grain: number) {
  const gray = new Float32Array(width * height);
  const turn = ((k % 5) - 2) * 0.004;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const dx = ((k * 7) % 13) / 2 - 3;
  const dy = ((k * 5) % 11) / 2 - 2.5;
  let seed = k * 7919 + 1;
  const noise = () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 1) | 0;
    return ((seed >>> 8) & 0xffff) / 65535 - 0.5;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = c * x - s * y + dx;
      const v = s * x + c * y + dy;
      const ring = Math.hypot(u - width * 0.4, v - height * 0.55);
      gray[y * width + x] =
        (0.85 + (k % 4) / 10) *
        (0.5 +
          0.2 * Math.sin(u / 9) * Math.cos(v / 13) +
          (ring % 40 < 4 ? -0.3 : 0) +
          0.1 * Math.sign(Math.sin(u / 31 + v / 47)) +
          grain * noise());
    }
  }
  return gray;
}

describe('Lining photos up in WebAssembly', () => {
  for (const [width, height] of [
    [768, 512],
    [577, 768],
    [201, 135],
    [96, 41],
    [17, 13],
    [8, 9],
  ]) {
    it(`finds the same warps, bit for bit (${width} × ${height})`, () => {
      for (const grain of [0, 0.05]) {
        const reference = shot(width, height, 0, grain);
        const here = aligner(reference, width, height);
        const before = scalar(reference, width, height);
        for (let k = 0; k < 6; k++) {
          const moving = shot(width, height, k, grain);
          expect(here(moving), `shot ${k}, grain ${grain}`).toEqual(
            before(moving),
          );
        }
      }
    });
  }

  it('and for pictures with nothing to line up by', () => {
    const [width, height] = [64, 48];
    const scene = shot(width, height, 0, 0.05);
    const flat = new Float32Array(width * height).fill(0.5);
    const broken = scene.slice();
    broken[700] = Number.NaN;
    const bright = scene.map((v) => v * 1e6);
    for (const [reference, moving] of [
      [flat, flat],
      [flat, scene],
      [scene, flat],
      [scene, broken],
      [scene, bright],
      [scene, shot(width, height, 3, 2)],
    ]) {
      expect(aligner(reference, width, height)(moving)).toEqual(
        scalar(reference, width, height)(moving),
      );
    }
  });

  it('is `align.wat`, made (scripts/build-align-wasm.mjs)', async () => {
    const { parseWat } = await wabt();
    const source = fileURLToPath(
      new URL('../../src/stack/align.wat', import.meta.url),
    );
    const module = parseWat('align.wat', readFileSync(source, 'utf8'), {
      simd: true,
    });
    module.resolveNames();
    const { buffer } = module.toBinary({});
    const base64 = btoa(String.fromCharCode(...buffer));
    expect(base64).toBe(ALIGN_WASM);
  });
});
