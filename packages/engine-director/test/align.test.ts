import { describe, expect, it } from 'vitest';

import {
  addBoard,
  alignSteps,
  type Edit,
  type PhotoDocument,
  placedBox,
  settle,
} from '../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const after = <R>(photo: PhotoDocument, edit: Edit<R> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
};

/** A shape on a layer of its own, at x, y with the size given. */
function shape(photo: PhotoDocument, x: number, y: number, size = 0.1) {
  return after(
    { ...photo, selection: { kind: 'output' } },
    addBoard(photo, {
      name: 'Shape',
      contents: [
        {
          toolId: 'layer:shape',
          values: {
            placement: { x, y, width: size, height: size, rotation: 0 },
          },
        },
      ],
      others: [],
    }),
  );
}

const boxes = (photo: PhotoDocument) =>
  photo.steps.flatMap((step) => {
    const placed = placedBox(step);
    return placed ? [placed.box] : [];
  });

describe('alignSteps', () => {
  it('lines one item up to the canvas', () => {
    const photo = shape(EMPTY, 0.3, 0.4);
    const id = photo.steps.at(-1)?.id ?? '';
    const right = after(photo, alignSteps(photo, [id], 'right'));
    expect(boxes(right)[0]).toMatchObject({ x: 0.9, y: 0.4 });
    const middle = after(right, alignSteps(right, [id], 'middle'));
    expect(boxes(middle)[0]?.y).toBeCloseTo(0.45);
    // Already there: nothing to do.
    expect(alignSteps(middle, [id], 'middle')).toBeNull();
  });

  it('lines several up to the box around them, by their ids or their layers', () => {
    let photo = shape(EMPTY, 0.1, 0.1);
    photo = shape(photo, 0.5, 0.3, 0.2);
    const groups = Object.keys(photo.groups);
    const left = after(photo, alignSteps(photo, groups, 'left'));
    expect(boxes(left).map((box) => box.x)).toEqual([0.1, 0.1]);
    const bottom = after(left, alignSteps(left, groups, 'bottom'));
    expect(boxes(bottom).map((box) => box.y + box.height)).toEqual([0.5, 0.5]);
  });

  it('spaces three or more evenly between the outermost', () => {
    let photo = shape(EMPTY, 0, 0.1);
    photo = shape(photo, 0.2, 0.1);
    photo = shape(photo, 0.9, 0.1);
    const ids = Object.keys(photo.groups);
    expect(
      alignSteps(photo, ids.slice(0, 2), 'distribute-horizontal'),
    ).toBeNull();
    const spread = after(
      photo,
      alignSteps(photo, ids, 'distribute-horizontal'),
    );
    const xs = boxes(spread).map((box) => box.x);
    expect(xs[0]).toBeCloseTo(0);
    expect(xs[1]).toBeCloseTo(0.45);
    expect(xs[2]).toBeCloseTo(0.9);
  });

  it('leaves text in a fixed spot alone', () => {
    const photo = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Text',
        contents: [{ toolId: 'layer:text', values: { position: 'bottom' } }],
        others: [],
      }),
    );
    expect(alignSteps(photo, Object.keys(photo.groups), 'left')).toBeNull();
  });
});
