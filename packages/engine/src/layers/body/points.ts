/*
 * A body as the pose model gives it: MediaPipe Pose Landmarker's 33 points
 * (BlazePose), each x then y, 0–1 of the picture; points out of the
 * picture are where the model reckons them. The joints reshaping a body
 * moves, by the model's numbering (left is the person's left).
 */

/** How many points a body has. */
export const BODY_POINT_COUNT = 33;

export const JOINTS = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

export type Point = { x: number; y: number };

/** The body's joints in pixels of a picture of `width` × `height`; null without points. */
export function bodyJoints(
  points: readonly number[],
  width: number,
  height: number,
): Record<keyof typeof JOINTS, Point> | null {
  if (points.length < BODY_POINT_COUNT * 2) return null;
  return Object.fromEntries(
    Object.entries(JOINTS).map(([name, i]) => [
      name,
      { x: points[i * 2] * width, y: points[i * 2 + 1] * height },
    ]),
  ) as Record<keyof typeof JOINTS, Point>;
}

/** The box round a body's points that are in the picture, 0–1. */
export function bodyBox(points: readonly number[]) {
  let left = 1;
  let top = 1;
  let right = 0;
  let bottom = 0;
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    if (x < 0 || x > 1 || y < 0 || y > 1) continue;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return right < left
    ? { x: 0, y: 0, width: 0, height: 0 }
    : { x: left, y: top, width: right - left, height: bottom - top };
}
