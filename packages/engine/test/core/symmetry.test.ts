import { describe, expect, it } from 'vitest';

import { type Symmetry, symmetricStrokes } from '../../src/core/symmetry';
import type { Stroke } from '../../src/core/types';

const stroke: Stroke = {
  erase: false,
  size: 2,
  points: [0.1, 0.25, 0.3, 0.25],
  brush: { angle: 30 },
};

const at = (symmetry: Partial<Symmetry>, width = 200, height = 100) =>
  symmetricStrokes(
    [stroke],
    { kind: 'none', x: 0.5, y: 0.5, angle: 0, segments: 6, ...symmetry },
    width,
    height,
  )[0].map((each) => each.points.map((n) => Math.round(n * 1000) / 1000));

describe('paint symmetry', () => {
  it('none is the stroke alone', () => {
    expect(at({})).toEqual([[0.1, 0.25, 0.3, 0.25]]);
  });

  it('mirrors across the vertical, the horizontal, both, or a diagonal', () => {
    expect(at({ kind: 'vertical' })[1]).toEqual([0.9, 0.25, 0.7, 0.25]);
    expect(at({ kind: 'horizontal' })[1]).toEqual([0.1, 0.75, 0.3, 0.75]);
    expect(at({ kind: 'dual' })).toEqual([
      [0.1, 0.25, 0.3, 0.25],
      [0.9, 0.25, 0.7, 0.25],
      [0.1, 0.75, 0.3, 0.75],
      [0.9, 0.75, 0.7, 0.75],
    ]);
    // On a square picture, across the line from bottom left to top right.
    expect(at({ kind: 'diagonal' }, 100, 100)[1]).toEqual([
      0.75, 0.9, 0.75, 0.7,
    ]);
    // A center off the middle, in pixels of a picture that is not square.
    expect(at({ kind: 'vertical', x: 0.25 })[1]).toEqual([
      0.4, 0.25, 0.2, 0.25,
    ]);
  });

  it('turns round the center, radial; mandala mirrors each segment too', () => {
    const radial = at({ kind: 'radial', segments: 4 }, 100, 100);
    expect(radial).toHaveLength(4);
    // A quarter turn clockwise: the left of the top half goes up the right.
    expect(radial[1]).toEqual([0.75, 0.1, 0.75, 0.3]);
    expect(at({ kind: 'mandala', segments: 4 }, 100, 100)).toHaveLength(8);
    // Segments stay 2–12.
    expect(at({ kind: 'radial', segments: 40 })).toHaveLength(12);
  });

  it('turns the tip with a turned copy and mirrors it with a mirrored one', () => {
    const [, turned] = symmetricStrokes(
      [stroke],
      { kind: 'radial', x: 0.5, y: 0.5, angle: 0, segments: 4 },
      100,
      100,
    )[0];
    expect(turned.brush).toEqual({ angle: 120 });
    const [, mirrored] = symmetricStrokes(
      [stroke],
      { kind: 'vertical', x: 0.5, y: 0.5, angle: 0, segments: 6 },
      100,
      100,
    )[0];
    expect(mirrored.brush).toEqual({ angle: 150, flipY: true });
    // A tip that follows the line takes the mirrored line's way.
    const following = { ...stroke, brush: { angle: 30, follow: true } };
    const [, along] = symmetricStrokes(
      [following],
      { kind: 'vertical', x: 0.5, y: 0.5, angle: 0, segments: 6 },
      100,
      100,
    )[0];
    expect(along.brush).toMatchObject({ angle: -30, flipY: true });
  });
});
