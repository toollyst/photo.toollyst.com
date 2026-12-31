import { describe, expect, it } from 'vitest';

import {
  arcPath,
  dividers,
  gridPath,
  polarGridPath,
  spiralPath,
} from '../../../src/core/path/line-tools';
import { pathExtent } from '../../../src/core/path/vector-path';

describe('the arc segment', () => {
  it('leaves along X and arrives along Y, a quarter ellipse at 50', () => {
    const arc = arcPath({ x: 0, y: 0 }, { x: 100, y: 50 });
    const [from, to] = arc.points;
    // Bowed to the corner (100, 0): out along X, in along Y.
    expect(from.out?.y).toBe(0);
    expect(from.out?.x).toBeCloseTo(55.23, 1);
    expect(to.in?.x).toBe(100);
    expect(to.in?.y).toBeCloseTo(50 - 27.61, 1);
    expect(arc.closed).toBe(false);
  });

  it('bows the other way below 0, is straight at 0, and closes to its middle', () => {
    const inward = arcPath({ x: 0, y: 0 }, { x: 100, y: 50 }, { slope: -50 });
    expect(inward.points[0].out?.x).toBe(0);
    const straight = arcPath({ x: 0, y: 0 }, { x: 100, y: 50 }, { slope: 0 });
    expect(straight.points[0].out).toEqual({ x: 0, y: 0 });
    const slice = arcPath(
      { x: 0, y: 0 },
      { x: 100, y: 50 },
      { closed: true, alongY: true },
    );
    expect(slice.closed).toBe(true);
    // Along Y it bows to (0, 50) and turns about (100, 0).
    expect(slice.points[2]).toEqual({ x: 100, y: 0 });
  });
});

describe('the spiral', () => {
  it('winds in by its decay, each quarter turn smaller', () => {
    const spiral = spiralPath(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { decay: 50, segments: 4 },
    );
    expect(spiral.points).toHaveLength(5);
    // The first quarter turn ends 100 from the middle, above it.
    expect(spiral.points[1].x).toBeCloseTo(0, 6);
    expect(spiral.points[1].y).toBeCloseTo(-100, 6);
    // Each joint is smooth: in and out on one line through it.
    const joint = spiral.points[1];
    const into = {
      x: joint.x - (joint.in?.x ?? 0),
      y: joint.y - (joint.in?.y ?? 0),
    };
    const onward = {
      x: (joint.out?.x ?? 0) - joint.x,
      y: (joint.out?.y ?? 0) - joint.y,
    };
    expect(into.x * onward.y - into.y * onward.x).toBeCloseTo(0, 6);
    const box = pathExtent([spiral]);
    expect(box.width).toBeLessThanOrEqual(200);
  });

  it('turns the other way clockwise', () => {
    const spiral = spiralPath(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { clockwise: true, segments: 2 },
    );
    expect(spiral.points[1].y).toBeCloseTo(100, 6);
  });
});

describe('grids', () => {
  it('spaces dividers evenly, or bunched by a skew', () => {
    expect(dividers(3)).toEqual([0.25, 0.5, 0.75]);
    const bunched = dividers(3, 100);
    expect(bunched[0]).toBeLessThan(0.25);
    expect(dividers(3, -100)[2]).toBeGreaterThan(0.75);
  });

  it('a rectangular grid is a frame and its lines', () => {
    const grid = gridPath(
      { x: 0, y: 0, width: 100, height: 60 },
      { rows: 2, columns: 3 },
    );
    expect(grid).toHaveLength(1 + 2 + 3);
    expect(grid[0].closed).toBe(true);
    expect(grid[1].points.map((p) => p.y)).toEqual([20, 20]);
    expect(grid[3].points.map((p) => p.x)).toEqual([25, 25]);
  });

  it('a polar grid is an ellipse, rings inside and spokes out', () => {
    const grid = polarGridPath(
      { x: 0, y: 0, width: 200, height: 100 },
      { rings: 1, spokes: 4 },
    );
    expect(grid).toHaveLength(1 + 1 + 4);
    expect(grid[1].points[0]).toMatchObject({ x: 150, y: 50 });
    const ends = grid.slice(2).map((spoke) => spoke.points[1]);
    expect(ends[0].x).toBeCloseTo(200);
    expect(ends[1].y).toBeCloseTo(0);
    expect(ends[2].x).toBeCloseTo(0);
  });

  it('take as many dividers and spokes as asked, past Illustrator’s 999', () => {
    // RT-139: no cap (it was 200).
    const grid = gridPath(
      { x: 0, y: 0, width: 1000, height: 1000 },
      { rows: 999, columns: 1200 },
    );
    expect(grid).toHaveLength(1 + 999 + 1200);
    expect(grid[999].points[0].y).toBeCloseTo(999, 6);
    const polar = polarGridPath(
      { x: 0, y: 0, width: 100, height: 100 },
      { rings: 999, spokes: 500 },
    );
    expect(polar).toHaveLength(1 + 999 + 500);
    // Spokes split the turn evenly: the second a 500th of it round.
    const second = polar[1 + 999 + 1].points[1];
    const angle = -(Math.PI * 2) / 500;
    expect(second.x).toBeCloseTo(50 + 50 * Math.cos(angle), 6);
    expect(second.y).toBeCloseTo(50 + 50 * Math.sin(angle), 6);
  });
});
