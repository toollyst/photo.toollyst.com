import { BODY_POINT_COUNT, JOINTS } from '../src/layers/body/points';

/**
 * A body's 33 points as the pose model gives them: someone standing with
 * the middle of their shoulders at `x`, their head at `top`, `height` tall
 * (0–1 of the picture). Points the reshaping doesn't use sit at the chest.
 */
export function bodyAt(x: number, top: number, height: number): number[] {
  const at = (dx: number, dy: number) => [x + dx * height, top + dy * height];
  const joints: Record<keyof typeof JOINTS, number[]> = {
    nose: at(0, 0.05),
    leftShoulder: at(0.12, 0.18),
    rightShoulder: at(-0.12, 0.18),
    leftElbow: at(0.15, 0.36),
    rightElbow: at(-0.15, 0.36),
    leftWrist: at(0.16, 0.52),
    rightWrist: at(-0.16, 0.52),
    leftHip: at(0.06, 0.5),
    rightHip: at(-0.06, 0.5),
    leftKnee: at(0.06, 0.72),
    rightKnee: at(-0.06, 0.72),
    leftAnkle: at(0.06, 0.95),
    rightAnkle: at(-0.06, 0.95),
  };
  const points: number[] = [];
  for (let i = 0; i < BODY_POINT_COUNT; i++) points.push(...at(0, 0.3));
  for (const [name, [px, py]] of Object.entries(joints)) {
    const i = JOINTS[name as keyof typeof JOINTS];
    points[i * 2] = px;
    points[i * 2 + 1] = py;
  }
  return points.map((n) => Math.round(n * 10000) / 10000);
}
