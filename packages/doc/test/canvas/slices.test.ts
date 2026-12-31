import { describe, expect, test } from 'vitest';

import {
  addAssets,
  addGuides,
  addSlice,
  changeSlice,
  copySlices,
  divideSlices,
  type LayerBox,
  moveSlices,
  readDocument,
  removeSlices,
  resizeCanvas,
  savedDocument,
  setSliceScales,
  sliceFilesOf,
  sliceLayer,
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
    photo = after(
      photo,
      setSliceScales(photo, [{ scale: 2, suffix: '', format: 'png' }]),
    );
    expect(sliceFilesOf(photo, new Map())[1].box).toEqual({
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
    expect(run.steps.at(-1)).toMatchObject({
      toolId: 'layer:encode',
      values: { format: 'image/png' },
    });
    // The finished picture: everything as it is, at its size.
    const all = sliceRender(two.photo);
    expect(all.steps.filter((s) => !s.enabled)).toEqual([]);
    expect(all.steps.some((s) => s.toolId === 'layer:resize')).toBe(false);
  });

  test('cells leave nothing out, on the whole picture or in one of them', () => {
    let photo = after(
      EMPTY,
      divideSlices(
        EMPTY,
        { width: 1001, height: 599 },
        { columns: 3, rows: 2 },
      ),
    );
    const boxes = () => slicesOf(photo).map(({ box }) => box as Box);
    const area = () =>
      boxes().reduce((all, { width, height }) => all + width * height, 0);
    expect(boxes()).toHaveLength(6);
    expect(area()).toBe(1001 * 599);
    const [first] = slicesOf(photo);
    photo = after(photo, changeSlice(photo, first.id, { name: 'Header' }));
    const made = divideSlices(photo, FRAME, {
      columns: 2,
      rows: 1,
      within: first.id,
    });
    photo = after(photo, made);
    // In its place, named after it; the others as they were.
    expect(slicesOf(photo).map(({ name }) => name)).toEqual([
      'Header 1',
      'Header 2',
      'Slice 2',
      'Slice 3',
      'Slice 4',
      'Slice 5',
      'Slice 6',
    ]);
    expect(area()).toBe(1001 * 599);
    expect(made?.result).toEqual(
      slicesOf(photo)
        .slice(0, 2)
        .map(({ id }) => id),
    );
    // At any size each begins where the one beside it ends.
    for (const scale of [0.5, 1.5, 2, 3]) {
      const files = sliceFilesOf(
        after(
          photo,
          setSliceScales(photo, [{ scale, suffix: '', format: 'png' }]),
        ),
        new Map(),
      );
      const all = files.reduce(
        (sum, file) => sum + file.width * file.height,
        0,
      );
      expect(all).toBe(Math.round(1001 * scale) * Math.round(599 * scale));
    }
  });

  test('moved and copied together; a layer’s stays with its layer', () => {
    const one = layered(EMPTY, 'layer:shape', { name: 'Logo' });
    let photo = after(
      one.photo,
      divideSlices(one.photo, FRAME, { columns: 2, rows: 1 }),
    );
    photo = after(photo, addAssets(photo, [one.id]));
    // One already: as it was.
    expect(addAssets(photo, [one.id])).toBeNull();
    const [a, b, asset] = slicesOf(photo);
    expect(asset).toMatchObject({ name: 'Logo', of: one.id, alone: true });
    expect(moveSlices(photo, [asset.id], { x: 5, y: 5 })).toBeNull();
    expect(copySlices(photo, [asset.id])).toBeNull();
    const moved = after(
      photo,
      moveSlices(photo, [a.id, asset.id], { x: 5.4, y: -3 }),
    );
    expect(slicesOf(moved)[0].box).toMatchObject({ x: 5, y: -3 });
    expect(slicesOf(moved)[1]).toEqual(b);
    const copied = after(photo, copySlices(photo, [b.id, a.id]));
    expect(slicesOf(copied).map(({ name }) => name)).toEqual([
      'Slice 1',
      'Slice 2',
      'Logo',
      'Slice 3',
      'Slice 4',
    ]);
    expect(slicesOf(copied)[3].box).toEqual(b.box);
  });

  test('files as they are told before they are made: names, sizes, their own scales, room', () => {
    const one = layered(EMPTY, 'layer:shape', { name: 'Icon' });
    let photo = after(one.photo, addAssets(one.photo, [one.id]));
    const [{ id }] = slicesOf(photo);
    const drawn = new Map<string, LayerBox>([
      [one.id, { x: 100, y: 50, width: 48, height: 32 }],
    ]);
    const told = () =>
      sliceFilesOf(photo, drawn).map(({ name, width, height }) => [
        name,
        width,
        height,
      ]);
    photo = after(
      photo,
      setSliceScales(photo, [
        { scale: 1, suffix: '', format: 'png' },
        { scale: 1.5, suffix: '-hdpi', format: 'keep' },
        { scale: 2, suffix: '@2x', format: 'svg' },
        { scale: 3, suffix: '@3x', format: 'svg' },
      ]),
    );
    // As vectors once, a size being nothing to them.
    expect(told()).toEqual([
      ['Icon.png', 48, 32],
      ['Icon-hdpi.png', 72, 48],
      ['Icon.svg', 48, 32],
    ]);
    photo = after(
      photo,
      changeSlice(photo, id, {
        room: { width: 24, height: 24 },
        scales: [{ scale: 2, suffix: '@2x', format: 'jpeg' }],
      }),
    );
    expect(told()).toEqual([['Icon@2x.jpg', 48, 48]]);
    // Half as large to be on it, in its middle.
    const [file] = sliceFilesOf(photo, drawn);
    expect(file.scale).toBe(1);
    expect(file.box).toEqual({ x: 100, y: 42, width: 48, height: 48 });
    // At a size its edge would be between two pixels it is moved onto one.
    const [odd] = sliceFilesOf(
      photo,
      new Map([[one.id, { x: 101, y: 50, width: 48, height: 96 }]]),
    );
    expect(odd.scale).toBe(0.5);
    expect((101 + odd.by.x) * odd.scale).toBe(51);
    expect(odd.box).toEqual({ x: 39, y: 25, width: 48, height: 48 });
    expect(readDocument(savedDocument(photo)).layout?.slices).toEqual(
      photo.layout?.slices,
    );
    photo = after(photo, changeSlice(photo, id, { room: null, scales: null }));
    expect(told()).toHaveLength(3);
    // Draws nothing: no file.
    expect(sliceFilesOf(photo, new Map([[one.id, null]]))).toEqual([]);
    // Two of a name, and signs no system takes.
    photo = after(photo, changeSlice(photo, id, { name: 'a/b' }));
    photo = after(
      photo,
      addSlice(photo, {
        name: 'A/B',
        box: { x: 0, y: 0, width: 10, height: 10 },
      }),
    );
    expect(sliceFilesOf(photo, drawn).map(({ name }) => name)).toEqual([
      'a-b.png',
      'A-B-2.png',
      'a-b-hdpi.png',
      'A-B-hdpi-2.png',
      'a-b.svg',
      'A-B-2.svg',
    ]);
  });

  test('an asset between pixels is drawn on whole ones', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: {
          x: 0.1004,
          y: 0.1,
          width: 0.064,
          height: 0.1,
          rotation: 0,
        },
      },
    });
    const at = sliceLayer(photo, id, FRAME);
    const placed = at.steps.find((step) => step.id === id)?.values.placement as
      | Box
      | undefined;
    expect((placed?.x ?? 0) * FRAME.width).toBeCloseTo(100, 6);
    // On them already: the photo itself.
    expect(sliceLayer(at, id, FRAME)).toBe(at);
  });
});

type Box = { x: number; y: number; width: number; height: number };
