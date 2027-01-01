import { describe, expect, it } from 'vitest';

import { blendProblem, blendSteps, blendValue, type Step } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 1000 };
const box = (x: number, y: number, w: number) => ({
  x,
  y,
  width: w,
  height: w,
  rotation: 0,
});

describe('blendValue', () => {
  it('eases numbers, colors, boxes and paths of one shape', () => {
    expect(blendValue(0, 10, 0.25)).toBe(2.5);
    expect(blendValue('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(blendValue(box(0, 0, 0.2), box(0.4, 0.4, 0.2), 0.5)).toEqual(
      box(0.2, 0.2, 0.2),
    );
    const square = (n: number) => [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: n, y: 0 },
          { x: n, y: n },
        ],
      },
    ];
    expect(blendValue(square(1), square(3), 0.5)).toEqual([
      {
        closed: true,
        points: [
          { x: 0, y: 0, in: null, out: null },
          { x: 2, y: 0, in: null, out: null },
          { x: 2, y: 2, in: null, out: null },
        ],
      },
    ]);
    // Words and kinds don't ease: the first half is a's.
    expect(blendValue('a', 'b', 0.4)).toBe('a');
    expect(blendValue('a', 'b', 0.6)).toBe('b');
  });
});

describe('what blends with what', () => {
  const step = (toolId: string, values = {}): Step => ({
    id: toolId,
    toolId,
    values: { placement: box(0, 0, 0.2), ...values },
    enabled: true,
  });
  const star = step('layer:shape', { shape: 'star' });
  const circle = step('layer:shape', { shape: 'ellipse' });

  it('any two outlines do, letters only with letters, and a photo’s setting with nothing', () => {
    expect(blendProblem(star, circle, FRAME)).toBeNull();
    const text = step('layer:text', { text: 'Hi' });
    expect(blendProblem(star, text, FRAME)).toBe('text');
    expect(blendProblem(text, { ...text, id: 'b' }, FRAME)).toBeNull();
    expect(blendProblem(star, step('layer:adjust'), FRAME)).toBe('outline');
  });
});

describe('blendSteps', () => {
  it('puts steps between two shapes just above the first, on its layer', () => {
    const one = layered(EMPTY, 'layer:shape', {
      values: { shape: 'ellipse', fill: '#ff0000', placement: box(0, 0, 0.1) },
    });
    const two = layered(one.photo, 'layer:shape', {
      values: {
        shape: 'ellipse',
        fill: '#0000ff',
        placement: box(0.8, 0.8, 0.2),
      },
    });
    const edit = blendSteps(two.photo, {
      from: one.id,
      to: two.id,
      count: 3,
      frame: FRAME,
    });
    expect(edit?.result).toHaveLength(3);
    const blended = after(two.photo, edit);
    const at = blended.steps.findIndex((step) => step.id === one.id);
    const middle = blended.steps[at + 2];
    expect(middle.id).toBe(edit?.result[1]);
    expect(middle.groupId).toBe(
      blended.steps.find((step) => step.id === one.id)?.groupId,
    );
    expect(middle.values).toMatchObject({
      shape: 'ellipse',
      fill: '#800080',
      placement: box(0.4, 0.4, 0.15),
    });
  });

  it('blends a rectangle and a triangle as paths when their points line up, else not', () => {
    const rect = layered(EMPTY, 'layer:shape', {
      values: { shape: 'rect', placement: box(0, 0, 0.2) },
    });
    const square = layered(rect.photo, 'layer:shape', {
      values: { shape: 'polygon', points: 4, placement: box(0.5, 0.5, 0.2) },
    });
    const paths = blendSteps(square.photo, {
      from: rect.id,
      to: square.id,
      count: 1,
      frame: FRAME,
    });
    const made = after(square.photo, paths).steps.find(
      (step) => step.id === paths?.result[0],
    );
    expect(made?.toolId).toBe('layer:path');
    const text = layered(square.photo, 'layer:text');
    expect(
      blendSteps(text.photo, {
        from: rect.id,
        to: text.id,
        count: 2,
        frame: FRAME,
      }),
    ).toBeNull();
  });
});
