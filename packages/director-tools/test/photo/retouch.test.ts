import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const stepsOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps ?? [];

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
      values: {
        fill: 'model',
        mask: 'rect',
        maskArea: { x: 0.4, y: 0.3, width: 0.2, height: 0.25 },
      },
    });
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
      values: { mode: 'move', byX: 40, byY: -10, mask: 'rect' },
    });
    await expect(
      call('retouch', retouch({ kind: 'patch', box: [0.1, 0.2, 0.2, 0.2] })),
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
      values: { fill: 'model', mask: 'pixels', maskImage: 'mask-1' },
    });
    expect(patch).toMatchObject({
      toolId: 'layer:patch',
      values: { mode: 'move', mask: 'pixels' },
    });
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
      values: { fill: 'texture', mask: 'brush' },
    });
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
    // Spot healing finds its own source.
    expect(spot.values.strokes).toEqual([
      { erase: false, size: 2, points: [0.3, 0.3], soft: 50 },
    ]);
    expect(burn).toMatchObject({
      toolId: 'layer:dodge',
      values: { mode: 'burn' },
    });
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
