import { describe, expect, it } from 'vitest';

import {
  alignFace,
  FACE_INPUT,
  faceSimilarity,
  fivePoints,
  similarity,
  unitVector,
} from '../../../src/layers/face/identity';
import {
  EYE_A,
  EYE_B,
  FACE_POINT_COUNT,
  LIPS,
  OVAL,
} from '../../../src/layers/face/points';

const TEMPLATE: [number, number][] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

describe('similarity', () => {
  it('finds the move, turn and scale between two sets of points', () => {
    // Twice as big, turned a quarter, moved (10, 20).
    const to = TEMPLATE.map(([x, y]): [number, number] => [
      -2 * y + 10,
      2 * x + 20,
    ]);
    const found = similarity(TEMPLATE, to);
    expect(found.a).toBeCloseTo(0, 6);
    expect(found.b).toBeCloseTo(2, 6);
    expect(found.tx).toBeCloseTo(10, 6);
    expect(found.ty).toBeCloseTo(20, 6);
  });
});

describe('alignFace', () => {
  it('sets a face in the model’s square: where the template says, from wherever it was', () => {
    // A 300 × 300 picture: its left half red, its right blue; a face twice
    // the template's size at (50, 40), so the square's middle is x = 106 + 50.
    const width = 300;
    const height = 300;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const left = x < 50 + 2 * 56;
        pixels[i] = left ? 255 : 0;
        pixels[i + 2] = left ? 0 : 255;
        pixels[i + 3] = 255;
      }
    }
    const five = TEMPLATE.map(([x, y]): [number, number] => [
      2 * x + 50,
      2 * y + 40,
    ]);
    const face = alignFace(pixels, width, height, five);
    const side = FACE_INPUT;
    expect(face.length).toBe(3 * side * side);
    const at = (c: number, u: number, v: number) =>
      face[c * side * side + v * side + u];
    // Red left of the middle, blue right of it.
    expect(at(0, 20, 56)).toBeCloseTo(255, 0);
    expect(at(2, 20, 56)).toBeCloseTo(0, 0);
    expect(at(0, 90, 56)).toBeCloseTo(0, 0);
    expect(at(2, 90, 56)).toBeCloseTo(255, 0);
  });
});

describe('fivePoints', () => {
  it('reads the eyes’ middles, the nose and the mouth corners, left first', () => {
    const points = new Array(FACE_POINT_COUNT * 2).fill(0.5);
    const put = (index: number, x: number, y: number) => {
      points[index * 2] = x;
      points[index * 2 + 1] = y;
    };
    const eyeA = OVAL.length;
    const eyeB = eyeA + EYE_A.length;
    const lips = eyeB + EYE_B.length;
    // The eye kept first on the right of the picture this time.
    for (let i = 0; i < EYE_A.length; i++) put(eyeA + i, 0.7, 0.4);
    for (let i = 0; i < EYE_B.length; i++) put(eyeB + i, 0.3, 0.4);
    put(lips, 0.65, 0.8);
    put(lips + 10, 0.35, 0.8);
    put(lips + LIPS.length, 0.5, 0.6);
    expect(fivePoints(points, 100, 200)).toEqual([
      [30, 80],
      [70, 80],
      [50, 120],
      [35, 160],
      [65, 160],
    ]);
    expect(fivePoints([1, 2], 100, 100)).toBeNull();
  });
});

describe('face vectors', () => {
  it('are kept at length 1 and compared by their cosine', () => {
    const a = unitVector([3, 4]);
    expect(a).toEqual([0.6, 0.8]);
    expect(faceSimilarity(a, [0.6, 0.8])).toBeCloseTo(1, 6);
    expect(faceSimilarity([1, 0], [0, 1])).toBe(0);
    expect(faceSimilarity([1, 0], [0, 0])).toBe(0);
  });
});
