import { describe, expect, it } from 'vitest';

import { placePicture, replaceContents } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

describe('Replace Contents', () => {
  it('puts the picture in a Pixels layer’s box, fitted, turned as it was', () => {
    const one = layered(EMPTY, 'layer:bitmap', {
      values: {
        asset: 'old',
        placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.2, rotation: 30 },
      },
    });
    const edit = replaceContents(
      one.photo,
      one.id,
      { assetId: 'new', picture: { width: 100, height: 100 } },
      FRAME,
    );
    const step = after(one.photo, edit).steps.find((s) => s.id === one.id);
    expect(step?.values.asset).toBe('new');
    // 400 × 100 px holds a square of 100: in its middle.
    expect(step?.values.placement).toEqual({
      x: 0.25,
      y: 0.1,
      width: 0.1,
      height: 0.2,
      rotation: 30,
    });
  });

  it('replaces a placed picture’s Pixels when its layer is named', () => {
    const placed = placePicture(
      EMPTY,
      {
        assetId: 'old',
        picture: { width: 200, height: 100 },
        frame: FRAME,
        name: 'Logo',
      },
      [],
    );
    const photo = after(EMPTY, placed);
    const step = photo.steps.find((s) => s.id === placed?.result);
    const edit = replaceContents(
      photo,
      step?.groupId ?? '',
      { assetId: 'new', picture: { width: 100, height: 100 } },
      FRAME,
    );
    expect(edit?.result).toBe(step?.id);
  });

  it('makes the picture all a smart object holds, its transform kept', () => {
    const red = layered(EMPTY, 'layer:shape', {
      values: { shape: 'rect', fill: '#ff0000' },
    });
    const groupId = red.photo.steps.find((s) => s.id === red.id)?.groupId ?? '';
    const blue = layered(
      { ...red.photo, selection: { kind: 'step', stepId: red.id } },
      'layer:shape',
      { values: { shape: 'ellipse', fill: '#0000ff' }, onSelected: true },
    );
    const turned = {
      ...blue.photo,
      steps: blue.photo.steps.map((s) =>
        s.toolId === 'layer:board'
          ? {
              ...s,
              values: {
                ...s.values,
                placement: {
                  x: 0.2,
                  y: 0.2,
                  width: 0.5,
                  height: 0.5,
                  rotation: 10,
                },
              },
            }
          : s,
      ),
    };
    const edit = replaceContents(
      turned,
      groupId,
      { assetId: 'label', picture: { width: 500, height: 500 } },
      FRAME,
    );
    const done = after(turned, edit);
    const on = done.steps.filter((s) => s.groupId === groupId);
    expect(on.map((s) => s.toolId)).toEqual(['layer:board', 'layer:bitmap']);
    expect(on[0].values.placement).toMatchObject({ rotation: 10 });
    // A square in the middle of the 1000 × 500 picture.
    expect(on[1].values).toMatchObject({
      asset: 'label',
      placement: { x: 0.25, y: 0, width: 0.5, height: 1 },
    });
    expect(edit?.result).toBe(on[1].id);
    expect(
      replaceContents(
        turned,
        'nowhere',
        { assetId: 'x', picture: FRAME },
        FRAME,
      ),
    ).toBeNull();
  });
});
