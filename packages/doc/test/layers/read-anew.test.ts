import { describe, expect, it } from 'vitest';
import { readAnew } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const placement = { x: 0.2, y: 0.4, width: 0.2, height: 0.2, rotation: 15 };

describe('a picture read from its changed file again', () => {
  const { photo, id } = layered(EMPTY, 'layer:bitmap', {
    values: { asset: 'old', placement, mask: 'ellipse', opacity: 70 },
  });
  const other = layered(photo, 'layer:bitmap', {
    values: { asset: 'else', placement },
  });
  const valuesOf = (now: typeof photo) =>
    now.steps.find((step) => step.id === id)?.values;

  it('stays where it is, as it is laid, while its shape is the same', () => {
    const edit = readAnew(
      other.photo,
      [
        {
          from: 'old',
          to: 'new',
          was: { width: 200, height: 100 },
          now: { width: 400, height: 200 },
        },
      ],
      FRAME,
    );
    expect(edit?.result).toEqual([id]);
    const now = after(other.photo, edit);
    expect(valuesOf(now)).toEqual({ ...valuesOf(photo), asset: 'new' });
    expect(now.steps.at(-1)).toBe(other.photo.steps.at(-1));
  });

  it('is as wide, and as tall as it is now, round the same middle', () => {
    const edit = readAnew(
      photo,
      [
        {
          from: 'old',
          to: 'new',
          was: { width: 200, height: 100 },
          now: { width: 200, height: 200 },
        },
      ],
      FRAME,
    );
    const box = valuesOf(after(photo, edit))?.placement;
    expect(box).toMatchObject({ x: 0.2, width: 0.2, rotation: 15 });
    expect((box as typeof placement).height).toBeCloseTo(0.4, 9);
    expect((box as typeof placement).y).toBeCloseTo(0.3, 9);
  });

  it('is nothing for a file no layer reads', () => {
    expect(
      readAnew(
        photo,
        [{ from: 'none', to: 'new', now: { width: 1, height: 1 } }],
        FRAME,
      ),
    ).toBeNull();
  });
});
