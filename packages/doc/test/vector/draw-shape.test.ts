import type { Placement } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { drawShape, type ShapeInput, shapeLines } from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 400, height: 200 };
const input = (more: Partial<ShapeInput>): ShapeInput => ({
  shape: 'rect',
  from: { x: 0.5, y: 0.75 },
  to: { x: 0.25, y: 0.25 },
  color: '#cc2200',
  filled: true,
  width: 1,
  ...more,
});
const drawn = (more: Partial<ShapeInput> = {}) => {
  const edit = drawShape(EMPTY, input(more), FRAME);
  if (!edit) throw new Error('nothing');
  const photo = after(EMPTY, edit);
  const step = photo.steps.find(({ id }) => id === edit.result);
  if (!step?.groupId) throw new Error('no layer');
  return { ...step, name: photo.groups[step.groupId].name };
};
const placed = (more: Partial<ShapeInput>) =>
  drawn(more).values.placement as Placement;
const extent = (more: Partial<ShapeInput>) => {
  const points = (shapeLines(input(more), FRAME) ?? []).flatMap(
    (s) => s.points,
  );
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return [xs, ys].map((of) => [Math.min(...of), Math.max(...of)]);
};

describe('a shape drawn by a drag', () => {
  it('is in the box between the two ends, whichever way it was dragged', () => {
    const { values, name } = drawn();
    expect(values).toMatchObject({
      shape: 'rect',
      fill: '#cc2200',
      placement: { x: 0.25, y: 0.25, width: 0.25, height: 0.5, rotation: 0 },
    });
    expect(name).toBe('Rectangle');
    expect(extent({})).toEqual([
      [100, 200],
      [50, 150],
    ]);
  });

  it('is outlined in its color where it isn’t filled', () => {
    expect(drawn({ filled: false }).values).toMatchObject({
      fill: 'transparent',
      stroke: '#cc2200',
      strokeWidth: 1,
    });
  });

  it('has its points and corners', () => {
    expect(
      drawn({ shape: 'star', points: 7, depth: 30, radius: 10 }).values,
    ).toMatchObject({ points: 7, depth: 30, radius: 10 });
  });

  it('lies between a line’s ends, turned as they do', () => {
    const line = {
      shape: 'line',
      from: { x: 0.25, y: 0.25 },
      to: { x: 0.5, y: 0.75 },
    } as const;
    // As far down as right, in the picture's pixels.
    expect(placed(line).rotation).toBeCloseTo(45, 6);
    const [across, down] = extent(line);
    expect(across[0]).toBeCloseTo(100, 6);
    expect(across[1]).toBeCloseTo(200, 6);
    expect(down[0]).toBeCloseTo(50, 6);
    expect(down[1]).toBeCloseTo(150, 6);
    expect(drawn(line).values).toMatchObject({ stroke: '#cc2200' });
  });

  it('points an arrow to where the hand ended', () => {
    const arrow = {
      shape: 'arrow',
      from: { x: 0.75, y: 0.5 },
      to: { x: 0.25, y: 0.5 },
    } as const;
    expect(Math.abs(placed(arrow).rotation)).toBe(180);
    const tip = (shapeLines(input(arrow), FRAME) ?? [])
      .flatMap((s) => s.points)
      .reduce((a, b) => (b.x < a.x ? b : a));
    expect(tip.x).toBeCloseTo(100, 6);
    expect(tip.y).toBeCloseTo(100, 6);
  });

  it('is nothing of no size', () => {
    const at = { x: 0.5, y: 0.5 };
    expect(drawShape(EMPTY, input({ from: at, to: at }), FRAME)).toBeNull();
    expect(
      drawShape(EMPTY, input({ shape: 'line', from: at, to: at }), FRAME),
    ).toBeNull();
  });
});
