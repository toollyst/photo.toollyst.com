import { describe, expect, it } from 'vitest';

import { bodyField, bodyMoveAt } from '../../../src/layers/body/field';
import {
  BODY_POINT_COUNT,
  bodyBox,
  JOINTS,
} from '../../../src/layers/body/points';

/** Someone standing in the middle of the picture, facing it (0–1). */
const STANDING: Partial<Record<keyof typeof JOINTS, [number, number]>> = {
  nose: [0.5, 0.2],
  // Their left is the picture's right.
  leftShoulder: [0.6, 0.3],
  rightShoulder: [0.4, 0.3],
  leftElbow: [0.63, 0.45],
  rightElbow: [0.37, 0.45],
  leftWrist: [0.64, 0.58],
  rightWrist: [0.36, 0.58],
  leftHip: [0.55, 0.55],
  rightHip: [0.45, 0.55],
  leftKnee: [0.55, 0.72],
  rightKnee: [0.45, 0.72],
  leftAnkle: [0.55, 0.9],
  rightAnkle: [0.45, 0.9],
};

const POINTS = (() => {
  const points = new Array<number>(BODY_POINT_COUNT * 2).fill(0.5);
  for (const [name, [x, y]] of Object.entries(STANDING)) {
    const i = JOINTS[name as keyof typeof JOINTS];
    points[i * 2] = x;
    points[i * 2 + 1] = y;
  }
  return points;
})();

const PLAIN = { shoulders: 0, arms: 0, waist: 0, hips: 0, thighs: 0, legs: 0 };
const SIDE = 1000;
const move = (shape: Partial<typeof PLAIN>, x: number, y: number) =>
  bodyMoveAt(POINTS, { ...PLAIN, ...shape }, SIDE, SIDE, { x, y });

describe('a body’s field', () => {
  it('moves nothing at its settings’ zero', () => {
    expect(bodyField(POINTS, PLAIN, SIDE, SIDE)).toBeNull();
    expect(move({}, 0.55, 0.5)).toEqual({ x: 0, y: 0 });
  });

  it('leaves an arm that hangs beside the waist where it is, and takes one laid over it along', () => {
    for (const setting of ['waist', 'hips'] as const) {
      for (const [x, y] of [
        [0.635, 0.5],
        [0.365, 0.5],
        [0.66, 0.52],
      ]) {
        expect(Math.abs(move({ [setting]: -100 }, x, y).x)).toBeLessThan(0.5);
      }
    }
    // Hands on the belly.
    const folded = [...POINTS];
    for (const [name, x] of [
      ['leftWrist', 0.52],
      ['rightWrist', 0.48],
    ] as const) {
      folded[JOINTS[name] * 2] = x;
      folded[JOINTS[name] * 2 + 1] = 0.49;
    }
    const at = { x: 0.54, y: 0.485 };
    const shape = { ...PLAIN, waist: -100 };
    const over = bodyMoveAt(folded, shape, SIDE, SIDE, at);
    expect(over.x).toBeCloseTo(move(shape, at.x, at.y).x, 3);
  });

  it('never folds over, an arm close beside', () => {
    const shape = { ...PLAIN, waist: -100, hips: -100 };
    for (let y = 0.4; y < 0.64; y += 0.02) {
      let was = Number.NEGATIVE_INFINITY;
      for (let px = 300; px < 700; px++) {
        const x = px + move(shape, px / SIDE, y).x;
        expect(x).toBeGreaterThan(was);
        was = x;
      }
    }
  });

  it('draws a slimmer waist in toward the body’s middle, the background far off still', () => {
    // The waist's edge, 80 px right of the middle, three quarters down the torso.
    const edge = move({ waist: -50 }, 0.58, 0.49);
    // What shows there now is from farther out: the side came in.
    expect(edge.x).toBeGreaterThan(5);
    expect(Math.abs(edge.y)).toBeLessThan(1);
    const other = move({ waist: -50 }, 0.42, 0.49);
    expect(other.x).toBeLessThan(-5);
    expect(move({ waist: -50 }, 0.5, 0.49).x).toBeCloseTo(0);
    expect(move({ waist: -50 }, 0.9, 0.49)).toEqual({ x: 0, y: 0 });
    // Wider: from nearer the middle.
    expect(move({ waist: 50 }, 0.58, 0.49).x).toBeLessThan(-5);
    // The head and feet stay.
    expect(move({ waist: -50 }, 0.52, 0.2)).toEqual({ x: 0, y: 0 });
    expect(move({ waist: -50 }, 0.55, 0.9)).toEqual({ x: 0, y: 0 });
  });

  it('stretches what is below the hips for longer legs, the rest down with it', () => {
    // Above the hips nothing moves.
    expect(move({ legs: 50 }, 0.5, 0.4)).toEqual({ x: 0, y: 0 });
    // At the knees, the knee shows from higher up.
    const knee = move({ legs: 50 }, 0.55, 0.72);
    expect(knee.y).toBeLessThan(-5);
    // Past the feet, all moved down by the same: 6% of 350 px.
    const ground = move({ legs: 50 }, 0.2, 0.99);
    expect(ground.y).toBeCloseTo(-0.06 * 350, 0);
    expect(move({ legs: 50 }, 0.2, 0.98).y).toBeCloseTo(ground.y, 3);
  });

  it('slims arms and thighs toward their bones', () => {
    // Beside the left upper arm (its bone runs 600→630 across, 300→450 down).
    const arm = move({ arms: -50 }, 0.645, 0.375);
    expect(arm.x).toBeGreaterThan(2);
    // Beside the left thigh.
    const thigh = move({ thighs: -50 }, 0.6, 0.63);
    expect(thigh.x).toBeGreaterThan(2);
    expect(move({ thighs: -50 }, 0.5, 0.3)).toEqual({ x: 0, y: 0 });
  });

  it('is the same at any size, as a preview and the full picture', () => {
    const small = bodyMoveAt(POINTS, { ...PLAIN, waist: -40 }, 500, 500, {
      x: 0.58,
      y: 0.49,
    });
    const large = move({ waist: -40 }, 0.58, 0.49);
    expect(small.x * 2).toBeCloseTo(large.x, 3);
    const field = bodyField(POINTS, { ...PLAIN, legs: 30 }, 2000, 1000);
    expect(field?.width).toBe(1024);
    expect(field?.touched[2]).toBe(1023);
  });

  it('boxes a body by its points in the picture', () => {
    const box = bodyBox(POINTS);
    expect(box.x).toBeCloseTo(0.36);
    expect(box.y).toBeCloseTo(0.2);
    expect(box.width).toBeCloseTo(0.28);
    expect(box.height).toBeCloseTo(0.7);
  });
});
