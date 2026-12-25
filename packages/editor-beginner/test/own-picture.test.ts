import {
  addLayer,
  type Edit,
  imageSizing,
  LENS_TOOL,
  type PhotoDocument,
  setImageSize,
  settle,
  toggleStep,
} from '@photo/doc';
import type { Photo } from '@photo/editor';
import { describe, expect, test } from 'vitest';

import {
  ownPictureEdit,
  ownPictureMoves,
} from '../src/features/add-items/model/own-picture';
import { FRAMING_TOOL } from '../src/shared/lib/size-steps';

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
const framingEdit = (photo: Photo) => ownPictureEdit(photo, FRAMING_TOOL, []);
const framingMoves = (photo: Photo) => ownPictureMoves(photo, FRAMING_TOOL);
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
    const framed = after(sized, framingEdit(sized));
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
    const again = after(hidden, framingEdit(hidden));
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
    const framed = after(lettered, framingEdit(lettered));
    expect(framingMoves(framed)).toBe(false);
    expect(framingMoves(after(framed, toggleStep(framed, 0)))).toBe(true);
  });
});

describe('the photo’s lens', () => {
  test('goes under everything whatever is selected, and is picked again, not added', () => {
    const lettered = after(
      sized,
      addLayer(sized, { toolId: 'layer:shape', name: 'Shape' }, []),
    );
    const add = (photo: Photo) => ownPictureEdit(photo, LENS_TOOL, []);
    const lens = after(lettered, add(lettered));
    expect(tools(lens)).toEqual([LENS_TOOL, ...tools(lettered)]);
    expect(lens.steps[0].photoSide).toBe(true);
    const elsewhere: Photo = { ...lens, selection: { kind: 'output' } };
    const again = after(elsewhere, add(elsewhere));
    expect(tools(again)).toEqual(tools(lens));
    expect(again.selection).toEqual({ kind: 'step', stepId: lens.steps[0].id });
  });
});
