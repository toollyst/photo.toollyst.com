import {
  type Affine,
  invertAffine,
  multiplyAffine,
  rotateAffine,
  scaleAffine,
  translateAffine,
} from '../place/affine';
import type { Fill } from './paint-geometry';

/*
 * Where each pixel falls along a fill's gradient (a shape's, a path's,
 * text's), as the canvas paints `layers/paint.ts`'s `fillWith` through
 * the drawing's transform: a linear gradient between two points, a
 * radial one from a focal point (radius 0) out to the circle of radius 1,
 * stretched to an ellipse, one that turns round a middle, or one in
 * squares from it. The GPU engine paints the same place in floats
 * (`render/gpu/paint/drawing.ts`); `planeAt` is the same on the CPU. Plain math.
 */

type Gradient = Extract<
  Fill,
  { type: 'linear' | 'radial' | 'angle' | 'diamond' }
>;

/** A gradient's own plane and how a pixel gets there. */
export type GradientPlane = {
  kind: 'linear' | 'radial' | 'angle' | 'diamond';
  /**
   * From pixels to the gradient's plane: for a linear one, along it from
   * its first point (u 0) to its second (u 1); for a radial one, the
   * plane its circle is the unit circle of; for the others, the plane
   * turned so that it runs along u from the middle, its reach 1.
   */
  toPlane: Affine;
  /** A radial gradient's focal point in that plane; 0, 0 for a linear one. */
  fx: number;
  fy: number;
};

/**
 * The plane `fill` is painted in when drawn through `transform` (the
 * drawing's own space to pixels, as a canvas's transform), or null where
 * the canvas paints nothing: a linear gradient whose points meet, or a
 * transform that flattens the plane.
 */
export function gradientPlane(
  fill: Gradient,
  transform: Affine,
): GradientPlane | null {
  if (fill.type === 'linear') {
    const dx = fill.x2 - fill.x1;
    const dy = fill.y2 - fill.y1;
    const length = dx * dx + dy * dy;
    if (length === 0) return null;
    const back = invertAffine(transform);
    if (!back) return null;
    // u along the line, its first point at 0 and its second at 1; v across.
    const along: Affine = [
      dx / length,
      -dy / length,
      dy / length,
      dx / length,
      -(dx * fill.x1 + dy * fill.y1) / length,
      (dy * fill.x1 - dx * fill.y1) / length,
    ];
    return {
      kind: 'linear',
      toPlane: multiplyAffine(along, back),
      fx: 0,
      fy: 0,
    };
  }
  if (fill.type !== 'radial') {
    const turned = multiplyAffine(
      transform,
      multiplyAffine(
        multiplyAffine(
          translateAffine(fill.cx, fill.cy),
          rotateAffine(fill.angle),
        ),
        scaleAffine(fill.reach, fill.reach),
      ),
    );
    const back = invertAffine(turned);
    return back && { kind: fill.type, toPlane: back, fx: 0, fy: 0 };
  }
  // As `fillWith` draws it: moved to its middle, a circle of radius 1
  // stretched to the ellipse.
  const circle = multiplyAffine(
    transform,
    multiplyAffine(
      translateAffine(fill.cx ?? 0, fill.cy ?? 0),
      scaleAffine(Math.max(fill.rx, 1e-3), Math.max(fill.ry, 1e-3)),
    ),
  );
  const back = invertAffine(circle);
  if (!back) return null;
  return { kind: 'radial', toPlane: back, fx: fill.fx ?? 0, fy: fill.fy ?? 0 };
}

/**
 * How far along the gradient the pixel place (`x`, `y`) is: 0 its start,
 * 1 its end, past them beyond (the paint holds its end colors there). A
 * radial gradient's place is the largest circle from the focal point
 * (radius 0) to the unit circle (radius 1) that passes through the point,
 * as a canvas finds it; null where none does (behind a focal point
 * outside the circle), which a canvas leaves clear.
 */
export function planeAt(
  plane: GradientPlane,
  x: number,
  y: number,
): number | null {
  const [a, b, c, d, e, f] = plane.toPlane;
  const u = a * x + c * y + e;
  if (plane.kind === 'linear') return u;
  const w = b * x + d * y + f;
  if (plane.kind === 'angle') {
    const turn = Math.atan2(w, u) / (Math.PI * 2);
    return turn < 0 ? turn + 1 : turn;
  }
  if (plane.kind === 'diamond') return Math.abs(u) + Math.abs(w);
  // Circles centered at focus (1 − t), radius t: the point on one where
  // (1 − |focus|²) t² − 2 (v · focus) t − |v|² = 0, v the point less the focus.
  const { fx, fy } = plane;
  const vx = u - fx;
  const vy = w - fy;
  const A = 1 - (fx * fx + fy * fy);
  const B = vx * fx + vy * fy;
  const C = vx * vx + vy * vy;
  if (Math.abs(A) < 1e-9) {
    // The focal point on the circle: one root.
    if (B >= 0) return C === 0 ? 0 : null;
    return -C / (2 * B);
  }
  const disc = B * B + A * C;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const t = Math.max((B + root) / A, (B - root) / A);
  return t >= 0 ? t : null;
}
