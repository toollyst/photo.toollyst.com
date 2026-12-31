import { describe, expect, it } from 'vitest';

import {
  type Affine,
  affinePoint,
  affineScale,
  applyAffine,
  decomposeAffine,
  invertAffine,
  multiplyAffine,
  rotateAffine,
  scaleAffine,
  skewXAffine,
  translateAffine,
} from '../../../src/core/place/affine';
import {
  placementAffine,
  placementFromAffine,
  placementOutline,
} from '../../../src/core/place/placement';
import type { Placement } from '../../../src/core/types';

const close = (a: number[], b: number[]) => {
  a.forEach((value, i) => {
    expect(value).toBeCloseTo(b[i], 9);
  });
};

describe('affine maps', () => {
  it('puts the right one first', () => {
    // Scale, then move: the move is not scaled.
    const m = multiplyAffine(translateAffine(10, 0), scaleAffine(2));
    close(applyAffine(m, 1, 1), [12, 2]);
  });

  it('turns about a point', () => {
    const m = rotateAffine(90, 10, 10);
    close(applyAffine(m, 20, 10), [10, 20]);
    close(applyAffine(m, 10, 10), [10, 10]);
  });

  it('maps back through its inverse', () => {
    const m = multiplyAffine(
      multiplyAffine(translateAffine(5, -3), rotateAffine(30)),
      multiplyAffine(skewXAffine(20), scaleAffine(2, 0.5)),
    );
    const back = invertAffine(m) as Affine;
    const p = affinePoint(back, affinePoint(m, { x: 7, y: 11 }));
    close([p.x, p.y], [7, 11]);
    expect(invertAffine(scaleAffine(0, 1))).toBeNull();
  });

  it('reads a turn and its scales back, unless it slants or mirrors', () => {
    const m = multiplyAffine(rotateAffine(30), scaleAffine(2, 3));
    const parts = decomposeAffine(m);
    expect(parts?.rotation).toBeCloseTo(Math.PI / 6, 9);
    expect(parts?.sx).toBeCloseTo(2, 9);
    expect(parts?.sy).toBeCloseTo(3, 9);
    expect(affineScale(m)).toBeCloseTo(Math.sqrt(6), 9);
    expect(decomposeAffine(skewXAffine(10))).toBeNull();
    expect(decomposeAffine(scaleAffine(-1, 1))).toBeNull();
  });

  it('is the map a box draws through', () => {
    // A box turned 90° about its middle: its 0–1 corner (1, 0) lands at the bottom right.
    const box = { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 90 };
    const m = placementAffine(box, { width: 100, height: 100 });
    close(applyAffine(m, 1, 0), [75, 75]);
  });
});

/*
 * RT-50, RT-108: a box's affine map read back as a box, so every edit
 * that moves, scales or turns boxes composes maps and decomposes once:
 * the turn, the sides and a slant along x (a scale more one way than the
 * other of a turned box is a slant), mirrored as the box was.
 */
describe('placementFromAffine', () => {
  const image = { width: 400, height: 250 };

  for (const box of [
    { x: 0.1, y: 0.2, width: 0.3, height: 0.4, rotation: 0 },
    { x: 0.1, y: 0.2, width: 0.3, height: 0.4, rotation: 37.5 },
    { x: 0.5, y: 0.1, width: 0.2, height: 0.6, rotation: -120, skewX: 25 },
    { x: 0.3, y: 0.3, width: 0.25, height: 0.2, rotation: 10, flipX: true },
    { x: 0.3, y: 0.3, width: 0.25, height: 0.2, rotation: 170, flipY: true },
    {
      x: 0.2,
      y: 0.4,
      width: 0.4,
      height: 0.3,
      rotation: 60,
      skewX: -15,
      flipX: true,
      flipY: true,
    },
  ] as Placement[]) {
    it(`reads back ${JSON.stringify(box)}`, () => {
      const back = placementFromAffine(placementAffine(box, image), image, box);
      expect(back).not.toBeNull();
      close(
        placementAffine(back as Placement, image),
        placementAffine(box, image),
      );
      for (const key of ['x', 'y', 'width', 'height', 'rotation'] as const) {
        expect((back as Placement)[key]).toBeCloseTo(box[key], 9);
      }
      expect((back as Placement).skewX ?? 0).toBeCloseTo(box.skewX ?? 0, 9);
      expect(!!(back as Placement).flipX).toBe(!!box.flipX);
      expect(!!(back as Placement).flipY).toBe(!!box.flipY);
    });
  }

  it('makes a turned square scaled one way a slanted box, its area doubled', () => {
    const square = { width: 100, height: 100 };
    const box = { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 45 };
    const stretch = scaleAffine(2, 1);
    const back = placementFromAffine(
      multiplyAffine(stretch, placementAffine(box, square)),
      square,
      box,
    ) as Placement;
    const want = placementOutline(box, square).map(([x, y]) =>
      applyAffine(stretch, x, y),
    );
    placementOutline(back, square).forEach((corner, i) => {
      close(corner, want[i]);
    });
    const area = (points: [number, number][]) =>
      Math.abs(
        points.reduce((sum, [x, y], i) => {
          const [nx, ny] = points[(i + 1) % points.length];
          return sum + x * ny - nx * y;
        }, 0),
      ) / 2;
    expect(area(placementOutline(back, square))).toBeCloseTo(
      2 * area(placementOutline(box, square)),
      6,
    );
    // Not the 1.58 × 1.58 square scaling each side by hypot gives.
    expect(back.skewX).not.toBeCloseTo(0);
  });

  it('keeps the perspective and warp of the box it was', () => {
    const box = {
      x: 0.1,
      y: 0.1,
      width: 0.5,
      height: 0.5,
      rotation: 0,
      corners: [0, 0, 1, 0.1, 0.9, 1, 0, 0.9],
    };
    const back = placementFromAffine(
      multiplyAffine(translateAffine(40, 0), placementAffine(box, image)),
      image,
      box,
    );
    expect(back?.corners).toEqual(box.corners);
    expect(back?.x).toBeCloseTo(0.2, 9);
  });

  it('is null for a map that flattens the box', () => {
    const box = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };
    expect(placementFromAffine(scaleAffine(1, 0), image, box)).toBeNull();
  });
});
