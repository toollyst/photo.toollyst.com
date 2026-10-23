import {
  combinePaths,
  type Outline,
  type Paper,
  type PathOp,
  type TextOutline,
} from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  combineFlow,
  type Flow,
  intertwineFlow,
  isFlowProblem,
  type PhotoDocument,
  type Prepared,
  pathfinderFlow,
  simplifyFlow,
  toPathFlow,
  traceFlow,
} from '../src';
import { EMPTY, layered } from './fixtures';

/*
 * A flow reads the document, waits on the window (paper.js, a font's
 * files, the tracer: seconds the first time), then makes its edit of the
 * document as it is by then. When what it read changed meanwhile, the
 * edit it worked out is stale: it makes nothing, and says so (`still`).
 */

const FRAME = { width: 1000, height: 500 };

const LETTERS: TextOutline = {
  cx: 500,
  cy: 250,
  angle: 0,
  px: 40,
  background: null,
  path: [
    {
      closed: true,
      points: [
        { x: 480, y: 230 },
        { x: 520, y: 230 },
        { x: 520, y: 270 },
      ],
    },
  ],
};

const ports = {
  frame: FRAME,
  paper: async () => paper as unknown as Paper,
  combine: async (op: PathOp, outlines: Outline[]) =>
    combinePaths(paper as unknown as Paper, op, outlines),
  outlineText: async () => LETTERS,
  trace: async () =>
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="500"><path d="M10 10 H500 V400 H10 Z" fill="#ff0000"/></svg>',
};

const square = (photo: PhotoDocument, x: number) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    },
  });

async function preparedOf<R>(flow: Promise<Flow<R>>): Promise<Prepared<R>> {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  return got;
}

/** `photo` with step `id`'s values changed, as the person did meanwhile. */
const withValues = (
  photo: PhotoDocument,
  id: string,
  values: Record<string, unknown>,
): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) =>
    step.id === id ? { ...step, values: { ...step.values, ...values } } : step,
  ),
});

/** `photo` with step `id` changed otherwise (hidden, locked). */
const withStep = (
  photo: PhotoDocument,
  id: string,
  change: Record<string, unknown>,
): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) =>
    step.id === id ? { ...step, ...change } : step,
  ),
});

const withoutStep = (photo: PhotoDocument, id: string): PhotoDocument => ({
  ...photo,
  steps: photo.steps.filter((step) => step.id !== id),
});

/** `photo` cropped first: the picture the layers draw on is another. */
const cropped = (photo: PhotoDocument): PhotoDocument => {
  const crop = layered(photo, 'layer:crop', {
    values: { rect: { x: 0, y: 0, width: 0.5, height: 1 } },
  });
  return crop.photo;
};

describe('a flow’s edit of a document that changed meanwhile', () => {
  it('combine: the shapes as they were make the edit; moved, hidden, locked or gone, nothing', async () => {
    const one = square(EMPTY, 0.1);
    const two = square(one.photo, 0.2);
    const photo = two.photo;
    const flow = await preparedOf(
      combineFlow(photo, [one.id, two.id], 'unite', ports),
    );
    expect(flow.make(photo, [])).not.toBeNull();
    expect(flow.still?.(photo)).toBe(true);
    const moved = withValues(photo, two.id, {
      placement: { x: 0.6, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    });
    for (const now of [
      moved,
      withStep(photo, one.id, { enabled: false }),
      withStep(photo, two.id, { locked: true }),
      withoutStep(photo, two.id),
      cropped(photo),
    ]) {
      expect(flow.make(now, [])).toBeNull();
      expect(flow.still?.(now)).toBe(false);
    }
    // A layer it did not read changes: the edit is still good.
    const other = square(photo, 0.7);
    expect(flow.make(other.photo, [])).not.toBeNull();
  });

  it('text to a path: the letters of the text as it was, not of the text it is now', async () => {
    const text = layered(EMPTY, 'layer:text', {
      values: { text: 'Sale', font: 'g:Inter', position: 'free' },
    });
    const flow = await preparedOf(toPathFlow(text.photo, text.id, ports));
    expect(flow.make(text.photo, [])?.result).toBeTruthy();
    const sold = withValues(text.photo, text.id, { text: 'Sold' });
    expect(flow.make(sold, [])).toBeNull();
    expect(flow.still?.(sold)).toBe(false);
  });

  it('simplify: the points of the path as it was', async () => {
    const pen = layered(EMPTY, 'layer:path', {
      values: {
        path: [
          {
            closed: true,
            points: Array.from({ length: 48 }, (_, i) => ({
              x: 0.5 + 0.5 * Math.cos((i * Math.PI) / 24),
              y: 0.5 + 0.5 * Math.sin((i * Math.PI) / 24),
            })),
          },
        ],
      },
    });
    const flow = await preparedOf(
      simplifyFlow(pen.photo, pen.id, { tolerance: 0.2 }, ports),
    );
    expect(flow.make(pen.photo, [])?.result).toBe(pen.id);
    const redrawn = withValues(pen.photo, pen.id, {
      path: [
        {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      ],
    });
    expect(flow.make(redrawn, [])).toBeNull();
  });

  it('Pathfinder: the pieces of the shapes as they were', async () => {
    const one = square(EMPTY, 0.1);
    const two = square(one.photo, 0.2);
    const flow = await preparedOf(
      pathfinderFlow(two.photo, [one.id, two.id], 'divide', ports),
    );
    expect(flow.make(two.photo, [])).not.toBeNull();
    expect(
      flow.make(withValues(two.photo, one.id, { fill: '#0000ff' }), []),
    ).toBeNull();
  });

  it('Intertwine: the two shapes as they crossed', async () => {
    const one = square(EMPTY, 0.1);
    const two = square(one.photo, 0.2);
    const flow = await preparedOf(
      intertwineFlow(two.photo, { x: 0.25, y: 0.4 }, ports),
    );
    expect(flow.make(two.photo, [])).not.toBeNull();
    const moved = withValues(two.photo, one.id, {
      placement: { x: 0.6, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    });
    expect(flow.make(moved, [])).toBeNull();
  });

  it('Image Trace of one layer: that layer as it was; of what shows, any change but the frame’s is fine', async () => {
    const one = square(EMPTY, 0.1);
    const alone = await preparedOf(
      traceFlow(one.photo, { preset: 'logo', from: one.id }, ports),
    );
    expect(alone.make(one.photo, [])).not.toBeNull();
    expect(
      alone.make(withValues(one.photo, one.id, { fill: '#00ff00' }), []),
    ).toBeNull();
    const shown = await preparedOf(
      traceFlow(one.photo, { preset: 'logo' }, ports),
    );
    expect(
      shown.make(withValues(one.photo, one.id, { fill: '#00ff00' }), []),
    ).not.toBeNull();
    expect(shown.make(cropped(one.photo), [])).toBeNull();
  });
});
