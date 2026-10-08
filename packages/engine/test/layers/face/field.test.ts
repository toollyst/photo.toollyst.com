import { describe, expect, it } from 'vitest';

import {
  type FaceShape,
  faceChange,
  faceField,
} from '../../../src/layers/face/field';
import {
  FACE_POINT_COUNT,
  faceBox,
  faceParts,
  facePoints,
} from '../../../src/layers/face/points';

const PLAIN: FaceShape = {
  width: 0,
  jawline: 0,
  chin: 0,
  forehead: 0,
  head: 0,
  eyeSize: 0,
  eyeDistance: 0,
  smile: 0,
  mouthWidth: 0,
};

const ellipse = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
  start = -Math.PI / 2,
) =>
  Array.from({ length: count }, (_, i) => {
    const t = start + (i / count) * Math.PI * 2;
    return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
  }).flat();

/** A drawn face in 0–1 of a square image: outline, two eyes, lips, nose. */
const FACE = [
  // Outline clockwise from the top: 36 points, the chin at 18.
  ...ellipse(0.5, 0.5, 0.15, 0.2, 36),
  ...ellipse(0.44, 0.44, 0.03, 0.012, 16, Math.PI),
  ...ellipse(0.56, 0.44, 0.03, 0.012, 16, 0),
  // Lips from the left corner round the bottom: 20 points, corners at 0 and 10.
  ...ellipse(0.5, 0.6, 0.05, 0.015, 20, Math.PI),
  0.5,
  0.52,
];

const at = (field: ReturnType<typeof faceField>, x: number, y: number) => {
  if (!field) throw new Error('no field');
  const i =
    Math.floor(y * field.height) * field.width + Math.floor(x * field.width);
  return { dx: field.dx[i], dy: field.dy[i] };
};

describe('face points', () => {
  it('keeps the outline, eyes, lips and nose of a found face', () => {
    const landmarks = Array.from({ length: 478 }, (_, i) => ({
      x: i / 478,
      y: 0.5,
    }));
    const points = facePoints(landmarks);
    expect(points).toHaveLength(FACE_POINT_COUNT * 2);
    // The first kept point is landmark 10, the top of the forehead.
    expect(points[0]).toBeCloseTo(10 / 478, 4);
  });

  it('reads them back as parts in pixels, and their box', () => {
    const parts = faceParts(FACE, 1000, 1000);
    expect(parts?.oval).toHaveLength(36);
    expect(parts?.oval[18].y).toBeCloseTo(700);
    expect(faceParts([1, 2], 10, 10)).toBeNull();
    expect(faceBox(FACE)).toEqual({ x: 0.35, y: 0.3, width: 0.3, height: 0.4 });
  });
});

describe('faceField', () => {
  it('moves nothing when every setting is 0', () => {
    expect(faceField(FACE, PLAIN, 1000, 1000)).toBeNull();
    expect(faceField([], { ...PLAIN, width: -30 }, 1000, 1000)).toBeNull();
  });

  it('pulls the cheeks in for a slimmer face, and leaves the rest', () => {
    const field = faceField(FACE, { ...PLAIN, width: -50 }, 1000, 1000);
    // Just inside the right cheek the picture is read from farther out...
    expect(at(field, 0.64, 0.55).dx).toBeGreaterThan(1);
    // ...and inside the left cheek from farther out on that side.
    expect(at(field, 0.36, 0.55).dx).toBeLessThan(-1);
    // The nose and the far corner do not move.
    expect(Math.abs(at(field, 0.5, 0.52).dx)).toBeLessThan(0.5);
    expect(at(field, 0.02, 0.02)).toEqual({ dx: 0, dy: 0 });
  });

  it('widens the face the other way', () => {
    const field = faceField(FACE, { ...PLAIN, width: 50 }, 1000, 1000);
    expect(at(field, 0.64, 0.55).dx).toBeLessThan(-1);
  });

  it('makes the eyes bigger by reading from nearer their middles', () => {
    const field = faceField(FACE, { ...PLAIN, eyeSize: 60 }, 1000, 1000);
    expect(at(field, 0.575, 0.44).dx).toBeLessThan(0);
    expect(at(field, 0.425, 0.44).dx).toBeGreaterThan(0);
  });

  it('bends the same in a preview and at full size', () => {
    const shape = { ...PLAIN, width: -40, eyeSize: 30, smile: 50 };
    const preview = faceField(FACE, shape, 2048, 1536);
    const full = faceField(FACE, shape, 4096, 3072);
    expect(preview?.width).toBe(full?.width);
    expect(preview?.touched).toEqual(full?.touched);
    const a = at(preview, 0.62, 0.6);
    const b = at(full, 0.62, 0.6);
    expect(a.dx).toBeCloseTo(b.dx, 4);
    expect(a.dy).toBeCloseTo(b.dy, 4);
  });

  it('tells how far the outline, eyes and mouth move, in % of the face width', () => {
    expect(faceChange(FACE, PLAIN, 1000, 1000)).toEqual({
      outline: 0,
      eyes: 0,
      mouth: 0,
    });
    const slim = faceChange(FACE, { ...PLAIN, width: -25 }, 1000, 1000);
    expect(slim.outline).toBeGreaterThan(1);
    expect(slim.outline).toBeLessThan(5);
    // A smile moves the mouth, visibly at "a little", not the outline.
    const smile = faceChange(FACE, { ...PLAIN, smile: 25 }, 1000, 1000);
    expect(smile.mouth).toBeGreaterThan(1);
    expect(smile.outline).toBeLessThan(0.5);
    expect(
      faceChange(FACE, { ...PLAIN, eyeSize: 20 }, 1000, 1000).eyes,
    ).toBeGreaterThan(0.5);
  });
});
