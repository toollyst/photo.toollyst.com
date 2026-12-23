import {
  addLayer,
  type Edit,
  imageSizing,
  type PhotoDocument,
  setImageSize,
  settle,
  toggleStep,
} from '@photo/doc';
import type { Photo } from '@photo/editor';
import { describe, expect, test } from 'vitest';

import {
  framingEdit,
  framingMoves,
} from '../src/features/add-items/model/framing';

const EMPTY = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
} as unknown as Photo;
const PHOTO = { width: 1000, height: 800 };

const after = (photo: Photo, edit: Edit<unknown> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settle(photo as PhotoDocument, edit) as Photo;
};
const tools = (photo: Photo) => photo.steps.map((step) => step.toolId);

const sized = after(
  EMPTY,
  setImageSize(
    EMPTY,
    PHOTO,
    {
      ...imageSizing(EMPTY, PHOTO),
      size: { by: 'width', width: 2000 },
      ai: true,
    },
    { fits: () => true },
  ),
);

describe('the product photo frame', () => {
  test('goes before the image size, picked; again, it is picked, not added', () => {
    const framed = after(sized, framingEdit(sized, []));
    expect(tools(framed)).toEqual([
      'layer:framing',
      'layer:upscale',
      'layer:resize',
    ]);
    const id = framed.steps[0].id;
    expect(framed.selection).toEqual({ kind: 'step', stepId: id });
    const hidden = after(
      { ...framed, selection: { kind: 'output' } },
      toggleStep(framed, 0),
    );
    const again = after(hidden, framingEdit(hidden, []));
    expect(tools(again)).toEqual(tools(framed));
    expect(again.steps[0]).toMatchObject({ id, enabled: true });
    expect(again.selection).toEqual({ kind: 'step', stepId: id });
  });

  test('says things may move when it goes on or shows again under a placed layer', () => {
    expect(framingMoves(EMPTY)).toBe(false);
    expect(framingMoves(sized)).toBe(false);
    const lettered = after(
      sized,
      addLayer(sized, { toolId: 'layer:shape', name: 'Shape' }, []),
    );
    expect(framingMoves(lettered)).toBe(true);
    const framed = after(lettered, framingEdit(lettered, []));
    expect(framingMoves(framed)).toBe(false);
    expect(framingMoves(after(framed, toggleStep(framed, 0)))).toBe(true);
  });
});
