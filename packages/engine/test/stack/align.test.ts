import { describe, expect, it } from 'vitest';
import { alignAffine, aligner, apply, type Warp } from '../../src/stack/align';
import { alignAffineBefore } from './align-before';

/*
 * The alignment made quicker for many photos (G5: what the reference
 * gives every alignment worked out once, the points in typed arrays, no
 * closures a pixel; a level given up on once steps stop finding a better
 * warp): photos lined up at least as well as it did before
 * (`align-before.ts`), the same one photo at a time or many against one
 * reference.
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

/** The warp from the reference to a scene moved by `move`: its inverse. */
function truth([a, b, c, d, e, f]: number[]): Warp {
  const det = a * d - b * c;
  return [
    d / det,
    -b / det,
    -c / det,
    a / det,
    (c * f - d * e) / det,
    (b * e - a * f) / det,
  ];
}

/** How far `warp` puts the picture's corners from where `move` puts them, in pixels. */
const missed = (warp: Warp, move: number[], width: number, height: number) =>
  Math.max(
    ...[
      [0, 0],
      [width, 0],
      [0, height],
      [width, height],
    ].map(([x, y]) => {
      const [p, q] = apply(warp, x, y);
      const [r, t] = apply(truth(move), x, y);
      return Math.hypot(p - r, q - t);
    }),
  );

const MOVES = [
  [1, 0, 0, 1, 0, 0],
  [1, 0, 0, 1, 3.5, -2.25],
  [Math.cos(0.02), Math.sin(0.02), -Math.sin(0.02), Math.cos(0.02), 1, 4],
  [1.01, 0.003, -0.002, 0.995, -6, 2.5],
];

describe('Aligning photos', () => {
  // Each size, and how many of its moves it lined up before.
  for (const [width, height, least] of [
    [200, 136, 8],
    [96, 40, 4],
    [17, 13, 2],
  ]) {
    it(`lines photos up at least as well as before (${width} × ${height})`, () => {
      const reference = scene(width, height, MOVES[0]);
      const align = aligner(reference, width, height);
      let lined = 0;
      for (const [n, move] of MOVES.entries()) {
        for (const gain of [1, 0.4]) {
          const moving = scene(width, height, move, gain);
          const warp = align(moving);
          expect(alignAffine(reference, moving, width, height)).toEqual(warp);
          // Where it lined the photo up before (within a pixel); too small
          // a picture for a move, neither does.
          const before = missed(
            alignAffineBefore(reference, moving, width, height),
            move,
            width,
            height,
          );
          if (before > 1) continue;
          lined++;
          expect(
            missed(warp, move, width, height),
            `move ${n} gain ${gain}`,
          ).toBeLessThanOrEqual(before + 0.01);
        }
      }
      expect(lined).toBeGreaterThanOrEqual(least);
    });
  }
});

describe('Aligning copies a float’s rounding apart', () => {
  // The GPU's small copies and the CPU's differ by a float's last bit: the
  // warp must be the same, or a pixel at the edge of what a photo covers
  // is covered by one and not by the other (`stack 5`, gpu-parity.spec.ts).
  it('finds the very same warp', () => {
    const [width, height] = [200, 136];
    for (const move of MOVES) {
      const reference = scene(width, height, MOVES[0]);
      const moving = scene(width, height, move, 0.55);
      const nudged = moving.map((v, i) =>
        Math.fround(v + ((i % 3) - 1) * 6e-8),
      );
      expect(alignAffine(reference, nudged, width, height)).toEqual(
        alignAffine(reference, moving, width, height),
      );
    }
  });
});
