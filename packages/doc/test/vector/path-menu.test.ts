import type { Paper, PathData } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  addAnchorPoints,
  averagePoints,
  cleanUp,
  divideBelowFlow,
  isFlowProblem,
  type PhotoDocument,
  pathStepOf,
  splitIntoGrid,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const PATH_TOOL = 'layer:path';
const FRAME = { width: 1000, height: 500 };
const WHOLE = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

const shape = (
  photo: PhotoDocument,
  values: Record<string, unknown> = {},
  placement = { x: 0.1, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
) =>
  layered(photo, 'layer:shape', {
    values: { shape: 'rect', fill: '#ff0000', placement, ...values },
  });

/** A path layer whose box is the whole picture: its points are the picture's 0–1. */
const pathLayer = (photo: PhotoDocument, path: PathData) =>
  layered(photo, PATH_TOOL, {
    values: {
      path,
      placement: WHOLE,
      fill: 'transparent',
      stroke: '#000000',
      strokeWidth: 0.5,
    },
  });

/** The layers drawn, boards left out. */
const drawn = (photo: PhotoDocument) =>
  photo.steps.filter((step) => step.toolId !== 'layer:board');

const line = (from: [number, number], to: [number, number]): PathData => [
  {
    closed: false,
    points: [
      { x: from[0], y: from[1] },
      { x: to[0], y: to[1] },
    ],
  },
];

/** A path layer's points on the picture, in pixels. */
function pixels(photo: PhotoDocument, id: string) {
  const found = pathStepOf(photo, id);
  if (!found) throw new Error('not a path');
  const { x, y, width, height } = found.placement;
  return found.path[0].points.map((p) => [
    Math.round((x + p.x * width) * FRAME.width),
    Math.round((y + p.y * height) * FRAME.height),
  ]);
}

describe('Add Anchor Points', () => {
  it('turns a rectangle into a path with a point in the middle of each side', () => {
    const one = shape(EMPTY);
    const edit = addAnchorPoints(one.photo, [one.id], FRAME);
    const done = after(one.photo, edit);
    const [id] = edit?.result ?? [];
    expect(drawn(done).map((step) => step.toolId)).toEqual([PATH_TOOL]);
    const points = pixels(done, id);
    expect(points).toHaveLength(8);
    expect(points).toContainEqual([200, 100]);
    expect(points).toContainEqual([300, 200]);
    expect(addAnchorPoints(done, ['nowhere'], FRAME)).toBeNull();
  });
});

describe('Average', () => {
  it('puts points of two paths at one height, each where it was across', () => {
    const first = pathLayer(EMPTY, line([0.1, 0.2], [0.4, 0.2]));
    const second = pathLayer(first.photo, line([0.6, 0.6], [0.9, 0.8]));
    const edit = averagePoints(
      second.photo,
      [
        { stepId: first.id, subpath: 0, point: 1 },
        { stepId: second.id, subpath: 0, point: 0 },
      ],
      'horizontal',
      FRAME,
    );
    const done = after(second.photo, edit);
    // 100 and 300 px down: both at 200, across as they were.
    expect(pixels(done, first.id)).toEqual([
      [100, 100],
      [400, 200],
    ]);
    expect(pixels(done, second.id)).toEqual([
      [600, 200],
      [900, 400],
    ]);
    const both = after(
      second.photo,
      averagePoints(
        second.photo,
        [
          { stepId: first.id, subpath: 0, point: 1 },
          { stepId: second.id, subpath: 0, point: 0 },
        ],
        'both',
        FRAME,
      ),
    );
    expect(pixels(both, first.id)[1]).toEqual([500, 200]);
    expect(
      averagePoints(
        second.photo,
        [{ stepId: first.id, subpath: 0, point: 0 }],
        'both',
        FRAME,
      ),
    ).toBeNull();
  });
});

describe('Split Into Grid', () => {
  it('fills the bounds with rows and columns of rectangles painted as it was', () => {
    const one = shape(EMPTY, { fill: '#00ff00' });
    const edit = splitIntoGrid(
      one.photo,
      [one.id],
      { rows: 2, columns: 2, gutter: 20, guides: true },
      FRAME,
    );
    const done = after(one.photo, edit);
    expect(edit?.result).toHaveLength(4);
    expect(drawn(done).map((step) => step.toolId)).toEqual(
      Array(4).fill(PATH_TOOL),
    );
    expect(drawn(done).every((step) => step.values.fill === '#00ff00')).toBe(
      true,
    );
    // 200 × 200 px less a 20 px gutter: cells of 90.
    const cells = (edit?.result ?? []).map((id) => pixels(done, id)[0]);
    expect(cells).toEqual([
      [100, 100],
      [210, 100],
      [100, 210],
      [210, 210],
    ]);
    const guides = done.layout?.guides ?? [];
    expect(guides.filter((guide) => guide.axis === 'x')).toHaveLength(4);
    expect(guides.filter((guide) => guide.axis === 'y')).toHaveLength(4);
  });

  it('makes as many rows and columns as asked (it stopped at 50)', () => {
    const one = shape(EMPTY);
    const edit = splitIntoGrid(
      one.photo,
      [one.id],
      { rows: 100, columns: 100 },
      FRAME,
    );
    expect(edit?.result).toHaveLength(10_000);
    // 200 px across in 100 columns: the last cell 2 px wide at 298.
    const done = after(one.photo, edit);
    const last = pixels(done, edit?.result.at(-1) ?? '');
    expect(last[0][0]).toBeCloseTo(298, 6);
    expect(last[0][1]).toBeCloseTo(298, 6);
  }, 30_000);
});

describe('Clean Up', () => {
  it('takes away stray points, unpainted shapes and empty text', () => {
    const stray = pathLayer(EMPTY, [
      { closed: false, points: [{ x: 0.5, y: 0.5 }] },
    ]);
    const kept = pathLayer(stray.photo, [
      ...line([0.1, 0.1], [0.2, 0.2]),
      { closed: false, points: [{ x: 0.7, y: 0.7 }] },
    ]);
    const bare = shape(kept.photo, { fill: 'transparent', strokeWidth: 0 });
    const empty = layered(bare.photo, 'layer:text', { values: { text: '  ' } });
    const red = shape(empty.photo);
    const edit = cleanUp(red.photo);
    const done = after(red.photo, edit);
    expect(drawn(done).map((step) => step.id)).toEqual([kept.id, red.id]);
    expect(pathStepOf(done, kept.id)?.path).toHaveLength(1);
    expect(cleanUp(done)).toBeNull();
    // Only what is asked for.
    expect(
      cleanUp(red.photo, { strayPoints: false, unpainted: false })?.result,
    ).toEqual([empty.id]);
  });
});

describe('Divide Objects Below', () => {
  it('cuts the shapes under it into the part inside and outside, and goes', async () => {
    const red = shape(EMPTY);
    const blue = shape(
      red.photo,
      { fill: '#0000ff' },
      { x: 0.6, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    );
    const cutter = shape(
      blue.photo,
      { shape: 'ellipse', fill: '#000000' },
      { x: 0.2, y: 0.1, width: 0.2, height: 0.3, rotation: 0 },
    );
    const flow = await divideBelowFlow(cutter.photo, cutter.id, {
      frame: FRAME,
      paper: async () => paper as unknown as Paper,
    });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(cutter.photo, []);
    const done = after(cutter.photo, edit);
    // The red one in two, the blue one apart as it was, the cutter gone.
    expect(edit?.result).toHaveLength(2);
    expect(drawn(done)).toHaveLength(3);
    expect(done.steps.some((step) => step.id === cutter.id)).toBe(false);
    expect(
      drawn(done).filter((step) => step.values.fill === '#ff0000'),
    ).toHaveLength(2);
    expect(done.steps.some((step) => step.id === blue.id)).toBe(true);
  });
});
