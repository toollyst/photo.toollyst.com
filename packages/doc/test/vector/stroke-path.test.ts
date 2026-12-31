import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { pathStrokes, strokePath } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 400, height: 200 };

describe('stroke path', () => {
  const line = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    },
  });

  it('draws the brush along the outline, on a new paint layer', () => {
    const edit = strokePath(
      line.photo,
      { ids: [line.id], color: '#ff0000', size: 2 },
      FRAME,
    );
    const made = after(line.photo, edit);
    const paint = made.steps.find((step) => step.id === edit?.result);
    expect(paint?.toolId).toBe('layer:paint');
    expect(edit?.label).toBe('Stroke path');
    const [stroke] = (paint?.values.strokes ?? []) as Stroke[];
    expect(stroke).toMatchObject({ color: '#ff0000', size: 2, erase: false });
    // Round the box, 100–300 by 50–150 px: back where it began.
    const xs = stroke.points.filter((_, i) => i % 2 === 0);
    const ys = stroke.points.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeCloseTo(0.25, 3);
    expect(Math.max(...xs)).toBeCloseTo(0.75, 3);
    expect(Math.min(...ys)).toBeCloseTo(0.25, 3);
    expect(Math.max(...ys)).toBeCloseTo(0.75, 3);
    expect(xs[0]).toBeCloseTo(xs[xs.length - 1], 6);
    // A quarter of a 4 px brush apart, 2 px at least: 600 px round.
    expect(xs.length).toBeGreaterThan(250);
  });

  it('fades in and out when it simulates pressure', () => {
    const [stroke] = pathStrokes(
      line.photo,
      { ids: [line.id], simulatePressure: true, size: 4 },
      FRAME,
    );
    const pressure = stroke.pressure ?? [];
    expect(pressure[0]).toBeCloseTo(0);
    expect(Math.max(...pressure)).toBeCloseTo(1, 2);
    expect(stroke.brush?.pressureSize).toBe(true);
  });

  it('adds to a paint layer given, and is nothing for no outline', () => {
    const first = strokePath(line.photo, { ids: [line.id] }, FRAME);
    const made = after(line.photo, first);
    const into = first?.result ?? '';
    const again = strokePath(made, { ids: [line.id], into }, FRAME);
    const twice = after(made, again);
    const paint = twice.steps.find((step) => step.id === into);
    expect(paint?.values.strokes).toHaveLength(2);
    expect(
      strokePath(made, { ids: [line.id], into: line.id }, FRAME),
    ).toBeNull();
    expect(strokePath(made, { ids: ['nothing'] }, FRAME)).toBeNull();
  });

  it('keeps a point every quarter brush along a long outline (was cut at 4000)', () => {
    const [stroke] = pathStrokes(
      line.photo,
      { ids: [line.id], size: 0.05 },
      { width: 40_000, height: 40_000 },
    );
    // 5 px apart, round 80,000 px.
    expect(stroke.points.length / 2).toBeGreaterThan(15_000);
  });
});
