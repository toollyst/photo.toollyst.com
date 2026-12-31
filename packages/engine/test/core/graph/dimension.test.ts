import { describe, expect, it } from 'vitest';
import {
  type DimensionSettings,
  dimensionLayout,
  formatDimension,
} from '../../../src/core/graph/dimension';
import { pathExtent } from '../../../src/core/path/vector-path';

const settings = (
  more: Partial<DimensionSettings> = {},
): DimensionSettings => ({
  kind: 'linear',
  line: { x1: 100, y1: 200, x2: 400, y2: 200 },
  arm: { x1: 100, y1: 200, x2: 100, y2: 0 },
  offset: 50,
  direction: 'aligned',
  measure: 'radius',
  ends: 'arrow',
  endSize: 10,
  lineWidth: 2,
  extensions: true,
  fontPx: 20,
  textPosition: 'above',
  ...more,
});

describe('linear dimensions', () => {
  it('measures the two points, its line out to their left, its words above it', () => {
    const made = dimensionLayout(settings());
    expect(made.value).toBe(300);
    // Two extension lines and the dimension line; an arrowhead each end.
    expect(made.strokes).toHaveLength(3);
    expect(made.fills).toHaveLength(2);
    const line = made.strokes[2].points;
    // 50 px up from y 200, stopping inside the heads (half their length).
    expect(line[0]).toEqual({ x: 105, y: 150 });
    expect(line[1]).toEqual({ x: 395, y: 150 });
    // Tips at the points' feet.
    expect(made.fills[0].points[0]).toEqual({ x: 100, y: 150 });
    expect(made.label.angle).toBeCloseTo(0, 9);
    expect(made.label.x).toBe(250);
    expect(made.label.y).toBeLessThan(150);
    // Below 0 the line goes the other side.
    expect(
      dimensionLayout(settings({ offset: -50 })).strokes[2].points[0].y,
    ).toBe(250);
  });

  it('measures only across or down, its line past the outer point', () => {
    const slanted = { x1: 100, y1: 300, x2: 400, y2: 200 };
    const across = dimensionLayout(
      settings({ line: slanted, direction: 'horizontal' }),
    );
    expect(across.value).toBe(300);
    // Level with 50 px above the higher point (y 200).
    expect(across.strokes.at(-1)?.points[0].y).toBe(150);
    const down = dimensionLayout(
      settings({ line: slanted, direction: 'vertical', ends: 'none' }),
    );
    expect(down.value).toBe(100);
    expect(down.fills).toHaveLength(0);
  });

  it('keeps its words upright whichever way it was drawn', () => {
    const back = dimensionLayout(
      settings({ line: { x1: 400, y1: 200, x2: 100, y2: 200 } }),
    );
    expect(back.label.angle).toBeCloseTo(0, 9);
    const up = dimensionLayout(
      settings({ line: { x1: 100, y1: 400, x2: 100, y2: 100 } }),
    );
    expect(Math.abs(up.label.angle)).toBeCloseTo(Math.PI / 2, 9);
  });

  it('draws ticks, open arrows and dots', () => {
    expect(dimensionLayout(settings({ ends: 'tick' })).strokes).toHaveLength(5);
    expect(dimensionLayout(settings({ ends: 'open' })).strokes).toHaveLength(5);
    const dots = dimensionLayout(settings({ ends: 'dot', extensions: false }));
    expect(dots.fills).toHaveLength(2);
    expect(pathExtent([dots.fills[0]]).width).toBeCloseTo(5, 6);
  });
});

describe('angular and radial dimensions', () => {
  it('measures the angle between two edges, its arc round where they meet', () => {
    const made = dimensionLayout(settings({ kind: 'angular', offset: 80 }));
    expect(made.value).toBeCloseTo(90, 9);
    const arc = made.strokes.at(-1);
    if (!arc) throw new Error('no arc');
    for (const point of arc.points) {
      expect(Math.hypot(point.x - 100, point.y - 200)).toBeCloseTo(80, 6);
    }
    // Edges that meet away from where they were drawn.
    const apart = dimensionLayout(
      settings({
        kind: 'angular',
        line: { x1: 200, y1: 200, x2: 400, y2: 200 },
        arm: { x1: 100, y1: 100, x2: 100, y2: 0 },
      }),
    );
    expect(apart.value).toBeCloseTo(90, 9);
  });

  it('measures a radius or a diameter', () => {
    const line = { x1: 200, y1: 200, x2: 260, y2: 280 };
    expect(dimensionLayout(settings({ kind: 'radial', line })).value).toBe(100);
    const across = dimensionLayout(
      settings({ kind: 'radial', line, measure: 'diameter' }),
    );
    expect(across.value).toBe(200);
    expect(across.fills).toHaveLength(2);
  });
});

describe('what a dimension writes', () => {
  const format = {
    kind: 'linear' as const,
    unit: 'px' as const,
    ppi: 72,
    precision: 0,
    scale: 1,
    showUnit: true,
    prefix: '',
    suffix: '',
  };

  it('writes the length in its units, decimals and scale', () => {
    expect(formatDimension(300, format)).toBe('300 px');
    expect(formatDimension(144, { ...format, unit: 'in', precision: 2 })).toBe(
      '2.00 in',
    );
    expect(
      formatDimension(300, {
        ...format,
        unit: 'mm',
        ppi: 300,
        precision: 1,
        scale: 100,
        showUnit: false,
        prefix: '≈',
        suffix: ' wide',
      }),
    ).toBe('≈2540.0 wide');
    expect(formatDimension(90, { ...format, kind: 'angular' })).toBe('90°');
    expect(formatDimension(-0.2, format)).toBe('0 px');
  });
});
