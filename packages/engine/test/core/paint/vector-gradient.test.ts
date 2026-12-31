import { describe, expect, it } from 'vitest';
import type { Fill } from '../../../src/core/paint/paint-geometry';
import {
  gradientPlane,
  planeAt,
} from '../../../src/core/paint/vector-gradient';
import {
  type Affine,
  applyAffine,
  IDENTITY_AFFINE,
  multiplyAffine,
  rotateAffine,
  skewXAffine,
  translateAffine,
} from '../../../src/core/place/affine';

type Linear = Extract<Fill, { type: 'linear' }>;
type Radial = Extract<Fill, { type: 'radial' }>;

const stops = [
  { at: 0, color: '#000000' },
  { at: 1, color: '#ffffff' },
];
const linear = (x1: number, y1: number, x2: number, y2: number): Linear => ({
  type: 'linear',
  stops,
  x1,
  y1,
  x2,
  y2,
});
const radial = (more: Partial<Radial> = {}): Radial => ({
  type: 'radial',
  stops,
  rx: 1,
  ry: 1,
  ...more,
});

/** Where along the gradient a point of the drawing's own space lands, drawn through `m`. */
function at(fill: Linear | Radial, m: Affine, x: number, y: number) {
  const plane = gradientPlane(fill, m);
  if (!plane) throw new Error('No plane.');
  const [px, py] = applyAffine(m, x, y);
  return planeAt(plane, px, py);
}

describe('a linear gradient drawn through a transform', () => {
  it('runs from its first point (0) to its second (1), on past both', () => {
    const fill = linear(10, 0, 110, 0);
    expect(at(fill, IDENTITY_AFFINE, 10, 5)).toBeCloseTo(0, 12);
    expect(at(fill, IDENTITY_AFFINE, 60, -40)).toBeCloseTo(0.5, 12);
    expect(at(fill, IDENTITY_AFFINE, 110, 7)).toBeCloseTo(1, 12);
    // The paint holds its end colors past the ends; the place goes on.
    expect(at(fill, IDENTITY_AFFINE, 160, 0)).toBeCloseTo(1.5, 12);
    expect(at(fill, IDENTITY_AFFINE, -40, 0)).toBeCloseTo(-0.5, 12);
  });

  it('keeps its lines across it where the drawing is slanted and turned', () => {
    // A slant moves the gradient's lines with the drawing: points across
    // it in the drawing's space stay at one place along it.
    const m = multiplyAffine(
      translateAffine(300, 200),
      multiplyAffine(rotateAffine(23), skewXAffine(31)),
    );
    const fill = linear(-50, -20, 70, 40);
    // Across the line from (-50,-20) to (70,40): along (−60, 120)/… .
    const across = { x: -60, y: 120 };
    for (const k of [-1, 0, 0.3, 2]) {
      expect(at(fill, m, 10 + across.x * k, 10 + across.y * k)).toBeCloseTo(
        0.5,
        10,
      );
    }
    expect(at(fill, m, -50, -20)).toBeCloseTo(0, 10);
    expect(at(fill, m, 70, 40)).toBeCloseTo(1, 10);
  });

  it('paints nothing when its two points meet, as a canvas does', () => {
    expect(gradientPlane(linear(5, 5, 5, 5), IDENTITY_AFFINE)).toBeNull();
  });

  it('paints nothing through a transform that flattens the plane', () => {
    expect(gradientPlane(linear(0, 0, 10, 0), [1, 0, 2, 0, 0, 0])).toBeNull();
  });
});

describe('a radial gradient drawn through a transform', () => {
  it('runs from its middle out to the ellipse touching its box', () => {
    const fill = radial({ rx: 40, ry: 20, cx: 100, cy: 50 });
    expect(at(fill, IDENTITY_AFFINE, 100, 50)).toBeCloseTo(0, 12);
    expect(at(fill, IDENTITY_AFFINE, 140, 50)).toBeCloseTo(1, 12);
    expect(at(fill, IDENTITY_AFFINE, 100, 30)).toBeCloseTo(1, 12);
    expect(at(fill, IDENTITY_AFFINE, 120, 50)).toBeCloseTo(0.5, 12);
    expect(at(fill, IDENTITY_AFFINE, 180, 50)).toBeCloseTo(2, 12);
  });

  it('turns and slants with the drawing', () => {
    const m = multiplyAffine(
      translateAffine(-30, 80),
      multiplyAffine(rotateAffine(-40), skewXAffine(15)),
    );
    const fill = radial({ rx: 30, ry: 60 });
    expect(at(fill, m, 30, 0)).toBeCloseTo(1, 10);
    expect(at(fill, m, 0, -60)).toBeCloseTo(1, 10);
    expect(at(fill, m, 15, 0)).toBeCloseTo(0.5, 10);
    expect(at(fill, m, 0, 0)).toBeCloseTo(0, 10);
  });

  it('starts at its focal point and still ends on the ellipse', () => {
    const fill = radial({ fx: 0.5, fy: 0 });
    expect(at(fill, IDENTITY_AFFINE, 0.5, 0)).toBeCloseTo(0, 12);
    for (const turn of [0, 0.7, 1.9, Math.PI, 4.4]) {
      expect(
        at(fill, IDENTITY_AFFINE, Math.cos(turn), Math.sin(turn)),
      ).toBeCloseTo(1, 10);
    }
    // The middle sits on the circle a third of the way: centered at
    // (1/3, 0), radius 1/3.
    expect(at(fill, IDENTITY_AFFINE, 0, 0)).toBeCloseTo(1 / 3, 12);
  });

  it('leaves clear what a focal point outside the circle never reaches', () => {
    // The circles from a focal point past the edge sweep a cone: behind
    // the focal point, away from the circle, nothing is painted.
    const fill = radial({ fx: 1.5, fy: 0 });
    const plane = gradientPlane(fill, IDENTITY_AFFINE);
    expect(plane).not.toBeNull();
    if (!plane) return;
    expect(planeAt(plane, 3, 0)).toBeNull();
    expect(planeAt(plane, 1, 0)).toBeCloseTo(1, 10);
    // Elsewhere the largest circle through the point, as a canvas
    // paints it: center 1.5 (1 − t), radius t. Through −1, t = 5 (and
    // not 1); through 0, t = 3 (and not 0.6).
    expect(planeAt(plane, -1, 0)).toBeCloseTo(5, 10);
    expect(planeAt(plane, 0, 0)).toBeCloseTo(3, 10);
  });

  it('keeps a flattened ellipse the canvas way: no thinner than 1e-3', () => {
    const fill = radial({ rx: 0, ry: 10 });
    const plane = gradientPlane(fill, IDENTITY_AFFINE);
    expect(plane).not.toBeNull();
    if (!plane) return;
    expect(planeAt(plane, 1e-3, 0)).toBeCloseTo(1, 9);
  });
});
