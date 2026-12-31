import type { JsonObject } from '@photo/director-mcp';
import { BITMAP_TOOL, BOARD_TOOL, marginOf, USUAL_MARGIN } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const SELECT = {
  photoId: null,
  xy: null,
  tolerance: null,
  contiguous: null,
  layerId: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  mask: null,
  people: null,
};

const USE = {
  photoId: null,
  ids: null,
  amount: null,
  color: null,
  refine: null,
};

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

async function setUp(mode: 'propose' | 'auto' = 'auto') {
  const window = createMemoryWindow();
  const { call } = await connectAgent(window, mode);
  const add = async (toolId: string, values: Record<string, unknown> = {}) =>
    (
      await call('add_layer', {
        photoId: null,
        toolId,
        values: values as never,
        layerId: null,
      })
    ).data as { stepId: string; layerId: string };
  return { window, call, add };
}

describe('selecting an area', () => {
  test('selects by color range, focus, quick brush and paint, and changes it as a whole', async () => {
    const { call } = await setUp();
    const stroke = { points: [0.2, 0.2, 0.4, 0.4], size: 4, erase: null };
    const kinds: [string, JsonObject, string?][] = [
      ['range', { range: 'skin' }, 'range skin'],
      ['focus', { tolerance: 60 }],
      ['quick', { strokes: [stroke] }],
      ['paint', { strokes: [stroke] }],
    ];
    for (const [kind, extra, said = kind] of kinds) {
      const made = await call('select_area', {
        ...SELECT,
        ...extra,
        kind,
        how: 'replace',
      });
      expect(made.data).toMatchObject({ area: { shapes: said } });
    }
    await expect(
      call('select_area', { ...SELECT, kind: 'quick', how: 'replace' }),
    ).rejects.toThrow('needs strokes');
    await call('select_area', {
      ...SELECT,
      kind: 'range',
      how: 'replace',
      colors: ['#ff0000'],
    });
    await call('selection', { ...USE, action: 'expand', amount: 2 });
    await call('selection', { ...USE, action: 'grow', amount: 20 });
    const refined = await call('selection', {
      ...USE,
      action: 'refine',
      amount: 1,
      refine: { even: 0.2, contrast: 20 },
    });
    expect(refined.data.area).toEqual({
      shapes: 'range',
      changed: 'expand, grow, refine',
      refined: { radius: 1, even: 0.2, contrast: 20 },
    });
    await expect(
      call('selection', { ...USE, action: 'contract' }),
    ).rejects.toThrow('amount');
  });

  test('refines the edge as values that stay: only those given change', async () => {
    const { window, call } = await setUp();
    const refine = async (more: JsonObject) =>
      (await call('selection', { ...USE, action: 'refine', ...more })).data as {
        area?: { refined?: JsonObject; feather?: number };
        auto?: JsonObject;
        changed?: boolean;
      };
    await expect(refine({ amount: 1 })).rejects.toThrow('Nothing is selected');
    await call('select_area', { ...SELECT, kind: 'sky', how: 'replace' });
    // Nothing said: what suits a sky, two of its model's 320 cells, and
    // specks just smaller than that.
    const auto = await refine({});
    const area = documentOf(window)?.area;
    const [edge] = area?.modify ?? [];
    expect(auto.auto).toMatchObject({ radius: expect.any(Number) });
    expect(edge).toMatchObject({ kind: 'edge', ...auto.auto });
    const { radius, specks } = auto.auto as { radius: number; specks: number };
    expect(specks).toBeLessThan(radius);
    expect(specks).toBeGreaterThan(radius * 0.9);
    await refine({ refine: { move: -0.05 } });
    await call('selection', { ...USE, action: 'feather', amount: 0.1 });
    const stroke = { brush: 'find', size: 2, points: [0.1, 0.1, 0.2, 0.2] };
    await refine({
      refine: { strokes: [stroke, { ...stroke, brush: 'add' }] },
    });
    const more = await refine({
      refine: { strokes: [{ ...stroke, brush: 'back' }], decontaminate: 60 },
    });
    expect(documentOf(window)?.area?.modify).toHaveLength(1);
    expect(more.area).toMatchObject({
      feather: 0.1,
      refined: {
        move: -0.05,
        decontaminate: 60,
        strokes: 'find, add, back',
      },
    });
    // Off a value alone, and all of it.
    expect((await refine({ amount: 0 })).area?.refined).not.toHaveProperty(
      'radius',
    );
    await refine({ refine: { clear: true } });
    expect(documentOf(window)?.area).toEqual({
      parts: area?.parts,
      feather: 0,
      invert: false,
    });
    // What it once took means something else now: it is said so, never taken.
    for (const old of ['smooth', 'shift']) {
      await expect(refine({ refine: { [old]: 20 } })).rejects.toThrow(/is now/);
    }
  });

  test('draws a hard edge when asked, and says which shapes have one', async () => {
    const { window, call } = await setUp();
    await call('select_area', {
      ...SELECT,
      kind: 'ellipse',
      how: 'replace',
      xy: [-0.2, 0.1, 0.5, 0.5],
      antialias: false,
    });
    await call('select_area', {
      ...SELECT,
      kind: 'lasso',
      how: 'add',
      xy: [0.5, 0.5, 0.9, 0.5, 0.9, 0.9],
      antialias: true,
    });
    expect(documentOf(window)?.area?.parts.map((part) => part.shape)).toEqual([
      {
        kind: 'ellipse',
        rect: { x: -0.2, y: 0.1, width: 0.5, height: 0.5 },
        antialias: false,
      },
      { kind: 'lasso', path: [expect.objectContaining({ closed: true })] },
    ]);
    const photo = await call('get_photo', { photoId: null, detail: null });
    expect(photo.data.area).toEqual({
      shapes: 'ellipse (no antialias), lasso',
    });
  });

  test('makes, combines and changes the selection, which get_photo shows', async () => {
    const { window, call } = await setUp();
    const made = await call('select_area', {
      ...SELECT,
      kind: 'rect',
      how: 'replace',
      xy: [0.1, 0.1, 0.5, 0.5],
    });
    expect(made.data).toMatchObject({
      changed: true,
      did: 'Select',
      area: { shapes: 'rect' },
    });
    await call('select_area', {
      ...SELECT,
      kind: 'color',
      how: 'subtract',
      xy: [0.2, 0.2],
    });
    const soft = await call('selection', {
      ...USE,
      action: 'feather',
      amount: 4,
    });
    expect(soft.data.area).toEqual({
      shapes: 'rect, subtract color #102030 at 0.2, 0.2 (tolerance 32)',
      feather: 4,
    });
    const photo = await call('get_photo', { photoId: null, detail: null });
    expect(photo.data.area).toEqual({
      shapes: 'rect, subtract color #102030 at 0.2, 0.2 (tolerance 32)',
      feather: 4,
    });
    // Only the area changed: the layers are as they were.
    expect(documentOf(window)?.steps).toEqual([]);
    const gone = await call('selection', { ...USE, action: 'deselect' });
    expect(gone.data).toMatchObject({ did: 'Deselect', area: null });
  });

  test('says what a shape is missing, and changes nothing without a selection', async () => {
    const { call } = await setUp();
    await expect(
      call('select_area', { ...SELECT, kind: 'lasso', how: 'replace' }),
    ).rejects.toThrow('needs xy');
    const none = await call('selection', { ...USE, action: 'invert' });
    expect(none.data.changed).toBe(false);
    await expect(
      call('selection', { ...USE, action: 'fill', color: '#ff0000' }),
    ).rejects.toThrow('select_area');
  });

  test('a selection by an agent that proposes is part of its proposal', async () => {
    const { window, call } = await setUp('propose');
    await call('select_area', { ...SELECT, kind: 'all', how: 'replace' });
    expect(window.drafts.get('beach.jpg')?.area).toBeDefined();
    expect(window.committed.get('beach.jpg')?.area).toBeUndefined();
  });
});

describe('saved selections', () => {
  test('selects a channel’s light, saves it, and loads it back into another', async () => {
    const { window, call } = await setUp();
    const lit = await call('select_area', {
      ...SELECT,
      kind: 'channel',
      how: 'replace',
      channel: 'blue',
    });
    expect(lit.data).toMatchObject({ area: { shapes: 'channel' } });
    const saved = await call('channels', {
      photoId: null,
      action: 'save',
      id: null,
      name: 'Sky',
      how: null,
    });
    expect(documentOf(window)?.channels).toMatchObject([
      { id: 'channel-1', name: 'Sky' },
    ]);
    expect(saved.data.changed).toBe(true);
    await call('select_area', {
      ...SELECT,
      kind: 'rect',
      how: 'replace',
      xy: [0, 0, 0.5, 0.5],
    });
    const loaded = await call('channels', {
      photoId: null,
      action: 'load',
      id: 'channel-1',
      name: null,
      how: 'intersect',
    });
    expect(loaded.data.area).toEqual({
      shapes: 'rect, intersect earlier selection',
    });
    const photo = await call('get_photo', { photoId: null, detail: null });
    expect(photo.data.channels).toEqual([{ id: 'channel-1', name: 'Sky' }]);
    await call('channels', {
      photoId: null,
      action: 'delete',
      id: 'channel-1',
      name: null,
      how: null,
    });
    expect(documentOf(window)?.channels).toBeUndefined();
    await expect(
      call('channels', {
        photoId: null,
        action: 'load',
        id: 'nope',
        name: null,
        how: null,
      }),
    ).rejects.toThrow('get_photo');
  });

  test('shows a channel, the selection or a saved one in place of the photo, which stays as it was', async () => {
    const { window, call } = await setUp();
    const look = (channel: string) =>
      call('render_photo', {
        photoId: null,
        longestSide: 300,
        region: null,
        channel,
      });
    await expect(look('selection')).rejects.toThrow('no selection');
    await call('select_area', {
      ...SELECT,
      kind: 'rect',
      how: 'replace',
      xy: [0, 0, 0.5, 0.5],
    });
    await call('channels', {
      photoId: null,
      action: 'save',
      id: null,
      name: 'Sky',
      how: null,
    });
    await look('red');
    await look('selection');
    await look('Sky');
    expect(window.rendered.map((each) => each.layers)).toEqual([
      ['layer:apply-image'],
      ['layer:fill'],
      ['layer:fill', 'layer:fill'],
    ]);
    expect(documentOf(window)?.steps).toEqual([]);
  });
});

describe('using the selection', () => {
  test('fills outlines with a vector path, and the rest through a mask', async () => {
    const { window, call } = await setUp();
    await call('select_area', {
      ...SELECT,
      kind: 'rect',
      how: 'replace',
      xy: [0, 0, 0.5, 1],
    });
    await call('select_area', {
      ...SELECT,
      kind: 'ellipse',
      how: 'add',
      xy: [0.4, 0.4, 0.2, 0.2],
    });
    const vector = await call('selection', {
      ...USE,
      action: 'fill',
      color: '#00ff00',
    });
    expect(vector.data).toMatchObject({ changed: true, did: 'Fill selection' });
    expect(documentOf(window)?.steps.at(-1)?.toolId).toBe('layer:path');
    expect(window.areas).toHaveLength(0);

    await call('select_area', { ...SELECT, kind: 'subject', how: 'replace' });
    await call('selection', { ...USE, action: 'fill', color: '#0000ff' });
    const fill = documentOf(window)?.steps.at(-1);
    expect(fill?.toolId).toBe('layer:fill');
    expect(fill?.values).toMatchObject({ mask: 'pixels', maskImage: 'mask-1' });
    expect(window.areas[0].job.parts[0].shape.kind).toBe('subject');
  });

  test('crops the canvas to the selection, the selection kept on what it was on', async () => {
    const { window, call } = await setUp();
    await expect(call('selection', { ...USE, action: 'crop' })).rejects.toThrow(
      'There is no selection',
    );
    await call('select_area', {
      ...SELECT,
      kind: 'rect',
      how: 'replace',
      xy: [0.25, 0.5, 0.5, 0.25],
    });
    const cropped = await call('selection', { ...USE, action: 'crop' });
    expect(cropped.data).toMatchObject({ changed: true, did: 'Crop' });
    const now = documentOf(window);
    const crop = now?.steps.find((step) => step.id === cropped.data.stepId);
    expect(crop?.values).toMatchObject({
      area: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 },
      aspect: 'free',
    });
    expect(now?.area?.parts[0].shape).toEqual({
      kind: 'rect',
      rect: { x: 0, y: 0, width: 1, height: 1 },
    });
  });

  test('selects the sky, people and their parts, an object and a range of depth', async () => {
    const { window, call } = await setUp();
    const select = (args: JsonObject) =>
      call('select_area', { ...SELECT, how: 'replace', ...args });
    const shape = () => documentOf(window)?.area?.parts[0].shape;

    const sky = await select({ kind: 'sky' });
    expect(sky.data.area).toEqual({ shapes: 'sky' });
    expect(shape()).toMatchObject({ kind: 'sky' });

    await select({
      kind: 'people',
      people: { person: 2, parts: ['lips', 'teeth'] },
    });
    // get_scene's person 2 is the second from the left.
    expect(shape()).toMatchObject({
      kind: 'people',
      person: 1,
      parts: ['lips', 'teeth'],
    });
    await select({ kind: 'people' });
    expect(shape()).toMatchObject({ person: null, parts: ['person'] });

    await select({ kind: 'object', xy: [0.2, 0.3, 0.4, 0.4] });
    expect(shape()).toMatchObject({
      kind: 'object',
      rect: { x: 0.2, y: 0.3, width: 0.4, height: 0.4 },
    });
    await expect(select({ kind: 'object' })).rejects.toThrow('box');

    await select({ kind: 'depth', xy: [10, 60], tolerance: 5 });
    expect(shape()).toMatchObject({
      kind: 'depth',
      near: 10,
      far: 60,
      feather: 5,
    });

    // Filled: the window draws it as a mask, the model's shape in the job.
    await call('selection', { ...USE, action: 'fill', color: '#00ff00' });
    expect(window.areas.at(-1)?.job.parts[0].shape.kind).toBe('depth');
  });

  test('masks layers with it', async () => {
    const { window, call, add } = await setUp();
    const text = await add('layer:text');
    await call('select_area', {
      ...SELECT,
      kind: 'ellipse',
      how: 'replace',
      xy: [0.2, 0.2, 0.6, 0.6],
    });
    const masked = await call('selection', {
      ...USE,
      action: 'mask',
      ids: [text.layerId],
    });
    const own = documentOf(window)?.steps.find(
      (step) => step.groupId === text.layerId && step.toolId === BOARD_TOOL,
    );
    expect(masked.data.masked).toEqual([own?.id]);
    expect(own?.values).toMatchObject({
      mask: 'ellipse',
      maskArea: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
    });
  });

  test('says the selection changed while its mask was drawn, and masks nothing', async () => {
    const { window, call, add } = await setUp();
    const text = await add('layer:text');
    await call('select_area', { ...SELECT, kind: 'subject', how: 'replace' });
    const ports = window.ports;
    // The person selects a box instead while the worker draws the subject.
    window.ports = (context, photoId) => {
      const given = ports(context, photoId);
      return {
        ...given,
        maskAsset: async (job) => {
          const now = window.committed.get(photoId);
          if (now) {
            window.committed.set(photoId, {
              ...now,
              area: {
                parts: [
                  {
                    op: 'add',
                    shape: {
                      kind: 'rect',
                      rect: { x: 0, y: 0, width: 0.5, height: 0.5 },
                    },
                  },
                ],
                feather: 0,
                invert: false,
              },
            });
          }
          return given.maskAsset(job);
        },
      };
    };
    await expect(
      call('selection', { ...USE, action: 'mask', ids: [text.layerId] }),
    ).rejects.toThrow(/changed while it was being worked out/);
    const own = documentOf(window)?.steps.find(
      (step) => step.groupId === text.layerId && step.toolId === BOARD_TOOL,
    );
    expect(own?.values.mask).not.toBe('pixels');
  });

  test('deletes it from Pixels, and copies it to a new layer', async () => {
    const { window, call, add } = await setUp();
    const shape = await add('layer:shape', { fill: '#ff0000' });
    await call('layer', {
      photoId: null,
      id: shape.layerId,
      action: 'rasterize',
      name: null,
      with: null,
    });
    const pixels = documentOf(window)?.steps.find(
      (step) => step.toolId === BITMAP_TOOL,
    );
    await call('select_area', {
      ...SELECT,
      kind: 'rect',
      how: 'replace',
      xy: [0, 0, 0.5, 0.5],
    });
    const cut = await call('selection', {
      ...USE,
      action: 'delete',
      ids: [pixels?.id ?? ''],
    });
    expect(cut.data).toMatchObject({ did: 'Delete in selection' });
    expect(window.baked.at(-1)?.plan.area?.invert).toBe(true);

    const copy = await call('selection', { ...USE, action: 'copy' });
    expect(copy.data).toMatchObject({ did: 'Copy selection to new layer' });
    expect(window.baked.at(-1)?.plan).toMatchObject({ clear: false, draw: [] });

    // Refined, it goes out as a layer to change later, its fringe with it.
    await call('selection', {
      ...USE,
      action: 'refine',
      refine: { radius: 1, decontaminate: 60 },
    });
    const whole = await call('selection', { ...USE, action: 'new_layer' });
    expect(whole.data).toMatchObject({ did: 'New layer from selection' });
    expect(window.baked.at(-1)?.plan.area).toBeUndefined();
    const made = documentOf(window)?.steps ?? [];
    expect(made.at(-2)?.values).toMatchObject({
      mask: 'pixels',
      maskDecontaminate: 60,
    });
    const clean = await call('selection', { ...USE, action: 'clean_edge' });
    expect(clean.data).toMatchObject({ did: 'Decontaminate colors' });
    expect(documentOf(window)?.steps.at(-1)).toMatchObject({
      id: clean.data.stepId,
      toolId: 'layer:decontaminate',
      values: { amount: 60, mask: 'pixels' },
    });

    await expect(
      call('selection', { ...USE, action: 'delete', ids: [shape.layerId] }),
    ).resolves.toBeDefined();
    const text = await add('layer:text');
    await expect(
      call('selection', { ...USE, action: 'delete', ids: [text.stepId] }),
    ).rejects.toThrow('Rasterize it first');
  });
});

describe('what is selected, erased, kept alone or corrected', () => {
  const HERE = {
    ...SELECT,
    kind: 'rect',
    how: 'replace',
    xy: [0.1, 0.1, 0.2, 0.2],
  };
  const boxed = {
    placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.3, rotation: 0 },
  };
  const toolsOf = (window: MemoryWindow) =>
    documentOf(window)?.steps.map(({ toolId }) => toolId);

  /** The remove model is on the device, or is to be downloaded. */
  const withEraser = (window: MemoryWindow, onDevice = true) => {
    window.modelItems_ = [
      ...window.modelItems_,
      { ...window.modelItems_[0], item: 'erase', name: 'Remove', onDevice },
    ];
  };

  test('off the photo it is filled from around, past its edge by a margin; under what is laid', async () => {
    const { window, call, add } = await setUp();
    withEraser(window);
    await add('layer:adjust', { exposure: 1 });
    await add('layer:text');
    await call('select_area', { ...HERE, xy: [0.7, 0.7, 0.1, 0.1] });
    const made = await call('selection', {
      ...USE,
      action: 'erase',
      on: 'photo',
    });
    expect(made.data).toMatchObject({
      did: 'Erase selection',
      on: 'the photo',
    });
    expect(toolsOf(window)?.[0]).toBe('layer:inpaint');
    const step = documentOf(window)?.steps[0];
    expect(step?.values).toMatchObject({ fill: 'model', mask: 'area' });
    expect(marginOf(step?.values ?? {})).toBeCloseTo(USUAL_MARGIN);
    // The selection is there still.
    expect(documentOf(window)?.area).toBeDefined();

    await call('selection', {
      ...USE,
      action: 'erase',
      on: 'photo',
      by: 'texture',
      margin: 0,
    });
    // Over the one before.
    const [first, second] = documentOf(window)?.steps ?? [];
    expect(first.id).toBe(step?.id);
    expect(second.values).toMatchObject({ fill: 'texture' });
    expect(marginOf(second.values)).toBe(0);
  });

  test('off a layer it is hidden by its mask, the one named or the one selected', async () => {
    const { window, call, add } = await setUp();
    const shape = await add('layer:shape', boxed);
    const under = await add('layer:shape', boxed);
    await call('select_area', HERE);
    const made = await call('selection', {
      ...USE,
      action: 'erase',
      ids: [shape.stepId],
    });
    expect(made.data).toMatchObject({ did: 'Erase selection' });
    const valuesOf = (id: string) =>
      documentOf(window)?.steps.find((step) => step.id === id)?.values;
    expect(valuesOf(shape.stepId)).toMatchObject({
      mask: 'area',
      // All of it, but for the selection.
      maskSelection: {
        shown: true,
        invert: false,
        parts: [{ op: 'subtract' }],
      },
    });
    expect(valuesOf(under.stepId)?.mask).toBe('none');
    // Only the selection of it kept, as the shape that is.
    await call('selection', {
      ...USE,
      action: 'background',
      ids: [under.stepId],
    });
    expect(valuesOf(under.stepId)).toMatchObject({
      mask: 'rect',
      maskInvert: false,
    });
    expect(toolsOf(window)).not.toContain('layer:inpaint');
  });

  test('the photo keeps only the selection, and an adjustment changes only it', async () => {
    const { window, call } = await setUp();
    await call('select_area', HERE);
    const cut = await call('selection', { ...USE, action: 'background' });
    expect(cut.data).toMatchObject({ did: 'Remove background' });
    expect(documentOf(window)?.steps[0]).toMatchObject({
      toolId: 'layer:cutout',
      values: { background: 'transparent', keep: expect.anything() },
    });
    const adjust = await call('selection', { ...USE, action: 'adjust' });
    expect(documentOf(window)?.steps.at(-1)).toMatchObject({
      id: adjust.data.stepId,
      toolId: 'layer:adjust',
      values: { mask: 'rect', maskArea: expect.anything() },
    });
  });

  test('says why it can’t, and changes nothing', async () => {
    const { window, call, add } = await setUp();
    withEraser(window);
    await expect(
      call('selection', { ...USE, action: 'erase' }),
    ).rejects.toThrow('Nothing is selected');
    await call('select_area', { ...HERE, xy: [0, 0, 0.9, 0.9] });
    await expect(
      call('selection', { ...USE, action: 'erase' }),
    ).rejects.toThrow('more than half');
    const shape = await add('layer:shape', boxed);
    await call('layer', {
      photoId: null,
      id: shape.stepId,
      action: 'lock',
      name: null,
      with: null,
    });
    const before = documentOf(window)?.steps;
    await expect(
      call('selection', { ...USE, action: 'erase', ids: [shape.stepId] }),
    ).rejects.toThrow('locked');
    expect(documentOf(window)?.steps).toEqual(before);
    window.blanks.add('beach.jpg');
    await expect(
      call('selection', { ...USE, action: 'erase', on: 'photo' }),
    ).rejects.toThrow('no photo');
  });

  test('proposed, the photo is as it was until it is accepted', async () => {
    const { window, call } = await setUp('propose');
    withEraser(window);
    await call('select_area', HERE);
    await call('selection', { ...USE, action: 'erase' });
    expect(window.committed.get('beach.jpg')?.steps).toEqual([]);
    expect(window.drafts.get('beach.jpg')?.steps).toHaveLength(1);
  });

  test('a script is told that the model is downloading; a call waits for it', async () => {
    const { window, call } = await setUp();
    withEraser(window, false);
    await call('select_area', HERE);
    await call('selection', { ...USE, action: 'erase' });
    expect(
      window.modelItems_.find(({ item }) => item === 'erase')?.onDevice,
    ).toBe(true);
    expect(toolsOf(window)).toEqual(['layer:inpaint']);
  });
});

describe('clipping masks', () => {
  test('clips layers by another, hidden, and releases them', async () => {
    const { window, call, add } = await setUp();
    const text = await add('layer:text', { text: 'SALE' });
    const image = await add('layer:shape', { fill: '#ff0000' });
    const clipped = await call('clip', {
      photoId: null,
      ids: [image.layerId],
      by: text.layerId,
      hide: true,
    });
    expect(clipped.data).toMatchObject({
      changed: true,
      did: 'Create clipping mask',
    });
    expect(documentOf(window)?.groups[text.layerId]?.enabled).toBe(false);
    const released = await call('clip', {
      photoId: null,
      ids: [text.layerId],
      by: null,
      hide: null,
    });
    expect(released.data).toMatchObject({ did: 'Release clipping mask' });
    await expect(
      call('clip', {
        photoId: null,
        ids: [image.layerId],
        by: 'nope',
        hide: null,
      }),
    ).rejects.toThrow('get_photo');
  });

  test('shows a channel, the selection or a saved one in place of the photo, which stays as it was', async () => {
    const { window, call } = await setUp();
    const look = (channel: string) =>
      call('render_photo', {
        photoId: null,
        longestSide: 300,
        region: null,
        channel,
      });
    await expect(look('selection')).rejects.toThrow('no selection');
    await call('select_area', {
      ...SELECT,
      kind: 'rect',
      how: 'replace',
      xy: [0, 0, 0.5, 0.5],
    });
    await call('channels', {
      photoId: null,
      action: 'save',
      id: null,
      name: 'Sky',
      how: null,
    });
    await look('red');
    await look('selection');
    await look('Sky');
    expect(window.rendered.map((each) => each.layers)).toEqual([
      ['layer:apply-image'],
      ['layer:fill'],
      ['layer:fill', 'layer:fill'],
    ]);
    expect(documentOf(window)?.steps).toEqual([]);
  });
});

describe('live masks', () => {
  test('builds a layer’s mask from gradients and ranges, apart from the selection', async () => {
    const { window, call, add } = await setUp();
    const { stepId } = await add('layer:adjust', { exposure: 1 });
    await call('select_area', {
      ...SELECT,
      kind: 'radial',
      how: 'add',
      xy: [0.2, 0.2, 0.6, 0.6],
      tolerance: 30,
      mask: stepId,
    });
    await call('select_area', {
      ...SELECT,
      kind: 'range',
      how: 'subtract',
      range: 'shadows',
      mask: stepId,
    });
    const step = documentOf(window)?.steps.find((each) => each.id === stepId);
    expect(step?.values.mask).toBe('area');
    expect(step?.values.maskSelection).toMatchObject({
      parts: [
        { op: 'add', shape: { kind: 'radial', feather: 30 } },
        // Kept as it was found, with what it was found by.
        {
          op: 'subtract',
          shape: {
            kind: 'pixels',
            found: { kind: 'range', select: 'shadows' },
          },
        },
      ],
    });
    // The selection is not touched.
    expect(documentOf(window)?.area).toBeUndefined();
    const other = await add('layer:adjust', { exposure: -1 });
    // Taken from a layer without a mask: from all of it.
    await call('select_area', {
      ...SELECT,
      kind: 'linear',
      how: 'subtract',
      xy: [0, 0, 0, 1],
      mask: other.stepId,
    });
    expect(
      documentOf(window)?.steps.find((each) => each.id === other.stepId)?.values
        .maskSelection,
    ).toMatchObject({ shown: true, parts: [{ op: 'subtract' }] });
    await expect(
      call('select_area', {
        ...SELECT,
        kind: 'layer',
        how: 'add',
        layerId: other.stepId,
        mask: other.stepId,
      }),
    ).rejects.toThrow('took no part');
    // Another layer's shape goes in, followed as that layer changes (RT-44).
    const logo = await add('layer:shape', {});
    await call('select_area', {
      ...SELECT,
      kind: 'layer',
      how: 'subtract',
      layerId: logo.stepId,
      mask: stepId,
    });
    expect(
      documentOf(window)?.steps.find((each) => each.id === stepId)?.values
        .maskSelection,
    ).toMatchObject({
      parts: [
        { op: 'add' },
        { op: 'subtract' },
        { op: 'subtract', shape: { kind: 'layer', id: logo.stepId } },
      ],
    });
    // The whole mask can be set too.
    await call('set_values', {
      photoId: null,
      stepId: other.stepId,
      values: {
        mask: 'area',
        maskSelection: {
          parts: [
            {
              op: 'add',
              shape: { kind: 'linear', line: { x1: 0, y1: 0, x2: 0, y2: 1 } },
            },
          ],
          modify: [{ kind: 'expand', amount: 2 }],
        },
      },
    });
    const set = documentOf(window)?.steps.find(
      (each) => each.id === other.stepId,
    );
    // With its changes, as get_photo shows them.
    expect(set?.values.maskSelection).toMatchObject({
      parts: [{ shape: { kind: 'linear' } }],
      modify: [{ kind: 'expand', amount: 2 }],
    });
  });

  test('refines a layer’s mask, or the selection, in one box only', async () => {
    const { window, call, add } = await setUp();
    const { stepId } = await add('layer:adjust', { exposure: 1 });
    await expect(
      call('selection', {
        ...USE,
        action: 'refine',
        amount: 1,
        layer: stepId,
      }),
    ).rejects.toThrow('has no mask');
    await call('select_area', {
      ...SELECT,
      kind: 'sky',
      how: 'add',
      mask: stepId,
      follows: true,
    });
    await call('selection', {
      ...USE,
      action: 'refine',
      amount: 0.5,
      refine: { contrast: 30 },
      box: [0.1, 0.3, 0.4, 0.2],
      layer: stepId,
    });
    const step = documentOf(window)?.steps.find((each) => each.id === stepId);
    expect(step?.values.maskSelection).toMatchObject({
      parts: [
        {
          shape: {
            kind: 'area',
            area: {
              parts: [{ shape: { kind: 'sky' } }],
              modify: [
                {
                  kind: 'edge',
                  radius: 0.5,
                  contrast: 30,
                  within: { x: 0.1, y: 0.3, width: 0.4, height: 0.2 },
                },
              ],
            },
          },
        },
      ],
    });
    // The selection is not touched; it takes a box the same way.
    expect(documentOf(window)?.area).toBeUndefined();
    await call('select_area', { ...SELECT, kind: 'all', how: 'replace' });
    await call('selection', {
      ...USE,
      action: 'expand',
      amount: 1,
      box: [0, 0, 0.5, 0.5],
    });
    expect(documentOf(window)?.area?.modify).toEqual([
      {
        kind: 'expand',
        amount: 1,
        within: { x: 0, y: 0, width: 0.5, height: 0.5 },
      },
    ]);
  });
});

describe('the parts of a layer’s mask', () => {
  /** A correction with the sky and a gradient taken from it, as an agent makes them. */
  async function masked() {
    const made = await setUp();
    const { call, add } = made;
    const { stepId } = await add('layer:adjust', { exposure: 1 });
    await call('select_area', {
      ...SELECT,
      kind: 'sky',
      how: 'add',
      mask: stepId,
    });
    await call('select_area', {
      ...SELECT,
      kind: 'linear',
      how: 'subtract',
      xy: [0, 0, 0, 1],
      mask: stepId,
    });
    const work = (action: string, more: Record<string, unknown> = {}) =>
      call('selection', { ...USE, action, layer: stepId, ...more });
    const read = async () => {
      const { data } = await call('get_photo', { photoId: null, detail: null });
      const layers = data.layers as { stepId?: string; mask?: unknown }[];
      return layers.find((each) => each.stepId === stepId)?.mask;
    };
    return { ...made, stepId, work, read };
  }

  test('are said one by one, each switched, combined another way, moved and taken out by its number', async () => {
    const { work, read } = await masked();
    expect(await read()).toEqual({ parts: ['sky', 'subtract linear'] });
    await work('off', { part: 1 });
    expect(await read()).toEqual({ parts: ['sky (off)', 'subtract linear'] });
    await work('on', { part: 1 });
    await work('change_part', {
      part: 2,
      how: 'intersect',
      xy: [0, 0.2, 0, 0.8],
      amount: 2,
    });
    expect(await read()).toEqual({
      parts: ['sky', 'intersect linear (soft 2)'],
    });
    await work('off');
    await work('invert');
    await work('feather', { amount: 1 });
    expect(await read()).toEqual({
      // Turned round, it shows what is outside one or the other.
      parts: ['subtract sky', 'all but linear (soft 2)'],
      off: true,
      inverted: true,
      feather: 1,
    });
    await work('invert');
    await work('take_out', { part: 2 });
    expect(await read()).toEqual({ parts: ['sky'], off: true, feather: 1 });
    await expect(work('off', { part: 2 })).rejects.toThrow('no part 2');
    await expect(
      work('change_part', { part: 1, xy: [0, 0, 1, 1] }),
    ).rejects.toThrow('takes xy');
    await expect(work('fill', { color: '#ffffff' })).rejects.toThrow(
      'leave layer out',
    );
    await work('take_out');
    expect(await read()).toBeUndefined();
  });

  test('one is found again, the edge of all of them refined, and it is the selection', async () => {
    const { window, work, read, stepId } = await masked();
    const kept = () =>
      JSON.stringify(
        documentOf(window)?.steps.find((each) => each.id === stepId)?.values
          .maskSelection,
      );
    const before = kept();
    await work('find_again', { part: 1 });
    // The same picture, looked at again: other pixels of the same sky.
    expect(kept()).not.toBe(before);
    expect(await read()).toEqual({ parts: ['sky', 'subtract linear'] });
    await expect(work('find_again', { part: 2 })).rejects.toThrow('drawn');
    await work('refine', { amount: 1.5 });
    expect(await read()).toEqual({
      parts: [
        'sky',
        'subtract linear',
        'edge of those before: {"changed":"refine","refined":{"radius":1.5}}',
      ],
    });
    await work('refine', { refine: { contrast: 20 } });
    expect(await read()).toMatchObject({
      parts: [
        'sky',
        'subtract linear',
        'edge of those before: {"changed":"refine","refined":{"radius":1.5,"contrast":20}}',
      ],
    });
    await work('select');
    expect(documentOf(window)?.area?.parts).toHaveLength(1);
    await work('mask', { how: 'subtract' });
    expect(await read()).toMatchObject({
      parts: [
        'sky',
        'subtract linear',
        expect.stringMatching(/^edge/),
        expect.stringMatching(/^subtract /),
      ],
    });
  });
});

describe('a layer for the one under it only', () => {
  test('“below” puts a correction on it, keeps a thing inside its shape, and by null both are let out', async () => {
    const { window, call, add } = await setUp();
    const logo = await add('layer:shape', {});
    const { stepId } = await add('layer:adjust', { exposure: 1 });
    const clip = (ids: string[], by: string | null, brightness = false) =>
      call('clip', { photoId: null, ids, by, hide: null, brightness });
    await clip([stepId], 'below');
    const groupOf = (id: string) =>
      documentOf(window)?.steps.find((each) => each.id === id)?.groupId;
    expect(groupOf(stepId)).toBe(groupOf(logo.stepId));
    await clip([stepId], null);
    expect(groupOf(stepId)).not.toBe(groupOf(logo.stepId));
    // Over a correction there is nothing it could be for.
    const fill = await add('layer:fill', { color: '#ff0000' });
    await expect(clip([fill.stepId], 'below')).rejects.toThrow('correction');
    await call('remove', { photoId: null, id: stepId });
    await clip([fill.stepId], 'below', true);
    const values = () =>
      documentOf(window)?.steps.find((each) => each.id === fill.stepId)?.values;
    expect(values()).toMatchObject({ mask: 'layer', maskLuminance: true });
    await clip([fill.stepId], null);
    expect(values()?.mask).toBe('none');
  });
});
