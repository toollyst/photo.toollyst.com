import type { Paper } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  type Flow,
  INSTANCE_TOOL,
  isFlowProblem,
  type PhotoDocument,
  partInFront,
  shapeBuilderFlow,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const PATH_TOOL = 'layer:path';
const FRAME = { width: 1000, height: 500 };
const ports = { frame: FRAME, paper: async () => paper as unknown as Paper };

const shape = (photo: PhotoDocument, fill: string, x: number) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill,
      placement: { x, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    },
  });

/** Red 0.1–0.3 wide, blue 0.2–0.4 over it (both at 0.2–0.3), green far off. */
function three() {
  const red = shape(EMPTY, '#ff0000', 0.1);
  const blue = shape(red.photo, '#0000ff', 0.2);
  const green = shape(blue.photo, '#00ff00', 0.7);
  return {
    photo: green.photo,
    red: red.id,
    blue: blue.id,
    green: green.id,
    ids: [red.id, blue.id, green.id],
  };
}
const [RED, BOTH, BLUE, GREEN] = [0.15, 0.25, 0.35, 0.8].map((x) => ({
  x,
  y: 0.4,
}));

async function built(
  photo: PhotoDocument,
  ids: string[],
  strokes: Parameters<typeof shapeBuilderFlow>[2],
) {
  const got: Flow<string[]> = await shapeBuilderFlow(
    photo,
    ids,
    strokes,
    ports,
  );
  if (isFlowProblem(got)) throw new Error(got.problem);
  const edit = got.make(photo, []);
  if (!edit) throw new Error('No edit.');
  const now = after(photo, edit);
  return {
    now,
    label: edit.label,
    result: edit.result,
    /** The shapes there are, bottom first: what of, its color, its box in px. */
    shapes: edit.result.map((id) => {
      const step = now.steps.find((each) => each.id === id);
      const box = step?.values.placement as Record<string, number>;
      return [
        step?.toolId,
        step?.values.fill,
        Math.round(box.x * 1000),
        Math.round(box.width * 1000),
      ];
    }),
  };
}

describe('Shape Builder', () => {
  it('joins what a line goes through, painted as the first, and leaves the others the shapes they are', async () => {
    const { photo, ids, green } = three();
    const { shapes, result, label, now } = await built(photo, ids, {
      merge: [[RED, BOTH]],
    });
    expect(label).toBe('Shape builder');
    expect(shapes).toEqual([
      [PATH_TOOL, '#ff0000', 100, 200],
      [PATH_TOOL, '#0000ff', 300, 100],
      ['layer:shape', '#00ff00', 700, 200],
    ]);
    expect(result[2]).toBe(green);
    // In the places of those they came from, each on its own layer.
    const layer = (id: string) =>
      now.steps.find((step) => step.id === id)?.groupId;
    expect(new Set(result.map(layer)).size).toBe(3);
  });

  it('takes away where it goes, a shape of which nothing is left with its layer', async () => {
    const { photo, ids } = three();
    const both = await built(photo, ids, { erase: [BOTH] });
    expect(both.shapes).toEqual([
      [PATH_TOOL, '#ff0000', 100, 100],
      [PATH_TOOL, '#0000ff', 300, 100],
      ['layer:shape', '#00ff00', 700, 200],
    ]);
    const { shapes, now } = await built(photo, ids, {
      erase: [BLUE, BOTH, GREEN],
    });
    expect(shapes).toEqual([[PATH_TOOL, '#ff0000', 100, 100]]);
    expect(Object.keys(now.groups)).toHaveLength(1);
  });

  it('a path built on goes on being the same layer', async () => {
    const { photo, ids } = three();
    const first = await built(photo, ids, { erase: [BOTH] });
    const [red] = first.result;
    const again = await built(first.now, first.result, {
      merge: [[BLUE, GREEN]],
    });
    expect(again.result).toContain(red);
    expect(again.shapes[0]).toEqual([PATH_TOOL, '#ff0000', 100, 100]);
  });

  it('needs two shapes, and somewhere one is', async () => {
    const { photo, ids } = three();
    expect(await shapeBuilderFlow(photo, ids.slice(0, 1), {}, ports)).toEqual({
      problem: 'too-few',
      count: 1,
    });
    expect(
      await shapeBuilderFlow(
        photo,
        ids,
        { erase: [{ x: 0.5, y: 0.9 }] },
        ports,
      ),
    ).toEqual({ problem: 'nothing' });
  });
});

describe('a part in front', () => {
  const around = [
    { x: 0.2, y: 0.1 },
    { x: 0.3, y: 0.1 },
    { x: 0.3, y: 0.7 },
  ];

  it('is a live copy on top, cut to what was drawn round', () => {
    const { photo, red } = three();
    const edit = partInFront(photo, red, around);
    const now = after(photo, edit);
    const top = now.steps.at(-1);
    expect(top).toMatchObject({
      id: edit?.result,
      toolId: INSTANCE_TOOL,
      values: {
        of: red,
        mask: 'path',
        maskPath: [{ closed: true, points: around }],
      },
    });
    // All there was is as it was, under it.
    expect(now.steps.slice(0, photo.steps.length)).toEqual(photo.steps);
  });

  it('is of a layer that is there, and of somewhere', () => {
    const { photo, red } = three();
    expect(partInFront(photo, 'gone', around)).toBeNull();
    expect(partInFront(photo, red, around.slice(0, 2))).toBeNull();
  });
});
