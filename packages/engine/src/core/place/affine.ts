/*
 * 2D affine maps as the six numbers canvas and SVG take: building them
 * (translate, turn, scale, slant), putting one after another, mapping points
 * through them and back. Boxes (`placement.ts`) and SVG files read in
 * (`svg/import`) both use these. Plain math.
 */

/** Six numbers of a 2D affine map, as canvas and SVG take them: x' = a x + c y + e, y' = b x + d y + f. */
export type Affine = [
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
];

export const IDENTITY_AFFINE: Affine = [1, 0, 0, 1, 0, 0];

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** `m` after `n`: a point goes through `n` first. */
export function multiplyAffine(m: Affine, n: Affine): Affine {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export const applyAffine = (
  [a, b, c, d, e, f]: Affine,
  x: number,
  y: number,
): [number, number] => [a * x + c * y + e, b * x + d * y + f];

/** A point `{ x, y }` through `m`. */
export const affinePoint = (
  m: Affine,
  { x, y }: { x: number; y: number },
): { x: number; y: number } => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
});

/** The map back; null when it flattens the plane. */
export function invertAffine([a, b, c, d, e, f]: Affine): Affine | null {
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  return [
    d / det,
    -b / det,
    -c / det,
    a / det,
    (c * f - d * e) / det,
    (b * e - a * f) / det,
  ];
}

export const translateAffine = (x: number, y: number): Affine => [
  1,
  0,
  0,
  1,
  x,
  y,
];

export const scaleAffine = (x: number, y = x): Affine => [x, 0, 0, y, 0, 0];

/** A turn by `degrees` (clockwise on screen), about (cx, cy). */
export function rotateAffine(degrees: number, cx = 0, cy = 0): Affine {
  const cos = Math.cos(radians(degrees));
  const sin = Math.sin(radians(degrees));
  const turn: Affine = [cos, sin, -sin, cos, 0, 0];
  if (!cx && !cy) return turn;
  return multiplyAffine(
    multiplyAffine(translateAffine(cx, cy), turn),
    translateAffine(-cx, -cy),
  );
}

/** A slant along x (SVG `skewX`), by `degrees`. */
export const skewXAffine = (degrees: number): Affine => [
  1,
  0,
  Math.tan(radians(degrees)),
  1,
  0,
  0,
];

/** A slant along y (SVG `skewY`), by `degrees`. */
export const skewYAffine = (degrees: number): Affine => [
  1,
  Math.tan(radians(degrees)),
  0,
  1,
  0,
  0,
];

/** How much a map scales lengths, on average: for stroke widths and font sizes. */
export const affineScale = (m: Affine) =>
  Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/**
 * A map as a box's turn (radians) and its sides' scales, when it neither
 * slants (its two axes stay square to each other) nor mirrors; null
 * otherwise.
 */
export function decomposeAffine(
  m: Affine,
): { rotation: number; sx: number; sy: number } | null {
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  if (!sx || !sy) return null;
  const dot = (m[0] * m[2] + m[1] * m[3]) / (sx * sy);
  // A mirror (negative determinant) can't be a box's turn either.
  if (Math.abs(dot) > 1e-6 || m[0] * m[3] - m[1] * m[2] < 0) return null;
  return { rotation: Math.atan2(m[1], m[0]), sx, sy };
}

/** How far `m` stretches a length at the most (its largest singular value). */
export function affineStretch([a, b, c, d]: Affine): number {
  const sum = a * a + b * b + c * c + d * d;
  const det = a * d - b * c;
  return Math.sqrt(
    (sum + Math.sqrt(Math.max(0, sum * sum - 4 * det * det))) / 2,
  );
}
