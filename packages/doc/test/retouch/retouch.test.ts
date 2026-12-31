import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  addRetouch,
  addStrokes,
  BOARD_TOOL,
  contentAwareFill,
  type Edit,
  FILL_FEATHER,
  isRetouchStep,
  type PhotoDocument,
  patchArea,
  settle,
} from '../../src';
import { EMPTY } from '../fixtures';

const dot = (
  x: number,
  y: number,
  from?: { x: number; y: number },
): Stroke => ({
  erase: false,
  size: 4,
  points: [x, y],
  ...(from ? { from } : {}),
});

function apply<R>(photo: PhotoDocument, edit: Edit<R> | null) {
  if (!edit) throw new Error('nothing to do');
  return { photo: settle(photo, edit), result: edit.result, edit };
}

describe('retouching edits', () => {
  it('adds a retouching layer by itself, over everything under it, with its strokes', () => {
    const { photo, result } = apply(
      EMPTY,
      addRetouch(
        EMPTY,
        { kind: 'clone', strokes: [dot(0.5, 0.5, { x: 0.2, y: 0.5 })] },
        [],
      ),
    );
    const step = photo.steps.find((each) => each.id === result);
    expect(step?.toolId).toBe('layer:clone');
    expect(step?.groupId).toBeUndefined();
    expect(step?.values.strokes).toEqual([dot(0.5, 0.5, { x: 0.2, y: 0.5 })]);
    expect(isRetouchStep(step ?? { toolId: '' })).toBe(true);
  });

  it('goes on the selected layer, to paint what it copies there', () => {
    const board = apply(
      EMPTY,
      addLayer(EMPTY, { toolId: BOARD_TOOL, name: '' }, []),
    );
    const { photo, result } = apply(
      board.photo,
      addRetouch(board.photo, { kind: 'heal' }, []),
    );
    const step = photo.steps.find((each) => each.id === result);
    expect(step?.groupId).toBe(Object.keys(photo.groups)[0]);
  });

  it('adds strokes as one undo, after the ones there', () => {
    const made = apply(
      EMPTY,
      addRetouch(EMPTY, { kind: 'dodge', values: { mode: 'burn' } }, []),
    );
    const id = made.result as string;
    const one = apply(made.photo, addStrokes(made.photo, id, [dot(0.1, 0.1)]));
    const two = apply(
      one.photo,
      addStrokes(one.photo, id, [dot(0.2, 0.2), dot(0.3, 0.3)]),
    );
    const step = two.photo.steps.find((each) => each.id === id);
    expect(step?.values.strokes).toEqual([
      dot(0.1, 0.1),
      dot(0.2, 0.2),
      dot(0.3, 0.3),
    ]);
    expect(step?.values.mode).toBe('burn');
    // Not merged with the stroke before it: each call is its own undo.
    expect(two.edit.key).toBeUndefined();
    expect(two.edit.label).toBe('Dodge & burn strokes');
  });

  it('adds no strokes to a layer that keeps none', () => {
    const made = apply(
      EMPTY,
      addLayer(EMPTY, { toolId: 'layer:tone', name: '' }, []),
    );
    expect(
      addStrokes(made.photo, made.result as string, [dot(0.5, 0.5)]),
    ).toBeNull();
    expect(addStrokes(made.photo, 'missing', [dot(0.5, 0.5)])).toBeNull();
  });

  it('removes what is in a box with a content-aware fill masked to it', () => {
    const box = { x: 0.4, y: 0.3, width: 0.2, height: 0.25 };
    const { photo, result } = apply(
      EMPTY,
      contentAwareFill(
        EMPTY,
        { kind: 'rect', rect: box, feather: 0, invert: false },
        [],
      ),
    );
    const step = photo.steps.find((each) => each.id === result);
    expect(step?.toolId).toBe('layer:inpaint');
    expect(step?.values).toMatchObject({
      mask: 'rect',
      maskArea: box,
      maskFeather: FILL_FEATHER,
    });
  });

  it('takes brush strokes or any region as the area, its edge at least a little soft', () => {
    const brushed = contentAwareFill(
      EMPTY,
      { kind: 'brush', strokes: [dot(0.5, 0.5)], feather: 0, invert: false },
      [],
    );
    expect(brushed?.steps[0].values).toMatchObject({
      mask: 'brush',
      maskStrokes: [dot(0.5, 0.5)],
      maskFeather: FILL_FEATHER,
    });
    const subject = contentAwareFill(
      EMPTY,
      { kind: 'subject', feather: 5, invert: false },
      [],
    );
    expect(subject?.steps[0].values).toMatchObject({
      mask: 'subject',
      maskFeather: 5,
    });
    const selected = contentAwareFill(
      EMPTY,
      { kind: 'pixels', assetId: 'mask-1' },
      [],
    );
    expect(selected?.steps[0].values).toMatchObject({
      mask: 'pixels',
      maskImage: 'mask-1',
      maskFeather: FILL_FEATHER,
    });
  });
});

describe('patch and content-aware move', () => {
  const box = { x: 0.2, y: 0.3, width: 0.1, height: 0.1 };
  const rect = { kind: 'rect', rect: box, feather: 0, invert: false } as const;

  it('patches an area from elsewhere, its mask the area, one layer over everything', () => {
    const { photo, result, edit } = apply(
      EMPTY,
      patchArea(EMPTY, rect, { mode: 'patch', by: { x: 15, y: -5 } }, []),
    );
    const step = photo.steps.find((each) => each.id === result);
    expect(step?.toolId).toBe('layer:patch');
    expect(step?.groupId).toBeUndefined();
    expect(step?.values).toMatchObject({
      mask: 'rect',
      maskArea: box,
      maskFeather: FILL_FEATHER,
      mode: 'patch',
      byX: 15,
      byY: -5,
      adapt: 'heal',
    });
    expect(edit.label).toBe('Patch');
  });

  it('moves or copies what is in it, its color left as it is when asked', () => {
    const moved = patchArea(
      EMPTY,
      { kind: 'subject', feather: 2, invert: false },
      { mode: 'move', by: { x: 30, y: 0 }, adapt: 'copy' },
      [],
    );
    expect(moved?.label).toBe('Content-aware move');
    expect(moved?.steps[0].values).toMatchObject({
      mask: 'subject',
      maskFeather: 2,
      mode: 'move',
      adapt: 'copy',
    });
    const copied = patchArea(
      EMPTY,
      rect,
      { mode: 'extend', by: { x: 0, y: 10 } },
      [],
    );
    expect(copied?.label).toBe('Content-aware extend');
    expect(
      patchArea(EMPTY, rect, { mode: 'move', by: { x: 0, y: 0 } }, []),
    ).toBeNull();
  });

  it('moves along a plane, Vanishing Point, the plane kept on the layer', () => {
    const plane = {
      top: { x1: 0.4, y1: 0, x2: 0.6, y2: 0 },
      bottom: { x1: 0, y1: 1, x2: 1, y2: 1 },
    };
    const made = patchArea(
      EMPTY,
      rect,
      { mode: 'extend', by: { x: 0, y: 40 }, plane },
      [],
    );
    expect(made?.steps[0].values).toMatchObject({
      planeTop: plane.top,
      planeBottom: plane.bottom,
    });
  });
});
