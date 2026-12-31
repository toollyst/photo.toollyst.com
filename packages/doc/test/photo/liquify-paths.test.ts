import { boxToImage, type Placement } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  liquifyPaths,
  type PhotoDocument,
  pathStepOf,
  settle,
} from '../../src';
import { EMPTY, layered, tools } from '../fixtures';

const FRAME = { width: 1000, height: 1000 };

/** A square shape over the middle of the picture, 0.3–0.7. */
const square = (photo: PhotoDocument) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
    },
  });

/** Where a path layer's points are in the picture (0–1). */
const pointsOf = (photo: PhotoDocument, id: string) => {
  const found = pathStepOf(photo, id);
  return (found?.path ?? []).flatMap((subpath) =>
    subpath.points.map((p) =>
      boxToImage(p, found?.placement as Placement, FRAME),
    ),
  );
};

describe('the Liquify tools on paths', () => {
  it('make a shape the brush reaches a path, and move it', () => {
    const { photo } = square(EMPTY);
    const edit = liquifyPaths(
      photo,
      {
        tool: 'warp',
        intensity: 100,
        points: [
          { x: 0.5, y: 0.3 },
          { x: 0.5, y: 0.2 },
        ],
        size: 16,
      },
      FRAME,
    );
    if (!edit) throw new Error('nothing');
    expect(edit.label).toBe('Liquify');
    const after = settle(photo, edit);
    expect(tools(after)).toContain('layer:path');
    expect(tools(after)).not.toContain('layer:shape');
    const [id] = edit.result;
    const top = Math.min(...pointsOf(after, id).map((p) => p.y));
    expect(top).toBeLessThan(0.26);
    // Its fill came along.
    const step = after.steps.find((each) => each.id === id);
    expect(step?.values.fill).toBe('#ff0000');
  });

  it('leaves the shapes the brush misses as they were', () => {
    const one = square(EMPTY);
    const two = layered(one.photo, 'layer:shape', {
      values: {
        shape: 'ellipse',
        placement: { x: 0, y: 0, width: 0.1, height: 0.1, rotation: 0 },
      },
    });
    const edit = liquifyPaths(
      two.photo,
      { tool: 'bloat', points: [{ x: 0.65, y: 0.5 }], size: 16 },
      FRAME,
    );
    if (!edit) throw new Error('nothing');
    expect(edit.result).toHaveLength(1);
    expect(edit.steps.find((step) => step.id === two.id)).toEqual(
      two.photo.steps.find((step) => step.id === two.id),
    );
  });

  it('is null when the brush reaches nothing, or only what is locked', () => {
    const { photo, id } = square(EMPTY);
    const far = {
      tool: 'pucker' as const,
      points: [{ x: 0.05, y: 0.95 }],
      size: 5,
    };
    expect(liquifyPaths(photo, far, FRAME)).toBeNull();
    const locked = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id ? { ...step, locked: true } : step,
      ),
    };
    expect(
      liquifyPaths(
        locked,
        { tool: 'twirl', points: [{ x: 0.7, y: 0.5 }], size: 16 },
        FRAME,
      ),
    ).toBeNull();
  });

  it('works on the layers named alone', () => {
    const one = square(EMPTY);
    const two = square(one.photo);
    const edit = liquifyPaths(
      two.photo,
      { tool: 'bloat', points: [{ x: 0.65, y: 0.5 }], size: 16, ids: [one.id] },
      FRAME,
    );
    if (!edit) throw new Error('nothing');
    expect(edit.result).toHaveLength(1);
    expect(edit.steps.find((step) => step.id === two.id)?.toolId).toBe(
      'layer:shape',
    );
  });
});
