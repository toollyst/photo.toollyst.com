import type { Paper, PathData } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  type Flow,
  isFlowProblem,
  knifeFlow,
  offsetFlow,
  outlineStrokeFlow,
  type PhotoDocument,
  pathfinderFlow,
  pathStepOf,
  shapeBuilderFlow,
  simplifyFlow,
  smoothFlow,
} from '../../src';
import { after, EMPTY, layered, tools } from '../fixtures';

const PATH_TOOL = 'layer:path';
const FRAME = { width: 1000, height: 500 };
const ports = {
  frame: FRAME,
  paper: async () => paper as unknown as Paper,
};

/** The edit a flow made of `photo`, settled. */
async function done<R>(flow: Promise<Flow<R>>, photo: PhotoDocument) {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  const edit = got.make(photo, []);
  return { photo: after(photo, edit), result: edit?.result as R };
}

const shape = (
  photo: PhotoDocument,
  values: Record<string, unknown>,
  x = 0.1,
) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
      ...values,
    },
  });

const stepOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);

const values = (photo: PhotoDocument, id: string) =>
  stepOf(photo, id)?.values ?? {};

describe('outline stroke', () => {
  it('puts the outline above a filled shape, in its color, the shape keeping its fill', async () => {
    const one = shape(EMPTY, { strokeWidth: 2, stroke: '#0000ff' });
    const made = await done(
      outlineStrokeFlow(one.photo, one.id, ports),
      one.photo,
    );
    expect(tools(made.photo)).toEqual([BOARD_TOOL, 'layer:shape', PATH_TOOL]);
    expect(values(made.photo, one.id).strokeWidth).toBe(0);
    expect(values(made.photo, made.result)).toMatchObject({
      fill: '#0000ff',
      fillStyle: 'solid',
      strokeWidth: 0,
    });
    // A ring: the outside and the hole.
    expect(pathStepOf(made.photo, made.result)?.path).toHaveLength(2);
    expect(made.photo.selection).toEqual({
      kind: 'step',
      stepId: made.result,
    });
  });

  it('takes a line’s place, arrowheads and all', async () => {
    const line = shape(EMPTY, {
      shape: 'line',
      strokeWidth: 1,
      stroke: '#00ff00',
      arrowEnd: 'triangle',
    });
    const made = await done(
      outlineStrokeFlow(line.photo, line.id, ports),
      line.photo,
    );
    expect(tools(made.photo)).toEqual([BOARD_TOOL, PATH_TOOL]);
    expect(values(made.photo, made.result).fill).toBe('#00ff00');
  });

  it('works only on an outline', async () => {
    const plain = shape(EMPTY, {});
    expect(await outlineStrokeFlow(plain.photo, plain.id, ports)).toEqual({
      problem: 'nothing',
    });
  });
});

describe('offset path', () => {
  it('grows the shape into a path right under it, painted as it is', async () => {
    const one = shape(EMPTY, {});
    const made = await done(
      offsetFlow(one.photo, one.id, { distance: 2, join: 'round' }, ports),
      one.photo,
    );
    expect(tools(made.photo)).toEqual([BOARD_TOOL, PATH_TOOL, 'layer:shape']);
    const grown = stepOf(made.photo, made.result);
    expect(grown?.values.fill).toBe('#ff0000');
    // 200 × 200 pixels, 10 more all round (2% of 500).
    expect(grown?.values.placement).toMatchObject({
      x: expect.closeTo(0.09, 4),
      width: expect.closeTo(0.22, 4),
      height: expect.closeTo(0.44, 4),
    });
  });

  it('says when nothing is left of a shrunk shape', async () => {
    const one = shape(EMPTY, {});
    expect(
      await offsetFlow(one.photo, one.id, { distance: -30 }, ports),
    ).toEqual({ problem: 'empty' });
  });
});

describe('simplify and smooth', () => {
  const MANY: PathData = [
    {
      closed: true,
      points: Array.from({ length: 48 }, (_, i) => ({
        x: 0.5 + 0.5 * Math.cos((i * Math.PI) / 24),
        y: 0.5 + 0.5 * Math.sin((i * Math.PI) / 24),
      })),
    },
  ];

  it('refits a path with fewer points in its box', async () => {
    const pen = layered(EMPTY, PATH_TOOL, { values: { path: MANY } });
    const made = await done(
      simplifyFlow(pen.photo, pen.id, { tolerance: 0.2 }, ports),
      pen.photo,
    );
    expect(made.result).toBe(pen.id);
    const path = pathStepOf(made.photo, pen.id)?.path ?? [];
    expect(path[0].points.length).toBeLessThan(12);
  });

  it('makes a shape a path smooth through its corners', async () => {
    const one = shape(EMPTY, { shape: 'polygon', points: 6 });
    const made = await done(smoothFlow(one.photo, one.id, ports), one.photo);
    expect(tools(made.photo)).toEqual([BOARD_TOOL, PATH_TOOL]);
    const [ring] = pathStepOf(made.photo, made.result)?.path ?? [];
    expect(ring.points).toHaveLength(6);
    expect(ring.points.every((point) => point.in && point.out)).toBe(true);
    // In the shape's box, painted as it was.
    expect(values(made.photo, made.result).fill).toBe('#ff0000');
  });
});

describe('the rest of the Pathfinder', () => {
  const two = () => {
    const red = shape(EMPTY, { strokeWidth: 1 }, 0.1);
    const blue = shape(red.photo, { fill: '#0000ff', strokeWidth: 1 }, 0.2);
    return { photo: blue.photo, ids: [red.id, blue.id] };
  };

  it('divides into faces on the bottom one’s layer, each in its color', async () => {
    const { photo, ids } = two();
    const made = await done(pathfinderFlow(photo, ids, 'divide', ports), photo);
    expect(made.result).toHaveLength(3);
    expect(made.result.map((id) => values(made.photo, id).fill)).toEqual([
      '#ff0000',
      '#0000ff',
      '#0000ff',
    ]);
    // The other shape's layer, left empty, went with it.
    expect(tools(made.photo)).toEqual([
      BOARD_TOOL,
      PATH_TOOL,
      PATH_TOOL,
      PATH_TOOL,
    ]);
  });

  it('trims without outlines, crops to the front one, takes the back from it', async () => {
    const { photo, ids } = two();
    const trimmed = await done(
      pathfinderFlow(photo, ids, 'trim', ports),
      photo,
    );
    expect(trimmed.result).toHaveLength(2);
    expect(values(trimmed.photo, trimmed.result[0]).strokeWidth).toBe(0);
    const cropped = await done(
      pathfinderFlow(photo, ids, 'crop', ports),
      photo,
    );
    expect(cropped.result).toHaveLength(1);
    expect(values(cropped.photo, cropped.result[0]).fill).toBe('#ff0000');
    const minus = await done(
      pathfinderFlow(photo, ids, 'minus_back', ports),
      photo,
    );
    expect(values(minus.photo, minus.result[0]).fill).toBe('#0000ff');
  });

  it('merges the same colors, and outlines faces in their colors', async () => {
    const red = shape(EMPTY, {}, 0.1);
    const again = shape(red.photo, {}, 0.2);
    const merged = await done(
      pathfinderFlow(again.photo, [red.id, again.id], 'merge', ports),
      again.photo,
    );
    expect(merged.result).toHaveLength(1);
    const outlined = await done(
      pathfinderFlow(again.photo, [red.id, again.id], 'outline', ports),
      again.photo,
    );
    expect(values(outlined.photo, outlined.result[0])).toMatchObject({
      fill: 'transparent',
      stroke: '#ff0000',
      strokeWidth: 0.1,
    });
  });

  it('takes two or more shapes', async () => {
    const one = shape(EMPTY, {});
    expect(await pathfinderFlow(one.photo, [one.id], 'divide', ports)).toEqual({
      problem: 'too-few',
      count: 1,
    });
  });
});

describe('Shape Builder', () => {
  // Red 0.1–0.3 wide, blue 0.2–0.4: overlapping 0.2–0.3.
  const two = () => {
    const red = shape(EMPTY, {}, 0.1);
    const blue = shape(red.photo, { fill: '#0000ff' }, 0.2);
    return { photo: blue.photo, ids: [red.id, blue.id] };
  };
  const RED = { x: 0.15, y: 0.4 };
  const BOTH = { x: 0.25, y: 0.4 };
  const BLUE = { x: 0.35, y: 0.4 };

  it('merges what a stroke crosses, in the first one’s paint, one undo', async () => {
    const { photo, ids } = two();
    const made = await done(
      shapeBuilderFlow(photo, ids, { merge: [[BOTH, RED]] }, ports),
      photo,
    );
    expect(made.result).toHaveLength(2);
    expect(made.result.map((id) => values(made.photo, id).fill)).toEqual([
      '#0000ff',
      '#0000ff',
    ]);
    const got = await shapeBuilderFlow(photo, ids, { merge: [[BOTH]] }, ports);
    if (isFlowProblem(got)) throw new Error(got.problem);
    expect(got.make(photo, [])?.label).toBe('Shape builder');
  });

  it('takes away the regions erased', async () => {
    const { photo, ids } = two();
    const made = await done(
      shapeBuilderFlow(photo, ids, { erase: [BOTH, BLUE] }, ports),
      photo,
    );
    expect(made.result).toHaveLength(1);
    expect(values(made.photo, made.result[0]).fill).toBe('#ff0000');
    expect(
      await shapeBuilderFlow(photo, ids, { erase: [RED, BOTH, BLUE] }, ports),
    ).toEqual({ problem: 'empty' });
  });
});

describe('the Knife', () => {
  it('cuts the shapes it goes through into pieces where each was, painted as it was', async () => {
    const red = shape(EMPTY, {}, 0.1);
    const blue = shape(red.photo, { fill: '#0000ff' }, 0.5);
    // Across the red one only, from above it to below it.
    const line = [
      { x: 0.2, y: 0.1 },
      { x: 0.2, y: 0.7 },
    ];
    const made = await done(
      knifeFlow(blue.photo, null, line, ports),
      blue.photo,
    );
    expect(made.result).toHaveLength(2);
    expect(stepOf(made.photo, red.id)).toBeUndefined();
    expect(stepOf(made.photo, blue.id)).toBeDefined();
    for (const id of made.result) {
      expect(values(made.photo, id)).toMatchObject({ fill: '#ff0000' });
    }
    // The pieces are where the red one was: below the blue one.
    const order = made.photo.steps.map((step) => step.id);
    expect(order.indexOf(made.result[1])).toBeLessThan(order.indexOf(blue.id));
    // Through nothing: nothing to cut.
    expect(
      await knifeFlow(
        blue.photo,
        null,
        [
          { x: 0.9, y: 0.1 },
          { x: 0.9, y: 0.7 },
        ],
        ports,
      ),
    ).toEqual({ problem: 'nothing' });
  });
});
