import type { Artboard } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type Element,
  elementOf,
  isFlowProblem,
  type PhotoDocument,
  pasteElement,
  pasteInAreaFlow,
  pasteOnPages,
  setArtboards,
  settle,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});
const ports = {
  frame: FRAME,
  combine: async () => [],
  maskAsset: async () => null,
} as unknown as Parameters<typeof pasteInAreaFlow>[2];

/** A rectangle, and it copied. */
function copied(placement = box(0.1, 0.1, 0.1, 0.2)) {
  const { photo, id } = layered(EMPTY, 'layer:shape', {
    values: { shape: 'rect', placement },
  });
  const element = elementOf(photo, [id], 'Box', FRAME, { asIs: true });
  if ('problem' in element) throw new Error(element.problem);
  return { photo, id, element };
}
const shapes = (photo: PhotoDocument) =>
  photo.steps.filter(({ toolId }) => toolId === 'layer:shape');
const placeOf = (photo: PhotoDocument, at: number) =>
  shapes(photo)[at].values.placement as ReturnType<typeof box>;

describe('what is copied, pasted elsewhere than over what is selected', () => {
  it('goes right under it', () => {
    const { photo, element } = copied();
    const over = layered(photo, 'layer:text', { values: { text: 'Over' } });
    const on = {
      ...over.photo,
      selection: { kind: 'step', stepId: over.id } as const,
    };
    const pasted = after(
      on,
      pasteElement(on, element, FRAME, { whole: false, under: true }),
    );
    const kinds = pasted.steps
      .map(({ toolId }) => toolId)
      .filter((kind) => kind !== 'layer:board');
    expect(kinds).toEqual(['layer:shape', 'layer:shape', 'layer:text']);
  });

  const inArea = async (
    element: Element,
    rect: { x: number; y: number; width: number; height: number },
    outside = false,
  ) => {
    const photo: PhotoDocument = {
      ...EMPTY,
      area: {
        parts: [{ op: 'add', shape: { kind: 'rect', rect } }],
        feather: 0,
        invert: false,
      },
    };
    const flow = await pasteInAreaFlow(photo, element, ports, {
      whole: false,
      outside,
      name: 'In the selection',
    });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    if (!edit) throw new Error('nothing made');
    return { now: settle(photo, edit), edit };
  };

  it('goes in the selection on a layer masked by it, selected itself', async () => {
    const { element } = copied();
    const { now, edit } = await inArea(element, {
      x: 0.05,
      y: 0.05,
      width: 0.1,
      height: 0.5,
    });
    const [board, shape] = now.steps;
    expect(board.toolId).toBe('layer:board');
    expect(board.values.mask).toBe('rect');
    expect(shape.groupId).toBe(board.groupId);
    expect(edit.selection).toEqual({ kind: 'step', stepId: shape.id });
    // Where it was: part of it shows there.
    expect(placeOf(now, 0).x).toBeCloseTo(0.1, 9);
  });

  it('goes to the middle of a selection it would not show in', async () => {
    const { element } = copied();
    const { now } = await inArea(element, {
      x: 0.6,
      y: 0.6,
      width: 0.3,
      height: 0.3,
    });
    expect(placeOf(now, 0)).toMatchObject({
      x: expect.closeTo(0.7, 9),
      y: expect.closeTo(0.65, 9),
    });
  });

  it('goes round it, the selection cut out of it', async () => {
    const { element } = copied();
    const { now } = await inArea(
      element,
      { x: 0.1, y: 0.1, width: 0.05, height: 0.05 },
      true,
    );
    expect(now.steps[0].values).toMatchObject({
      mask: 'rect',
      maskInvert: true,
    });
    expect(placeOf(now, 0).x).toBeCloseTo(0.1, 9);
  });

  const paged = (photo: PhotoDocument, rects: number[][]) =>
    after(
      photo,
      setArtboards(
        photo,
        rects.map(([x, y, width, height], i): Artboard => {
          return { name: `Page ${i}`, x, y, width, height };
        }),
      ),
    );

  it('goes on every page as far from its corner, not twice where it still is', () => {
    const { photo, element } = copied();
    const on = paged(photo, [
      [0, 0, 400, 500],
      [450, 100, 400, 300],
    ]);
    const made = pasteOnPages(on, element, FRAME, {
      whole: false,
      still: true,
    });
    expect(made?.result).toHaveLength(1);
    const now = after(on, made);
    expect(placeOf(now, 1).x * 1000).toBeCloseTo(550, 6);
    expect(placeOf(now, 1).y * 500).toBeCloseTo(150, 6);
    // Cut, it goes back on its own too.
    expect(
      pasteOnPages(on, element, FRAME, { whole: false, still: false })?.result,
    ).toHaveLength(2);
    expect(
      pasteOnPages(photo, element, FRAME, { whole: false, still: false }),
    ).toBeNull();
  });
});
