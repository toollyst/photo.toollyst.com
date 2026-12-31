import { describe, expect, test } from 'vitest';

import {
  addGuides,
  addSlice,
  changeSlice,
  readDocument,
  removeSlices,
  resizeCanvas,
  savedDocument,
  setSliceScales,
  sliceEncode,
  slicePieces,
  sliceRender,
  sliceScalesOf,
  slicesFromGuides,
  slicesOf,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 600 };

describe('slices', () => {
  test('a box, or a layer’s drawing; renamed, changed, taken away', () => {
    const made = addSlice(EMPTY, {
      box: { x: 10.4, y: 20, width: 99.7, height: 50 },
    });
    let photo = after(EMPTY, made);
    expect(slicesOf(photo)).toEqual([
      {
        id: made?.result,
        name: 'Slice 1',
        box: { x: 10, y: 20, width: 100, height: 50 },
      },
    ]);
    const { photo: drawn, id } = layered(photo, 'layer:shape', {
      name: 'Logo',
    });
    const group = drawn.steps.find((step) => step.id === id)?.groupId ?? '';
    const asset = addSlice(drawn, { of: group, alone: true });
    photo = after(drawn, asset);
    expect(slicesOf(photo)[1]).toMatchObject({
      name: 'Logo',
      of: group,
      alone: true,
    });
    expect(addSlice(photo, { of: 'nothing' })).toBeNull();
    expect(addSlice(photo, {})).toBeNull();
    photo = after(
      photo,
      changeSlice(photo, 'Slice 1', { name: 'Header', of: id }),
    );
    expect(slicesOf(photo)[0]).toEqual({
      id: made?.result,
      name: 'Header',
      of: id,
    });
    photo = after(photo, removeSlices(photo, ['Logo']));
    expect(slicesOf(photo).map((slice) => slice.name)).toEqual(['Header']);
    expect(removeSlices(photo, ['Nothing'])).toBeNull();
    photo = after(photo, removeSlices(photo));
    expect(photo.layout?.slices).toBeUndefined();
  });

  test('from the guides, one a cell, keeping a layer’s', () => {
    let photo = after(
      EMPTY,
      addGuides(EMPTY, [
        { axis: 'x', at: 400 },
        { axis: 'y', at: 200 },
        { axis: 'y', at: 2000 },
      ]),
    );
    expect(slicesFromGuides(EMPTY, FRAME)).toBeNull();
    const made = slicesFromGuides(photo, FRAME);
    expect(made?.result).toBe(4);
    photo = after(photo, made);
    expect(slicesOf(photo).map((slice) => [slice.name, slice.box])).toEqual([
      ['Slice 1', { x: 0, y: 0, width: 400, height: 200 }],
      ['Slice 2', { x: 400, y: 0, width: 600, height: 200 }],
      ['Slice 3', { x: 0, y: 200, width: 400, height: 400 }],
      ['Slice 4', { x: 400, y: 200, width: 600, height: 400 }],
    ]);
    expect(slicePieces(slicesOf(photo), 2)[1]).toEqual({
      name: 'Slice 2',
      x: 800,
      y: 0,
      width: 1200,
      height: 400,
    });
  });

  test('kept in the file, sized, and moved with the canvas', () => {
    let photo = after(
      EMPTY,
      addSlice(EMPTY, { box: { x: 10, y: 20, width: 30, height: 40 } }),
    );
    expect(sliceScalesOf(photo)).toEqual([
      { scale: 1, suffix: '', format: 'png' },
    ]);
    photo = after(
      photo,
      setSliceScales(photo, [
        { scale: 1, suffix: '', format: 'png' },
        { scale: 9, suffix: '@2x ', format: 'jpeg' },
      ]),
    );
    // As far as Export for Screens goes (0.01–1000×; was 0.1–4, the
    // resize layer's old 400%).
    expect(sliceScalesOf(photo)[1]).toEqual({
      scale: 9,
      suffix: '@2x',
      format: 'jpeg',
    });
    expect(
      sliceScalesOf(
        after(
          photo,
          setSliceScales(photo, [{ scale: 0.01, suffix: '', format: 'png' }]),
        ),
      )[0].scale,
    ).toBe(0.01);
    const read = readDocument(savedDocument(photo));
    expect(read.layout?.slices).toEqual(photo.layout?.slices);
    expect(read.layout?.sliceScales).toEqual(photo.layout?.sliceScales);
    const grown = after(
      photo,
      resizeCanvas(
        photo,
        { width: 1000, height: 600 },
        { width: 1200, height: 800 },
      ),
    );
    expect(slicesOf(grown)[0].box).toEqual({
      x: 110,
      y: 120,
      width: 30,
      height: 40,
    });
  });

  test('renders a layer alone, larger, as a PNG', () => {
    const one = layered(EMPTY, 'layer:shape', { name: 'One' });
    const two = layered(one.photo, 'layer:text', { name: 'Two' });
    const group = two.photo.steps.find((s) => s.id === one.id)?.groupId ?? '';
    const hidden = {
      ...two.photo,
      groups: {
        ...two.photo.groups,
        [group]: { ...two.photo.groups[group], enabled: false },
      },
    };
    const run = sliceRender(hidden, { scale: 2, alone: group });
    const on = (id: string) => run.steps.find((s) => s.id === id)?.enabled;
    expect(run.groups[group].enabled).toBe(true);
    // The layer shows though it was hidden, the other doesn't.
    expect(on(one.id)).toBe(true);
    expect(on(two.id)).toBe(false);
    expect(
      run.steps.find((s) => s.toolId === 'layer:board' && s.groupId === group)
        ?.enabled,
    ).toBe(true);
    expect(run.steps[0]).toMatchObject({
      toolId: 'layer:resize',
      values: { mode: 'scale', scale: 200 },
    });
    expect(run.steps.at(-1)).toMatchObject(sliceEncode('png'));
    // The finished picture: everything as it is, at its size.
    const all = sliceRender(two.photo);
    expect(all.steps.filter((s) => !s.enabled)).toEqual([]);
    expect(all.steps.some((s) => s.toolId === 'layer:resize')).toBe(false);
    expect(sliceEncode('keep').values.format).toBe('image/png');
    expect(sliceEncode('jpeg').values.format).toBe('image/jpeg');
  });
});
