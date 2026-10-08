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
} from '../../src/core/affine';
import { placementAffine } from '../../src/core/placement';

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
