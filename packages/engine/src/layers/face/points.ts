/*
 * The points of a face the face layer keeps: from the 478 a face landmark
 * model (MediaPipe Face Mesh topology) finds, only the outline, the eyes, the
 * outer lips, the tip of the nose, the brows and the nostrils. That is what
 * reshaping and smoothing the skin need, and it keeps a face to under 250
 * numbers in the document.
 */

/** The face's outline, clockwise from the top of the forehead; 18 is the chin. */
export const OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
];
/** One eye's outline (the one on the picture's left, the person's right). */
export const EYE_A = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
];
/** The other eye's outline. */
export const EYE_B = [
  263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388,
  466,
];
/** The outer lips, from one corner (0) round the lower lip to the other (10). */
export const LIPS = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37,
  39, 40, 185,
];
const NOSE = [1];
/** One brow (the eye A side): its lower edge out to in, then its upper edge in to out. */
export const BROW_A = [46, 53, 52, 65, 55, 107, 66, 105, 63, 70];
/** The other brow, the same way round. */
export const BROW_B = [276, 283, 282, 295, 285, 336, 296, 334, 293, 300];
/** Round the nostrils: from one wing along the nose's underside to the other, and up to the tip. */
const NOSTRILS = [64, 98, 97, 2, 326, 327, 294, 1];

/** The model's landmark indices, in the order the layer keeps them. */
export const FACE_LANDMARKS: readonly number[] = [
  ...OVAL,
  ...EYE_A,
  ...EYE_B,
  ...LIPS,
  ...NOSE,
  ...BROW_A,
  ...BROW_B,
  ...NOSTRILS,
];

/** How many points a face keeps. */
export const FACE_POINT_COUNT = FACE_LANDMARKS.length;

export type Point = { x: number; y: number };

export type FaceParts = {
  oval: Point[];
  eyes: [Point[], Point[]];
  lips: Point[];
  nose: Point;
  brows: [Point[], Point[]];
  nostrils: Point[];
};

/** Index of the chin in `oval`. */
export const CHIN = 18;
/** Indices of the mouth's corners in `lips`. */
export const MOUTH_CORNERS = [0, 10] as const;

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * The points the layer keeps, as flat x, y pairs in 0–1 of the image, from
 * every landmark a model found (0–1 too, as MediaPipe gives them).
 */
export function facePoints(landmarks: readonly Point[]): number[] {
  return FACE_LANDMARKS.flatMap((index) => {
    const point = landmarks[index];
    return point ? [round4(point.x), round4(point.y)] : [0, 0];
  });
}

/** Kept points (0–1) as the face's parts, in pixels of a `width` × `height` image. */
export function faceParts(
  points: readonly number[],
  width: number,
  height: number,
): FaceParts | null {
  if (points.length !== FACE_POINT_COUNT * 2) return null;
  const at = (i: number): Point => ({
    x: points[i * 2] * width,
    y: points[i * 2 + 1] * height,
  });
  const run = (start: number, length: number) =>
    Array.from({ length }, (_, i) => at(start + i));
  const eyeA = OVAL.length;
  const eyeB = eyeA + EYE_A.length;
  const lips = eyeB + EYE_B.length;
  const browA = lips + LIPS.length + NOSE.length;
  const browB = browA + BROW_A.length;
  const nostrils = browB + BROW_B.length;
  return {
    oval: run(0, OVAL.length),
    eyes: [run(eyeA, EYE_A.length), run(eyeB, EYE_B.length)],
    lips: run(lips, LIPS.length),
    nose: at(lips + LIPS.length),
    brows: [run(browA, BROW_A.length), run(browB, BROW_B.length)],
    nostrils: run(nostrils, NOSTRILS.length),
  };
}

/** The box round a face's outline, in 0–1 of the image. */
export function faceBox(points: readonly number[]) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < OVAL.length; i++) {
    xs.push(points[i * 2]);
    ys.push(points[i * 2 + 1]);
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x: round4(x),
    y: round4(y),
    width: round4(Math.max(...xs) - x),
    height: round4(Math.max(...ys) - y),
  };
}
