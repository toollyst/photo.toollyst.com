import { areaBox, marginOf, stepHoles } from '@photo/doc';
import type { Area } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const stepsOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps ?? [];

const FRAME = { width: 1600, height: 1200 };

const retouch = (args: Record<string, unknown>) => ({
  photoId: null,
  strokes: null,
  box: null,
  by: null,
  stepId: null,
  ...args,
});

describe('retouching', () => {
  test('removes what is in a box with a content-aware fill masked to it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const { data } = await call(
      'retouch',
      retouch({ kind: 'remove', box: [0.4, 0.3, 0.2, 0.25] }),
    );
    expect(data).toMatchObject({ changed: true, proposed: true });
    const [step] = stepsOf(window);
    expect(step).toMatchObject({
      id: data.stepId,
      toolId: 'layer:inpaint',
      values: { fill: 'model', mask: 'area' },
    });
    // The box, and as far past it as past what a hand selects.
    expect(marginOf(step.values)).toBeCloseTo(1.2, 6);
    expect(areaBox(step.values.maskSelection as Area, FRAME)?.x).toBeCloseTo(
      0.4 - 0.009,
      3,
    );
  });

  test('moves what is in a box, `by` kept as a share of the shorter side', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const { data } = await call(
      'retouch',
      retouch({ kind: 'move', box: [0.1, 0.2, 0.2, 0.2], by: [0.3, -0.1] }),
    );
    expect(data).toMatchObject({ changed: true, did: 'Content-aware move' });
    // 1600 × 1200: 0.3 of the width is 40% of the shorter side.
    expect(stepsOf(window)[0]).toMatchObject({
      toolId: 'layer:patch',
      values: { mode: 'move', byX: 40, byY: -10, mask: 'area' },
    });
    await expect(
      call('retouch', retouch({ kind: 'patch', box: [0.1, 0.2, 0.2, 0.2] })),
    ).rejects.toThrow(/by/);
  });

  test('puts what it moves down larger, turned and in its own light, as it is said', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const box = [0.1, 0.2, 0.2, 0.2];
    await call(
      'retouch',
      retouch({
        kind: 'move',
        box,
        by: [0.3, 0],
        put: { width: -60, height: 60, angle: 25, light: 0, fill: 'texture' },
      }),
    );
    expect(stepsOf(window)[0].values).toMatchObject({
      byX: 40,
      scaleX: -60,
      scaleY: 60,
      turn: 25,
      match: 0,
      fill: 'texture',
      spare: 1.2,
    });
    // Larger where it is: nowhere else to go.
    await call(
      'retouch',
      retouch({ kind: 'extend', box, put: { width: 150, height: 150 } }),
    );
    expect(stepsOf(window).at(-1)?.values).toMatchObject({
      mode: 'extend',
      byX: 0,
      scaleX: 150,
      match: 100,
    });
    await expect(
      call(
        'retouch',
        retouch({ kind: 'patch', box, by: [0.1, 0], put: { angle: 5 } }),
      ),
    ).rejects.toThrow(/put/);
    await expect(
      call('retouch', retouch({ kind: 'move', box, put: { light: 5 } })),
    ).rejects.toThrow(/by/);
  });

  test('with no box or strokes, removes or moves the selection', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    await expect(call('retouch', retouch({ kind: 'remove' }))).rejects.toThrow(
      /select/,
    );
    await call('select_area', {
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
      kind: 'subject',
      how: 'replace',
    });
    const removed = await call('retouch', retouch({ kind: 'remove' }));
    await call('retouch', retouch({ kind: 'move', by: [0.25, 0] }));
    const [fill, patch] = stepsOf(window).filter((step) =>
      step.toolId.match(/inpaint|patch/),
    );
    expect(fill).toMatchObject({
      id: removed.data.stepId,
      toolId: 'layer:inpaint',
      values: { fill: 'model', mask: 'area' },
    });
    expect(patch).toMatchObject({
      toolId: 'layer:patch',
      values: { mode: 'move', mask: 'area' },
    });
    // The subject drawn once for each: what is found isn't asked for again.
    expect(JSON.stringify(fill.values.maskSelection)).toContain('"mask-1"');
  });

  test('fills from the texture around, with nothing to download', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    await call(
      'retouch',
      retouch({
        kind: 'fill',
        strokes: [{ points: [0.5, 0.5], size: 4, from: null }],
      }),
    );
    expect(stepsOf(window)[0]).toMatchObject({
      toolId: 'layer:inpaint',
      values: { fill: 'texture', mask: 'area' },
    });
    expect(marginOf(stepsOf(window)[0].values)).toBe('brush');
  });

  test('clones with soft strokes from their source, and adds more to the same layer', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const stroke = { points: [0.5, 0.5, 0.6, 0.5], size: 3, from: [0.2, 0.5] };
    const first = (
      await call('retouch', retouch({ kind: 'clone', strokes: [stroke] }))
    ).data;
    await call(
      'retouch',
      retouch({
        kind: 'clone',
        strokes: [{ ...stroke, points: [0.7, 0.7] }],
        stepId: first.stepId,
      }),
    );
    const steps = stepsOf(window);
    expect(steps).toHaveLength(1);
    expect(steps[0].values.strokes).toEqual([
      {
        erase: false,
        size: 3,
        points: [0.5, 0.5, 0.6, 0.5],
        soft: 50,
        from: { x: 0.2, y: 0.5 },
      },
      {
        erase: false,
        size: 3,
        points: [0.7, 0.7],
        soft: 50,
        from: { x: 0.2, y: 0.5 },
      },
    ]);
  });

  test('heals spots without a source, and burns with the dodge layer', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    await call(
      'retouch',
      retouch({
        kind: 'spot',
        strokes: [{ points: [0.3, 0.3], size: 2, from: [0.1, 0.1] }],
      }),
    );
    await call(
      'retouch',
      retouch({
        kind: 'burn',
        strokes: [{ points: [0.5, 0.5, 0.5, 0.9], size: 10, from: null }],
      }),
    );
    const [spot, burn] = stepsOf(window);
    expect(spot.toolId).toBe('layer:heal');
    // Spot healing finds its own source, and keeps it with the stroke.
    expect(spot.values.strokes).toEqual([
      {
        erase: false,
        size: 2,
        points: [0.3, 0.3],
        soft: 50,
        from: { x: 0.32, y: 0.3 },
        found: 1,
      },
    ]);
    // What it does is the stroke's: the next may lighten on the same layer.
    expect(burn.toolId).toBe('layer:dodge');
    expect(burn.values.strokes).toMatchObject([{ tone: 'burn' }]);
  });

  test('goes under the photo’s adjustments and what is laid on it, on one layer with a hand’s, or over all of it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const add = (toolId: string, values: Record<string, string | number>) =>
      call('add_layer', { photoId: null, toolId, values, layerId: null });
    await add('layer:adjust', { exposure: 0.4 });
    await add('layer:text', { text: 'Title' });
    const spot = (x: number, more: object = {}) =>
      call(
        'retouch',
        retouch({
          kind: 'spot',
          strokes: [{ points: [x, 0.9], size: 2, from: null }],
          ...more,
        }),
      );
    const first = (await spot(0.3)).data.stepId;
    expect((await spot(0.6)).data.stepId).toBe(first);
    expect(stepsOf(window)[0]).toMatchObject({ id: first });
    expect(stepsOf(window)[0].values.strokes).toHaveLength(2);
    const over = (await spot(0.1, { on: 'top' })).data.stepId;
    expect(stepsOf(window).at(-1)?.id).toBe(over);
    // The picture selected alone; nothing selected, it says so.
    await expect(spot(0.5, { on: 'layer' })).rejects.toThrow(/Select/);
  });

  test('makes a fill larger, and takes back what it did', async () => {
    const window = createMemoryWindow();
    // What two of them share is nothing: each goes past the other's edge.
    window.shares = async ({ parts }) =>
      parts.at(-1)?.op === 'intersect' ? 0 : 0.01;
    const { call } = await connectAgent(window);
    const stroke = (x: number, size = 6) => [
      { points: [x, 0.5, x + 0.05, 0.5], size, from: null },
    ];
    const { stepId } = (
      await call('retouch', retouch({ kind: 'remove', strokes: stroke(0.3) }))
    ).data;
    // Past its edge, it is the same hole made wider.
    const wider = await call(
      'retouch',
      retouch({ kind: 'remove', strokes: stroke(0.34) }),
    );
    expect(wider.data.stepId).toBe(stepId);
    const strokes = () =>
      stepHoles(stepsOf(window)[0])?.strokes.map(({ erase }) => erase);
    expect(strokes()).toEqual([false, false]);
    await call(
      'retouch',
      retouch({ kind: 'remove', strokes: stroke(0.34, 1), stepId, back: true }),
    );
    expect(strokes()).toEqual([false, false, true]);
    await call(
      'retouch',
      retouch({ kind: 'remove', strokes: stroke(0.32, 1), back: true }),
    );
    expect(strokes()).toEqual([false, false, true, true]);
    await expect(
      call(
        'retouch',
        retouch({ kind: 'clone', strokes: stroke(0.3), back: true }),
      ),
    ).rejects.toThrow(/Nothing of that kind/);
  });

  test('on a canvas with no photo it goes over all that shows', async () => {
    const window = createMemoryWindow();
    window.blanks.add('beach.jpg');
    const { call } = await connectAgent(window);
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: {},
      layerId: null,
    });
    const { data } = await call(
      'retouch',
      retouch({ kind: 'remove', box: [0.4, 0.4, 0.1, 0.1] }),
    );
    expect(stepsOf(window).at(-1)?.id).toBe(data.stepId);
  });

  test('a field that takes null may be left out, at any depth, as help says', async () => {
    // As an agent wrote them in a script (bench, 2026-10-22): help shows
    // `from?` and `color?`, and the calls failed for leaving them out.
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const { data } = await call('run', {
      code: `return await photo.retouch({ kind: "spot", strokes: [{ points: [0.3, 0.3], size: 2 }] });`,
    });
    expect(JSON.stringify(data)).not.toContain('error');
    const [spot] = stepsOf(window);
    expect(spot.toolId).toBe('layer:heal');
    const changed = await call('run', {
      code: `return await photo.setValues({ stepId: ${JSON.stringify(spot.id)}, values: { strokes: [{ points: [0.6, 0.6], size: 8, erase: false }] } });`,
    });
    expect(JSON.stringify(changed.data)).not.toContain('error');
    expect(stepsOf(window)[0].values.strokes).toMatchObject([
      { points: [0.6, 0.6], size: 8 },
    ]);
  });

  test('a clone set again keeps its source, and remove takes a stepId too', async () => {
    // As an agent did it (bench, 2026-10-22): set_values on a clone's
    // strokes dropped each stroke's source, so the clone copied from itself.
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const { data } = await call(
      'retouch',
      retouch({
        kind: 'clone',
        strokes: [{ points: [0.3, 0.3], size: 6, from: [0.2, 0.3] }],
      }),
    );
    await call('run', {
      code: `await photo.setValues({ stepId: ${JSON.stringify(data.stepId)}, values: { strokes: [{ points: [0.3, 0.3], size: 10, from: [0.15, 0.3] }, { points: [0.5, 0.5], size: 4, from: { x: 0.4, y: 0.5 } }] } });`,
    });
    expect(stepsOf(window)[0].values.strokes).toEqual([
      { erase: false, size: 10, points: [0.3, 0.3], from: { x: 0.15, y: 0.3 } },
      { erase: false, size: 4, points: [0.5, 0.5], from: { x: 0.4, y: 0.5 } },
    ]);
    const removed = await call('run', {
      code: `return await photo.remove({ stepId: ${JSON.stringify(data.stepId)} });`,
    });
    expect(JSON.stringify(removed.data)).not.toContain('error');
    expect(stepsOf(window)).toEqual([]);
  });

  test('says what is missing or does not fit', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    await expect(
      call(
        'retouch',
        retouch({
          kind: 'heal',
          strokes: [{ points: [0.3, 0.3], size: 2, from: null }],
        }),
      ),
    ).rejects.toThrow('needs "from"');
    await expect(call('retouch', retouch({ kind: 'remove' }))).rejects.toThrow(
      'box or strokes',
    );
    const dodge = (
      await call(
        'retouch',
        retouch({
          kind: 'dodge',
          strokes: [{ points: [0.5, 0.5], size: 5, from: null }],
        }),
      )
    ).data;
    await expect(
      call(
        'retouch',
        retouch({
          kind: 'clone',
          strokes: [{ points: [0.5, 0.5], size: 5, from: [0.1, 0.1] }],
          stepId: dodge.stepId,
        }),
      ),
    ).rejects.toThrow('not a clone layer');
  });

  test('clones from another open photo, as that is cropped then, on a layer of its own', async () => {
    const window = createMemoryWindow(['beach.jpg', 'sky.jpg']);
    const { call } = await connectAgent(window);
    const stroke = { points: [0.5, 0.5], size: 5, from: [0.2, 0.3] };
    const from = (fromPhoto: string | null, more: object = {}) =>
      call(
        'retouch',
        retouch({
          photoId: 'beach.jpg',
          kind: 'clone',
          strokes: [stroke],
          fromPhoto,
          ...more,
        }),
      );
    // The photo itself is no other.
    const { data: self } = await from(null);
    expect((await from('beach.jpg')).data.stepId).toBe(self.stepId);
    // A photo cropped to half of its height is half as short.
    await call('add_layer', {
      photoId: 'sky.jpg',
      toolId: 'layer:crop',
      values: {
        area: { x: 0, y: 0.25, width: 1, height: 0.5 },
        aspect: 'free',
      },
      layerId: null,
    });
    const { data } = await from('sky.jpg');
    const again = await from('sky.jpg');
    expect(again.data.stepId).toBe(data.stepId);
    const [own, other, ...more] = stepsOf(window);
    expect(more).toEqual([]);
    expect(own.values.photos ?? []).toEqual([]);
    expect(other).toMatchObject({
      id: data.stepId,
      toolId: 'layer:clone',
      values: { photos: ['sky.jpg'], photoSize: 50 },
    });
    expect(other.values.strokes).toMatchObject([
      { from: { x: 0.2, y: 0.3 } },
      { from: { x: 0.2, y: 0.3 } },
    ]);
    expect(String(other.values.photoLay)).not.toBe('');
    // Read, it says so in the same word.
    const read = (id: string) =>
      call('get_photo', { photoId: 'beach.jpg', detail: id });
    expect((await read(other.id)).data).toMatchObject({ fromPhoto: 'sky.jpg' });
    expect((await read(own.id)).data).not.toHaveProperty('fromPhoto');

    await expect(from('gone.jpg')).rejects.toThrow('no photo gone.jpg');
    await expect(from('sky.jpg', { stepId: own.id })).rejects.toThrow(
      'leave stepId out',
    );
    await expect(
      from('sky.jpg', { plane: [0.4, 0, 0.6, 0, 1, 1, 0, 1] }),
    ).rejects.toThrow('of this photo');
    await expect(from('sky.jpg', { kind: 'spot' })).rejects.toThrow(
      'for clone and heal',
    );
  });

  test('clones along a plane, Vanishing Point, kept on the layer', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const stroke = { size: 5, points: [0.5, 0.9], from: [0.5, 0.4] };
    const { data } = await call(
      'retouch',
      retouch({
        kind: 'clone',
        strokes: [stroke],
        plane: [0.4, 0, 0.6, 0, 1, 1, 0, 1],
      }),
    );
    expect(stepsOf(window).find((s) => s.id === data.stepId)).toMatchObject({
      toolId: 'layer:clone',
      values: {
        planeTop: { x1: 0.4, y1: 0, x2: 0.6, y2: 0 },
        planeBottom: { x1: 0, y1: 1, x2: 1, y2: 1 },
      },
    });
    await expect(
      call(
        'retouch',
        retouch({
          kind: 'clone',
          strokes: [stroke],
          plane: [0, 0, 1, 1, 1, 0, 0, 1],
        }),
      ),
    ).rejects.toThrow(/bulge/);
    await expect(
      call(
        'retouch',
        retouch({
          kind: 'dodge',
          strokes: [stroke],
          plane: [0, 0, 1, 0, 1, 1, 0, 1],
        }),
      ),
    ).rejects.toThrow(/plane is for/);
    // A box moved along it, the plane kept on its layer too.
    const moved = await call(
      'retouch',
      retouch({
        kind: 'extend',
        box: [0.45, 0.3, 0.1, 0.1],
        by: [0, 0.5],
        plane: [0.4, 0, 0.6, 0, 1, 1, 0, 1],
      }),
    );
    expect(
      stepsOf(window).find((s) => s.id === moved.data.stepId)?.values,
    ).toMatchObject({ mode: 'extend', planeTop: { x1: 0.4 } });
  });
});
