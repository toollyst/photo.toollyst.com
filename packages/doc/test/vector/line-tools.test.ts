import { describe, expect, it } from 'vitest';

import { drawLines, type PhotoDocument } from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 400, height: 200 };

const pathOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  return step?.values;
};

describe('the line tools', () => {
  it('draw an arc as a path layer, outlined', () => {
    const edit = drawLines(
      EMPTY,
      { tool: 'arc', from: { x: 0.1, y: 0.1 }, to: { x: 0.6, y: 0.9 } },
      FRAME,
    );
    const made = after(EMPTY, edit);
    const values = pathOf(made, edit?.result ?? '');
    expect(made.steps.find((s) => s.id === edit?.result)?.toolId).toBe(
      'layer:path',
    );
    expect(values).toMatchObject({
      fill: 'transparent',
      stroke: '#000000',
      // Its box: from 40, 20 to 240, 180 px, as 0–1 of the picture.
      placement: { x: 0.1, y: 0.1, width: 0.5, height: 0.8 },
    });
    expect(edit?.label).toBeTruthy();
  });

  it('draw a spiral, and grids with their lines', () => {
    const spiral = drawLines(
      EMPTY,
      {
        tool: 'spiral',
        center: { x: 0.5, y: 0.5 },
        start: { x: 0.7, y: 0.5 },
        segments: 6,
      },
      FRAME,
    );
    const made = after(EMPTY, spiral);
    const path = pathOf(made, spiral?.result ?? '')?.path as {
      points: unknown[];
    }[];
    expect(path[0].points).toHaveLength(7);

    const grid = drawLines(
      EMPTY,
      {
        tool: 'grid',
        box: { x: 0, y: 0, width: 1, height: 1 },
        rows: 3,
        columns: 4,
        fill: '#ffffff',
      },
      FRAME,
    );
    const lines = pathOf(after(EMPTY, grid), grid?.result ?? '')
      ?.path as unknown[];
    expect(lines).toHaveLength(1 + 3 + 4);

    const polar = drawLines(
      EMPTY,
      {
        tool: 'polar-grid',
        box: { x: 0.25, y: 0, width: 0.5, height: 1 },
        rings: 2,
        spokes: 6,
      },
      FRAME,
    );
    expect(
      pathOf(after(EMPTY, polar), polar?.result ?? '')?.path as unknown[],
    ).toHaveLength(1 + 2 + 6);
  });

  it('is nothing dragged no size', () => {
    expect(
      drawLines(
        EMPTY,
        { tool: 'arc', from: { x: 0.1, y: 0.1 }, to: { x: 0.1, y: 0.5 } },
        FRAME,
      ),
    ).toBeNull();
    expect(
      drawLines(
        EMPTY,
        { tool: 'grid', box: { x: 0, y: 0, width: 0, height: 1 } },
        FRAME,
      ),
    ).toBeNull();
  });
});
