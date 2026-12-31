import {
  materialize,
  type PathData,
  type Rect,
  warpStyle,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  alignSteps,
  arrangeSteps,
  editStepProp,
  editStepProps,
  flipSteps,
  type PhotoDocument,
  placedBox,
  type Step,
  transformSteps,
  updateStepValues,
  warpStep,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/*
 * Photoshop's linked masks: a mask drawn over the whole picture goes with
 * its layer when the layer moves, scales, turns or mirrors.
 */

const BOX = { x: 0.1, y: 0.1, width: 0.2, height: 0.2, rotation: 0 };

/** A square path round `rect`, in 0–1 of the picture. */
const square = (rect: Rect): PathData => [
  {
    closed: true,
    points: [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ],
  },
];

/** A shape on a layer of its own in `BOX`, masked as `mask` says. */
function masked(
  mask: Record<string, unknown>,
  photo: PhotoDocument = EMPTY,
  placement = BOX,
) {
  return after(
    { ...photo, selection: { kind: 'output' } },
    addBoard(photo, {
      name: 'Shape',
      contents: [{ toolId: 'layer:shape', values: { placement, ...mask } }],
      others: [],
    }),
  );
}

const shapeOf = (photo: PhotoDocument) =>
  photo.steps.find((step) => step.toolId === 'layer:shape') as Step;

/** The props of the step's layer. */
function propsOf(step: Step) {
  const tool = getTool(step.toolId);
  if (!tool) throw new Error('no tool');
  return materialize(tool, step)[0].props;
}

const points = (path: unknown) =>
  (path as PathData).flatMap((sub) => sub.points.map((p) => [p.x, p.y]));

function expectClose(actual: number[][], expected: number[][]) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach(([x, y], i) => {
    expect(x).toBeCloseTo(expected[i][0], 5);
    expect(y).toBeCloseTo(expected[i][1], 5);
  });
}

const moved = (photo: PhotoDocument, ids: string[], by: [number, number]) =>
  transformSteps(photo, ids, {
    from: BOX,
    to: { ...BOX, x: BOX.x + by[0], y: BOX.y + by[1] },
  });

describe('linked masks', () => {
  it('a vector mask moves with its layer', () => {
    const photo = masked({ mask: 'path', maskPath: square(BOX) });
    const step = shapeOf(photo);
    const next = after(photo, moved(photo, [step.id], [0.5, 0.3]));
    expectClose(
      points(propsOf(shapeOf(next)).maskPath),
      points(square({ ...BOX, x: 0.6, y: 0.4 })),
    );
  });

  it('a frame, a gradient and brush strokes scale with it', () => {
    const photo = masked({
      mask: 'rect',
      maskArea: { x: 0.1, y: 0.1, width: 0.1, height: 0.1 },
    });
    const step = shapeOf(photo);
    // Twice as big, from its top left.
    const next = after(
      photo,
      transformSteps(photo, [step.id], {
        from: BOX,
        to: { ...BOX, width: 0.4, height: 0.4 },
      }),
    );
    const area = propsOf(shapeOf(next)).maskArea as Rect;
    expect(area.x).toBeCloseTo(0.1);
    expect(area.width).toBeCloseTo(0.2);

    const line = masked({
      mask: 'linear',
      maskLine: { x1: 0.2, y1: 0.1, x2: 0.2, y2: 0.3 },
    });
    const lined = after(line, moved(line, [shapeOf(line).id], [0.1, 0]));
    expect(propsOf(shapeOf(lined)).maskLine).toMatchObject({
      x1: 0.3,
      x2: 0.3,
    });

    const brush = masked({
      mask: 'brush',
      maskStrokes: [{ points: [0.15, 0.15, 0.25, 0.25], size: 2 }],
    });
    const grown = after(
      brush,
      transformSteps(brush, [shapeOf(brush).id], {
        from: BOX,
        to: { ...BOX, width: 0.4, height: 0.4 },
      }),
    );
    const [stroke] = propsOf(shapeOf(grown)).maskStrokes as {
      points: number[];
      size: number;
    }[];
    expectClose([stroke.points.slice(0, 2)], [[0.2, 0.2]]);
    expect(stroke.size).toBeCloseTo(4);
  });

  it('a frame turned with it becomes a vector mask of its shape', () => {
    const photo = masked({ mask: 'rect', maskArea: BOX });
    const step = shapeOf(photo);
    const next = after(
      photo,
      transformSteps(photo, [step.id], { from: BOX, to: BOX, rotation: 45 }),
    );
    const props = propsOf(shapeOf(next));
    expect(props.mask).toBe('path');
    // The corners turn about the middle: the top left goes to the top.
    const [[x, y]] = points(props.maskPath);
    expect(x).toBeCloseTo(0.2, 5);
    expect(y).toBeCloseTo(0.2 - 0.1 * Math.SQRT2, 5);
  });

  it('a whole layer moved takes its own mask too', () => {
    const photo = masked({});
    const groupId = shapeOf(photo).groupId as string;
    const board = photo.steps.find(
      (step) => step.groupId === groupId && step.toolId === 'layer:board',
    ) as Step;
    const tool = getTool(board.toolId);
    const withMask = after(
      photo,
      editStepProps(photo, board.id, [
        ['layer.mask', 'path'],
        ['layer.maskPath', square(BOX)],
      ]),
    );
    expect(tool).toBeTruthy();
    const next = after(withMask, moved(withMask, [groupId], [0.2, 0]));
    const own = next.steps.find((step) => step.id === board.id) as Step;
    expectClose(
      points(propsOf(own).maskPath),
      points(square({ ...BOX, x: 0.3 })),
    );
  });

  it('arranged, aligned or flipped, the mask goes along', () => {
    let photo = masked({ mask: 'path', maskPath: square(BOX) });
    photo = masked({}, photo, { ...BOX, x: 0.6 });
    const [first, second] = photo.steps
      .filter((step) => placedBox(step))
      .map((step) => step.id);
    const aligned = after(photo, alignSteps(photo, [first, second], 'right'));
    const box = placedBox(shapeOf(aligned))?.box;
    expect(box?.x).toBeCloseTo(0.6);
    expectClose(
      points(propsOf(shapeOf(aligned)).maskPath),
      points(square({ ...BOX, x: 0.6 })),
    );

    const arranged = after(
      photo,
      arrangeSteps(photo, [first, second], { kind: 'row' }, { gap: 0 }),
    );
    const there = placedBox(shapeOf(arranged))?.box ?? BOX;
    expect(there.x).not.toBeCloseTo(BOX.x);
    expectClose(
      points(propsOf(shapeOf(arranged)).maskPath),
      points(square(there)),
    );

    const flipped = after(photo, flipSteps(photo, [first], 'horizontal'));
    const mask = points(propsOf(shapeOf(flipped)).maskPath);
    // Mirrored in place: the same square, its points the other way round.
    expectClose(
      mask.sort(([a], [b]) => a - b),
      points(square(BOX)).sort(([a], [b]) => a - b),
    );
  });

  it('a box moved on its own moves the mask, unless the mask is set too', () => {
    const photo = masked({ mask: 'path', maskPath: square(BOX) });
    const step = shapeOf(photo);
    const path = placedBox(step)?.path as string;
    const next = after(
      photo,
      editStepProp(photo, step.id, path, { ...BOX, y: 0.5 }),
    );
    expectClose(
      points(propsOf(shapeOf(next)).maskPath),
      points(square({ ...BOX, y: 0.5 })),
    );

    const both = after(
      photo,
      editStepProps(photo, step.id, [
        [path, { ...BOX, y: 0.5 }],
        ['layer.maskPath', square(BOX)],
      ]),
    );
    expectClose(points(propsOf(shapeOf(both)).maskPath), points(square(BOX)));
  });

  it('the box given anew in the settings moves the mask too', () => {
    const photo = masked({ mask: 'path', maskPath: square(BOX) });
    const step = shapeOf(photo);
    const next = after(
      photo,
      updateStepValues(photo, step.id, {
        ...step.values,
        placement: { ...BOX, x: 0.4 },
      }),
    );
    expectClose(
      points(propsOf(shapeOf(next)).maskPath),
      points(square({ ...BOX, x: 0.4 })),
    );
    // A new mask given with it stays as given.
    const given = square({ ...BOX, width: 0.1 });
    const both = after(
      photo,
      updateStepValues(photo, step.id, {
        ...step.values,
        placement: { ...BOX, x: 0.4 },
        maskPath: given,
      }),
    );
    expectClose(points(propsOf(shapeOf(both)).maskPath), points(given));
  });

  it('a picture bent in its box leaves the mask where it is', () => {
    const photo = after(
      { ...EMPTY, selection: { kind: 'output' } },
      addBoard(EMPTY, {
        name: 'Picture',
        contents: [
          {
            toolId: 'layer:bitmap',
            values: {
              placement: BOX,
              asset: 'a',
              mask: 'path',
              maskPath: square(BOX),
            },
          },
        ],
        others: [],
      }),
    );
    const step = photo.steps.find(
      (each) => each.toolId === 'layer:bitmap',
    ) as Step;
    const next = after(
      photo,
      warpStep(photo, step.id, warpStyle('arc', 50), {
        width: 100,
        height: 100,
      }),
    );
    const bent = next.steps.find((each) => each.id === step.id) as Step;
    expectClose(points(propsOf(bent).maskPath), points(square(BOX)));
  });
});
