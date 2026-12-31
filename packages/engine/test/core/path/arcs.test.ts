import { describe, expect, it } from 'vitest';

import { arcCubics, cornerArc } from '../../../src/core/path/arcs';

describe('arcs as cubic curves', () => {
  it('splits a turn into quarter turns that end on the ellipse', () => {
    const curves = arcCubics(10, 20, 4, 2, 0, Math.PI * 2);
    expect(curves).toHaveLength(4);
    const ends = curves.map(([, , , , x, y]) => [x, y]);
    expect(ends[0][0]).toBeCloseTo(10);
    expect(ends[0][1]).toBeCloseTo(22);
    expect(ends[3][0]).toBeCloseTo(14);
    expect(ends[3][1]).toBeCloseTo(20);
  });

  it('rounds a corner from the point before it, as canvas arcTo does', () => {
    const corner = cornerArc({ x: 0, y: 0 }, 10, 0, 10, 10, 2);
    expect(corner?.start).toEqual({ x: 8, y: 0 });
    const last = corner?.curves.at(-1);
    expect(last?.[4]).toBeCloseTo(10);
    expect(last?.[5]).toBeCloseTo(2);
  });

  it('is a straight line where canvas draws one', () => {
    expect(cornerArc({ x: 0, y: 0 }, 10, 0, 20, 0, 2)).toBeNull();
    expect(cornerArc({ x: 0, y: 0 }, 10, 0, 10, 10, 0)).toBeNull();
  });
});
