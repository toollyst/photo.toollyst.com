import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import { expandCanvas } from '../../src';
import { after, EMPTY, layered, tools } from '../fixtures';

const PHOTO = { width: 1000, height: 500 };

const valuesOfStep = (
  photo: ReturnType<typeof after>,
  toolId: string,
): Record<string, unknown> => {
  const step = photo.steps.find((each) => each.toolId === toolId);
  const tool = getTool(toolId);
  if (!step || !tool) throw new Error(`no ${toolId}`);
  return valuesOf(tool, step);
};

describe('content-aware expand', () => {
  it('grows the canvas clear and fills the new space from the picture, just above the photo', () => {
    const { photo: start } = layered(EMPTY, 'layer:shape', {});
    const photo = after(
      start,
      expandCanvas(start, PHOTO, { width: 1200, height: 500 }, []),
    );
    expect(tools(photo)).toEqual([
      'layer:canvas',
      'layer:inpaint',
      'layer:board',
      'layer:shape',
    ]);
    expect(valuesOfStep(photo, 'layer:canvas')).toMatchObject({
      width: 1200,
      height: 500,
      color: 'transparent',
    });
    // The mask is the new space: everything but the picture, pulled in 2%
    // of the short side (10 px) on the sides that grew, to its own edges
    // on the others.
    const fill = valuesOfStep(photo, 'layer:inpaint');
    expect(fill).toMatchObject({
      fill: 'texture',
      mask: 'rect',
      maskInvert: true,
      maskFeather: 1,
    });
    const rect = fill.maskArea as Record<string, number>;
    expect(rect.x).toBeCloseTo(110 / 1200);
    expect(rect.width).toBeCloseTo(980 / 1200);
    expect(rect.y).toBe(0);
    expect(rect.height).toBe(1);
  });

  it('fills by the model when asked, on one side at the anchor', () => {
    const photo = after(
      EMPTY,
      expandCanvas(
        EMPTY,
        PHOTO,
        { width: 1000, height: 700, anchor: 'top', fill: 'model' },
        [],
      ),
    );
    const fill = valuesOfStep(photo, 'layer:inpaint');
    expect(fill.fill).toBe('model');
    const rect = fill.maskArea as Record<string, number>;
    expect(rect).toMatchObject({ x: 0, y: 0, width: 1 });
    expect(rect.height).toBeCloseTo((500 - 14) / 700);
  });

  it('only changes the canvas when it shrinks, and nothing when it is that size', () => {
    const photo = after(
      EMPTY,
      expandCanvas(EMPTY, PHOTO, { width: 800, height: 500 }, []),
    );
    expect(tools(photo)).toEqual(['layer:canvas']);
    expect(
      expandCanvas(EMPTY, PHOTO, { width: 1000, height: 500 }, []),
    ).toBeNull();
  });
});
