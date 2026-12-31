import { describe, expect, it } from 'vitest';

import {
  type Symmetry,
  symmetricStrokes,
} from '../../../src/core/path/symmetry';
import type { Stroke } from '../../../src/core/types';

const stroke: Stroke = {
  erase: false,
  size: 2,
  points: [0.1, 0.25, 0.3, 0.25],
  brush: { angle: 30 },
};

const at = (symmetry: Partial<Symmetry>, width = 200, height = 100) =>
  symmetricStrokes(
    [stroke],
    {
      kind: 'none',
      x: 0.5,
      y: 0.5,
      angle: 0,
      segments: 6,
      size: 0.2,
      ...symmetry,
    },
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
      { kind: 'radial', x: 0.5, y: 0.5, angle: 0, segments: 4, size: 0.2 },
      100,
      100,
    )[0];
    expect(turned.brush).toEqual({ angle: 120 });
    const [, mirrored] = symmetricStrokes(
      [stroke],
      { kind: 'vertical', x: 0.5, y: 0.5, angle: 0, segments: 6, size: 0.2 },
      100,
      100,
    )[0];
    expect(mirrored.brush).toEqual({ angle: 150, flipY: true });
    // A tip that follows the line takes the mirrored line's way.
    const following = { ...stroke, brush: { angle: 30, follow: true } };
    const [, along] = symmetricStrokes(
      [following],
      { kind: 'vertical', x: 0.5, y: 0.5, angle: 0, segments: 6, size: 0.2 },
      100,
      100,
    )[0];
    expect(along.brush).toMatchObject({ angle: -30, flipY: true });
  });

  it('mirrors across a circle, a wave or a spiral: to the other side of the nearest point on it', () => {
    const across = (kind: Symmetry['kind'], points: number[], size = 0.2) =>
      symmetricStrokes(
        [{ ...stroke, points }],
        { kind, x: 0.5, y: 0.5, angle: 0, segments: 6, size },
        100,
        100,
      )[0];
    // A circle of radius 20 px: 10 and 15 px from the center go to 30 and 25.
    const [, circle] = across('circle', [0.6, 0.5, 0.65, 0.5]);
    circle.points.forEach((n, i) => {
      expect(n).toBeCloseTo([0.8, 0.5, 0.75, 0.5][i], 3);
    });
    // A wave 40 px long, 10 px high, down the middle (Vertical's, wavy):
    // its crest at (40, 60); 5 px left of it comes back 5 px right of it.
    const [, wave] = across('wavy', [0.35, 0.6, 0.36, 0.6], 0.4);
    wave.points.forEach((n, i) => {
      expect(n).toBeCloseTo([0.45, 0.6, 0.44, 0.6][i], 2);
    });
    // The tip mirrored along the wave's crest, which runs down.
    expect(wave.brush).toEqual({ angle: 150, flipY: true });
    // Parallel lines 20 px apart: into the band on each side.
    const [, ...sides] = across('parallel', [0.45, 0.25, 0.47, 0.25]);
    expect(
      sides.map((each) => each.points.map((n) => Math.round(n * 1000) / 1000)),
    ).toEqual([
      [0.35, 0.25, 0.33, 0.25],
      [0.75, 0.25, 0.73, 0.25],
    ]);
    // A spiral 20 px a turn: 22 px right of the center is 2 px past its
    // arm at 20, so about 2 px inside it.
    const [, spiral] = across('spiral', [0.72, 0.5, 0.72, 0.5]);
    expect(spiral.points[0]).toBeCloseTo(0.68, 2);
    expect(spiral.points[1]).toBeCloseTo(0.5, 1);
  });
});
