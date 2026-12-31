import type { Affine, Area, Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  changeMask,
  linkMask,
  type MaskNow,
  maskMoved,
  maskNow,
  maskRows,
  maskShapes,
  maskShapesBox,
  maskStays,
  type PhotoDocument,
  settle,
  transformSteps,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/* A mask moved by itself, and let go of its layer (docs/build/items/S-96.md). */

const FRAME = { width: 1000, height: 500 };
const RECT = { x: 0.2, y: 0.2, width: 0.2, height: 0.4 };
/** The box RECT, `dx` and `dy` from where it was, but for a float's noise. */
const boxAt = (dx = 0, dy = 0) => ({
  x: expect.closeTo(RECT.x + dx, 6),
  y: expect.closeTo(RECT.y + dy, 6),
  width: expect.closeTo(RECT.width, 6),
  height: expect.closeTo(RECT.height, 6),
});
const stroke: Stroke = { erase: false, size: 10, points: [0.5, 0.5, 0.6, 0.5] };
const AREA: Area = {
  parts: [
    { op: 'add', shape: { kind: 'rect', rect: RECT } },
    {
      op: 'add',
      shape: { kind: 'linear', line: { x1: 0.1, y1: 0.1, x2: 0.1, y2: 0.6 } },
    },
    { op: 'subtract', shape: { kind: 'subject' } },
    { op: 'add', shape: { kind: 'paint', strokes: [stroke] } },
  ],
  feather: 0,
  invert: false,
} as Area;

const masked = (): PhotoDocument =>
  after(
    EMPTY,
    addLayer(
      EMPTY,
      {
        toolId: 'layer:shape',
        name: 'Box',
        values: {
          placement: { x: 0.1, y: 0.1, width: 0.6, height: 0.6, rotation: 0 },
          mask: 'area',
          maskSelection: AREA,
          maskFeather: 0,
        },
      },
      [],
    ),
  );
const layerOf = (photo: PhotoDocument) => {
  const step = photo.steps.find(({ toolId }) => toolId === 'layer:shape');
  if (!step) throw new Error('no layer');
  return step;
};
const idOf = (photo: PhotoDocument) => layerOf(photo).id;
const maskOf = (photo: PhotoDocument): MaskNow => {
  const mask = maskNow(photo, idOf(photo));
  if (!mask || mask === 'brightness') throw new Error('no mask');
  return mask;
};
/** Right by a tenth, down by a tenth. */
const BY: Affine = [1, 0, 0, 1, 0.1, 0.1];

describe('a mask moved by itself', () => {
  it('takes every part along, each the part it was, its layer staying', () => {
    const photo = masked();
    const edit = changeMask(
      photo,
      idOf(photo),
      (mask) => maskMoved(mask, BY),
      'Move mask',
    );
    if (!edit) throw new Error('nothing moved');
    const now = settle(photo, edit);
    expect(layerOf(now).values.placement).toEqual(
      layerOf(photo).values.placement,
    );
    const { parts } = maskOf(now);
    expect(parts.map(({ op }) => op)).toEqual(AREA.parts.map(({ op }) => op));
    expect(parts[0].shape).toMatchObject({
      kind: 'rect',
      rect: boxAt(0.1, 0.1),
    });
    expect(parts[1].shape).toMatchObject({
      kind: 'linear',
      line: { x1: 0.2, y1: 0.2, x2: 0.2, y2: 0.7 },
    });
    // What was found stays what was found there, and goes as a whole.
    expect(parts[2].shape).toMatchObject({ kind: 'moved', matrix: BY });
    expect(parts[3].shape).toMatchObject({
      kind: 'paint',
      strokes: [{ points: [0.6, 0.6, 0.7, 0.6] }],
    });
    expect(maskRows(maskOf(now)).map(({ role }) => role)).toEqual(
      maskRows(maskOf(photo)).map(({ role }) => role),
    );
  });

  it('moved again and again is one move, and the part picked goes alone', () => {
    const mask = maskOf(masked());
    const twice = maskMoved(maskMoved(mask, BY) as MaskNow, BY);
    expect(twice?.parts[2].shape).toMatchObject({
      kind: 'moved',
      area: { parts: [{ shape: { kind: 'subject' } }] },
    });
    const row = maskRows(mask).find(({ shape }) => shape.kind === 'linear');
    const one = maskMoved(mask, BY, row);
    expect(one?.parts[0]).toEqual(mask.parts[0]);
    expect(one?.parts[1]).not.toEqual(mask.parts[1]);
  });

  it('has a box round what it is drawn from, where that is told', () => {
    const mask = maskOf(masked());
    const rect = maskRows(mask).find(({ shape }) => shape.kind === 'rect');
    const alone = maskShapes(mask, rect);
    expect(alone && maskShapesBox(alone, FRAME)).toMatchObject(boxAt());
    const all = maskShapes(mask);
    expect(all && maskShapesBox(all, FRAME)).toBeUndefined();
  });
});

describe('a mask let go of its layer', () => {
  const move = {
    from: { x: 0.1, y: 0.1, width: 0.6, height: 0.6 },
    to: { x: 0.2, y: 0.1, width: 0.6, height: 0.6 },
    size: FRAME,
  };
  it('stays as the layer moves, and goes along once it is tied again', () => {
    let photo = masked();
    const id = idOf(photo);
    expect(maskStays(photo, id)).toBe(false);
    photo = after(photo, linkMask(photo, id, true));
    expect(maskStays(photo, id)).toBe(true);
    photo = after(photo, transformSteps(photo, [id], move));
    expect(maskOf(photo).parts[0].shape).toMatchObject({ rect: boxAt() });
    expect(linkMask(photo, id, true)).toBeNull();
    photo = after(photo, linkMask(photo, id, false));
    expect('maskStays' in layerOf(photo).values).toBe(false);
    photo = after(photo, transformSteps(photo, [id], move));
    expect(maskOf(photo).parts[0].shape).toMatchObject({
      rect: boxAt(0.1),
    });
  });
});
