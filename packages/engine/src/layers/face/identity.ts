import { faceParts } from './points';

/*
 * A face as a face recognition model (SFace, as ArcFace) takes it: set
 * upright in a 112 px square by its eyes, nose and mouth corners, moved,
 * turned and scaled (no more) onto where the model was taught to see them;
 * and what it gives back, a direction in 128 numbers, compared by the
 * cosine between two. Pure: the model worker crops, the library compares.
 */

/** The side of the square a face is set in. */
export const FACE_INPUT = 112;

/** How many numbers a face's vector has. */
export const FACE_VECTOR_LENGTH = 128;

/**
 * Where the model wants the eyes (the one on the picture's left first),
 * the tip of the nose and the mouth's corners, in the 112 px square.
 */
const TEMPLATE: readonly (readonly [number, number])[] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

export type FivePoints = [number, number][];

const middle = (
  points: readonly { x: number; y: number }[],
): [number, number] => [
  points.reduce((sum, point) => sum + point.x, 0) / points.length,
  points.reduce((sum, point) => sum + point.y, 0) / points.length,
];

/**
 * A face's kept points (0–1 of a `width` × `height` picture) as the five
 * the model is set by, in pixels: the eyes' middles (left one first), the
 * tip of the nose, the mouth's corners (left one first). Null when they
 * are not a face's.
 */
export function fivePoints(
  points: readonly number[],
  width: number,
  height: number,
): FivePoints | null {
  const parts = faceParts(points, width, height);
  if (!parts) return null;
  const eyes = parts.eyes.map(middle).sort((a, b) => a[0] - b[0]);
  const corners: [number, number][] = [
    [parts.lips[0].x, parts.lips[0].y],
    [parts.lips[10].x, parts.lips[10].y],
  ].sort((a, b) => a[0] - b[0]) as [number, number][];
  return [eyes[0], eyes[1], [parts.nose.x, parts.nose.y], ...corners];
}

/** A move, turn and scale: (x, y) → (a x − b y + tx, b x + a y + ty). */
export type Similarity = { a: number; b: number; tx: number; ty: number };

/** The similarity that takes `from` nearest to `to`, by least squares. */
export function similarity(
  from: readonly (readonly [number, number])[],
  to: readonly (readonly [number, number])[],
): Similarity {
  const n = Math.min(from.length, to.length);
  let fx = 0;
  let fy = 0;
  let gx = 0;
  let gy = 0;
  for (let i = 0; i < n; i++) {
    fx += from[i][0] / n;
    fy += from[i][1] / n;
    gx += to[i][0] / n;
    gy += to[i][1] / n;
  }
  let dot = 0;
  let cross = 0;
  let norm = 0;
  for (let i = 0; i < n; i++) {
    const px = from[i][0] - fx;
    const py = from[i][1] - fy;
    const qx = to[i][0] - gx;
    const qy = to[i][1] - gy;
    dot += px * qx + py * qy;
    cross += px * qy - py * qx;
    norm += px * px + py * py;
  }
  const a = norm > 0 ? dot / norm : 1;
  const b = norm > 0 ? cross / norm : 0;
  return { a, b, tx: gx - (a * fx - b * fy), ty: gy - (b * fx + a * fy) };
}

/**
 * The face set in the model's square: its pixels (RGBA, `width` wide) read
 * through the similarity from its five points to the template, smoothly
 * between pixels, as the model takes them: red, green and blue planes of
 * 0–255 (outside the picture, 0).
 */
export function alignFace(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  five: FivePoints,
): Float32Array {
  const { a, b, tx, ty } = similarity(five, TEMPLATE);
  // Back from the square to the picture: the inverse similarity.
  const k = a * a + b * b || 1;
  const side = FACE_INPUT;
  const out = new Float32Array(3 * side * side);
  const at = (x: number, y: number, c: number) =>
    x < 0 || y < 0 || x >= width || y >= height
      ? 0
      : pixels[(y * width + x) * 4 + c];
  for (let v = 0; v < side; v++) {
    for (let u = 0; u < side; u++) {
      const dx = u - tx;
      const dy = v - ty;
      const x = (a * dx + b * dy) / k;
      const y = (-b * dx + a * dy) / k;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const wx = x - x0;
      const wy = y - y0;
      for (let c = 0; c < 3; c++) {
        out[c * side * side + v * side + u] =
          (at(x0, y0, c) * (1 - wx) + at(x0 + 1, y0, c) * wx) * (1 - wy) +
          (at(x0, y0 + 1, c) * (1 - wx) + at(x0 + 1, y0 + 1, c) * wx) * wy;
      }
    }
  }
  return out;
}

/** A vector at length 1 (a face's, as compared), rounded to keep. */
export function unitVector(values: ArrayLike<number>): number[] {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i] * values[i];
  const length = Math.sqrt(sum) || 1;
  return Array.from(
    values,
    (value) => Math.round((value / length) * 1e4) / 1e4,
  );
}

/** How alike two faces are: the cosine between their vectors, −1 to 1. */
export function faceSimilarity(
  a: readonly number[],
  b: readonly number[],
): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * At least this alike, two faces are taken for one person. SFace's own
 * threshold, 0.363, is for one pair of faces; among many it puts strangers
 * together. At 0.45 no group of 447 faces (LFW, 160 people) had two people
 * in it, and 97 of 100 pairs of one person were still together.
 */
export const SAME_PERSON = 0.45;
