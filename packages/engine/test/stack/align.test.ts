import { describe, expect, it } from 'vitest';
import { alignAffine, aligner } from '../../src/stack/align';
import { alignAffineBefore } from './align-before';

/*
 * The alignment made quicker for many photos (G5: what the reference
 * gives every alignment worked out once, the points in typed arrays, no
 * closures a pixel): the very warps it found before (`align-before.ts`),
 * to the bit, one photo at a time or many against one reference.
 */

/** A scene with edges at every scale, moved by `warp` (x' = a·x + c·y + e …) and lit by `gain`. */
function scene(
  width: number,
  height: number,
  [a, b, c, d, e, f]: number[],
  gain = 1,
) {
  const gray = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = a * x + c * y + e;
      const v = b * x + d * y + f;
      gray[y * width + x] =
        gain *
        (0.5 +
          0.25 * Math.sin(u / 9) * Math.cos(v / 13) +
          0.15 * Math.sign(Math.sin(u / 31 + v / 47)) +
          0.05 * Math.sin((u * v) / 700));
    }
  }
  return gray;
}

const MOVES = [
  [1, 0, 0, 1, 0, 0],
  [1, 0, 0, 1, 3.5, -2.25],
  [Math.cos(0.02), Math.sin(0.02), -Math.sin(0.02), Math.cos(0.02), 1, 4],
  [1.01, 0.003, -0.002, 0.995, -6, 2.5],
];

describe('Aligning photos', () => {
  for (const [width, height] of [
    [200, 136],
    [96, 40],
    [17, 13],
  ]) {
    it(`finds the warps it found before, bit for bit (${width} × ${height})`, () => {
      const reference = scene(width, height, MOVES[0]);
      const align = aligner(reference, width, height);
      for (const [n, move] of MOVES.entries()) {
        for (const gain of [1, 0.4]) {
          const moving = scene(width, height, move, gain);
          const before = alignAffineBefore(reference, moving, width, height);
          expect(align(moving), `move ${n} gain ${gain}`).toEqual(before);
          expect(alignAffine(reference, moving, width, height)).toEqual(before);
        }
      }
    });
  }
});
