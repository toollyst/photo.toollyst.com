import type { Area, Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { type PhotoDocument, paintPattern, toggleLock } from '../../src';
import { add, after, EMPTY } from '../fixtures';

const DOTS = {
  fillPattern: 'dots',
  fill: '#aa0000',
  fillPatternSize: 8,
  fillPatternBackground: 'transparent',
};
const stroke = (y: number, erase = false): Stroke => ({
  erase,
  size: 10,
  points: [0.2, y, 0.8, y],
});
const LEFT: Area = {
  parts: [
    {
      op: 'add',
      shape: { kind: 'rect', rect: { x: 0, y: 0, width: 0.5, height: 1 } },
    },
  ],
  feather: 0,
  invert: false,
};

const paint = (
  photo: PhotoDocument,
  strokes: Stroke[],
  more: Partial<Parameters<typeof paintPattern>[1]> = {},
) => {
  const edit = paintPattern(photo, { pattern: DOTS, strokes, ...more }, []);
  return edit && { edit, photo: after(photo, edit) };
};
/** The layers of a pattern. */
const painted = ({ steps }: PhotoDocument) =>
  steps.filter(({ toolId }) => toolId === 'layer:shape');
const must = <T>(made: T | null): T => {
  if (!made) throw new Error('Nothing was painted.');
  return made;
};

describe('painting a pattern', () => {
  it('fills the whole picture and shows where it is painted, more strokes on the same layer', () => {
    const one = must(paint(EMPTY, [stroke(0.3)]));
    const two = must(paint(one.photo, [stroke(0.6)]));
    expect(two.edit.result).toBe(one.edit.result);
    expect(painted(two.photo)).toHaveLength(1);
    expect(painted(two.photo)[0]).toMatchObject({
      toolId: 'layer:shape',
      values: {
        ...DOTS,
        fillStyle: 'pattern',
        placement: { x: 0, y: 0, width: 1, height: 1 },
        mask: 'brush',
        maskFeather: 0,
      },
    });
    expect(painted(two.photo)[0].values.maskStrokes).toHaveLength(2);
  });

  it('is a new layer for another pattern, in another selection, from another place, or past a layer that is locked', () => {
    const { photo, edit } = must(paint(EMPTY, [stroke(0.3)]));
    const layers = (now: { photo: PhotoDocument } | null) =>
      painted(must(now).photo).length;
    expect(
      layers(
        paint(photo, [stroke(0.6)], {
          pattern: { ...DOTS, fillPatternSize: 9 },
        }),
      ),
    ).toBe(2);
    expect(layers(paint(photo, [stroke(0.6)], { within: LEFT }))).toBe(2);
    const origin = { x: -0.02, y: -0.01 };
    const apart = must(paint(photo, [stroke(0.6)], { origin }));
    expect(apart.photo.steps.at(-1)?.values.placement).toMatchObject({
      x: -0.02,
      y: -0.01,
      width: 1.02,
      height: 1.01,
    });
    expect(layers(paint(apart.photo, [stroke(0.7)], { origin }))).toBe(3);
    const locked = after(photo, toggleLock(photo, { stepId: edit.result }));
    expect(layers(paint(locked, [stroke(0.6)]))).toBe(2);
    expect(layers(paint(add(photo, 'layer:text'), [stroke(0.6)]))).toBe(2);
  });

  it('keeps strokes inside what is selected, more of them too', () => {
    const one = must(paint(EMPTY, [stroke(0.3)], { within: LEFT }));
    const two = must(paint(one.photo, [stroke(0.6)], { within: LEFT }));
    expect(painted(two.photo)).toHaveLength(1);
    expect(painted(two.photo)[0].values).toMatchObject({
      mask: 'area',
      maskSelection: {
        parts: [
          { shape: { kind: 'paint', strokes: [stroke(0.3), stroke(0.6)] } },
          { op: 'intersect', shape: { kind: 'area' } },
        ],
      },
    });
  });

  it('takes back what was painted, whatever pattern is in hand, and nothing when there is none', () => {
    expect(paint(EMPTY, [stroke(0.3, true)])).toBeNull();
    const { photo } = must(paint(EMPTY, [stroke(0.3)], { within: LEFT }));
    const back = must(
      paint(photo, [stroke(0.3, true)], { pattern: { fillPattern: 'grid' } }),
    );
    expect(painted(back.photo)).toHaveLength(1);
    expect(painted(back.photo)[0].values.fillPattern).toBe('dots');
    expect(back.edit.label).toBe('Erase pattern');
  });
});
