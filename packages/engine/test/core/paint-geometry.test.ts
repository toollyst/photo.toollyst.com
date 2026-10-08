import { describe, expect, it } from 'vitest';

import {
  dashPattern,
  fillOf,
  gradientLine,
} from '../../src/core/paint-geometry';

const FILL = {
  fillStyle: 'solid',
  fill: '#ff0000',
  fillEnd: '#0000ff',
  fillAngle: 0,
};

describe('paint geometry', () => {
  it('runs a gradient far enough to reach the corners', () => {
    const across = gradientLine(100, 50, 0);
    expect(across.x1).toBeCloseTo(-50);
    expect(across.x2).toBeCloseTo(50);
    expect(across.y1).toBeCloseTo(0);
    const down = gradientLine(100, 50, 90);
    expect(down.y1).toBeCloseTo(-25);
    expect(down.y2).toBeCloseTo(25);
    // Corner to corner on the diagonal: the line's length is the projection of the box.
    const slant = gradientLine(100, 100, 45);
    expect(Math.hypot(slant.x2, slant.y2)).toBeCloseTo(50 * Math.SQRT2);
  });

  it('fills by the props', () => {
    expect(fillOf(FILL, 10, 10)).toEqual({ type: 'color', color: '#ff0000' });
    expect(fillOf({ ...FILL, fill: 'transparent' }, 10, 10)).toEqual({
      type: 'none',
    });
    expect(fillOf({ ...FILL, fillStyle: 'gradient' }, 10, 10)).toMatchObject({
      type: 'linear',
      from: '#ff0000',
      to: '#0000ff',
      x1: -5,
      x2: 5,
    });
    // Radial: from the middle out to the box's sides.
    expect(fillOf({ ...FILL, fillStyle: 'radial' }, 10, 4)).toEqual({
      type: 'radial',
      from: '#ff0000',
      to: '#0000ff',
      rx: 5,
      ry: 2,
    });
  });

  it('dashes and dots lines by their width', () => {
    expect(dashPattern('solid', 2)).toEqual({ dashes: null, round: false });
    expect(dashPattern('dashed', 2)).toEqual({ dashes: [6, 4], round: false });
    expect(dashPattern('dotted', 2)).toEqual({
      dashes: [0.001, 4],
      round: true,
    });
  });
});
