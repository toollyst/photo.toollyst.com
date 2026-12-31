import { describe, expect, it } from 'vitest';

import {
  arrowheads,
  customDashes,
  hasDots,
} from '../../../src/core/path/stroke-style';
import type { PathData } from '../../../src/core/path/vector-path';
import { strokeOf } from '../../../src/layers/stroke';

const LINE: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
  },
];

describe('dashes of one’s own', () => {
  it('keeps the pairs given, a dash of nothing a dot', () => {
    expect(customDashes([4, 2, 0, 0, 0, 0])).toEqual([4, 2]);
    expect(customDashes([4, 2, 0, 3, 1, 1])).toEqual([4, 2, 0.001, 3, 1, 1]);
    expect(hasDots(customDashes([0, 2]))).toBe(true);
  });

  it('is solid with no gaps, or nothing at all', () => {
    expect(customDashes([5, 0, 3, 0])).toBeNull();
    expect(customDashes([0, 0, 0, 0, 0, 0])).toBeNull();
  });
});

describe('a layer’s stroke', () => {
  const values = {
    stroke: '#112233',
    dash: 'custom',
    dash1: 2,
    gap1: 1,
    cap: 'butt',
    join: 'miter',
    miterLimit: 4,
    strokeAlign: 'inside',
  };

  it('says its ends, corners, limit, dashes and where it sits', () => {
    expect(strokeOf(values, 3, 200, { corners: true, closed: true })).toEqual({
      color: '#112233',
      width: 3,
      // % of the shorter side.
      dashes: [4, 2],
      join: 'miter',
      miterLimit: 4,
      align: 'inside',
    });
  });

  it('leaves out corners on a straight line, and the inside on an open one', () => {
    const stroke = strokeOf({ ...values, dash: 'solid' }, 3, 200, {
      corners: false,
      closed: false,
    });
    expect(stroke).toEqual({ color: '#112233', width: 3 });
  });

  it('draws dots round whatever the ends', () => {
    const dotted = strokeOf({ ...values, dash: 'dotted' }, 2, 200, {
      corners: true,
      closed: false,
    });
    expect(dotted.cap).toBe('round');
    expect(dotted.dashes).toEqual([0.001, 4]);
  });
});

describe('arrowheads', () => {
  it('puts a triangle past the end, pointing on', () => {
    const [head] = arrowheads(LINE, {
      start: 'none',
      end: 'triangle',
      width: 2,
    });
    expect(head.closed).toBe(true);
    expect(head.points).toEqual([
      { x: 106, y: 0 },
      { x: 100, y: 3 },
      { x: 100, y: -3 },
    ]);
  });

  it('points back at the start, and follows a curve’s handle', () => {
    const curved: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0, out: { x: 0, y: 50 } },
          { x: 100, y: 0 },
        ],
      },
    ];
    const [head] = arrowheads(curved, {
      start: 'triangle',
      end: 'none',
      width: 1,
      scale: 2,
    });
    // The curve leaves downwards, so the head points up, 6 long.
    expect(head.points[0].x).toBeCloseTo(0);
    expect(head.points[0].y).toBeCloseTo(-6);
  });

  it('makes each kind, and nothing on a closed path', () => {
    for (const kind of ['open', 'circle', 'square', 'bar'] as const) {
      const heads = arrowheads(LINE, { start: kind, end: kind, width: 1 });
      expect(heads).toHaveLength(2);
      expect(heads.every((head) => head.closed)).toBe(true);
    }
    const ring: PathData = [{ ...LINE[0], closed: true }];
    expect(
      arrowheads(ring, { start: 'triangle', end: 'triangle', width: 1 }),
    ).toEqual([]);
  });

  it('puts an open arrow’s inner corner on the end', () => {
    const [head] = arrowheads(LINE, { start: 'none', end: 'open', width: 1 });
    expect(head.points).toContainEqual({ x: 100, y: 0 });
    expect(Math.max(...head.points.map((point) => point.x))).toBeGreaterThan(
      100,
    );
  });
});
