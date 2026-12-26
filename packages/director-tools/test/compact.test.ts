import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

/** Text placed anywhere, in a box. */
const text = (words: string, placement: ReturnType<typeof box>, more = {}) => ({
  toolId: 'layer:text',
  values: { text: words, position: 'free', placement, ...more },
  layerId: null,
});

describe('reading a photo at the detail asked', () => {
  test('a line per step by default, the changed values for "layers", one in full by id', async () => {
    const { call } = await connectAgent(createMemoryWindow(), 'auto');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:adjust',
        values: { brightness: 20 },
        layerId: null,
      })
    ).data;
    const { layerId } = (
      await call('add_layer', {
        photoId: null,
        ...text('Hello', box(0.1, 0.1, 0.5, 0.2)),
      })
    ).data;

    const summary = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    expect(summary.layers).toEqual([
      {
        stepId,
        toolId: 'layer:adjust',
        summary: expect.stringContaining('20'),
      },
      {
        groupId: layerId,
        kind: 'layer',
        name: 'Text',
        contains: [
          {
            stepId: expect.any(String),
            toolId: 'layer:text',
            summary: '“Hello”',
          },
        ],
      },
    ]);
    expect(summary).not.toHaveProperty('canvas');
    expect(summary).not.toHaveProperty('export');

    const layers = (
      await call('get_photo', { photoId: null, detail: 'layers' })
    ).data;
    // Only what differs from the tool's defaults.
    expect(layers.layers[0].values).toEqual({ brightness: 20 });
    expect(layers.layers[1].contains[0].values).toEqual({
      text: 'Hello',
      position: 'free',
      placement: box(0.1, 0.1, 0.5, 0.2),
    });

    const one = (await call('get_photo', { photoId: null, detail: stepId }))
      .data;
    expect(one).toMatchObject({ stepId, values: { brightness: 20 } });
    expect(Object.keys(one.values).length).toBeGreaterThan(3);
    const layer = (await call('get_photo', { photoId: null, detail: layerId }))
      .data;
    expect(layer).toMatchObject({
      groupId: layerId,
      settings: { toolId: 'layer:board', values: { opacity: 100 } },
      contains: [{ values: { text: 'Hello', color: '#ffffff' } }],
    });
    await expect(
      call('get_photo', { photoId: null, detail: 'nope' }),
    ).rejects.toThrow('no step or group nope');
  });

  test('a mask’s parts are said once, as parts; a value that is no mask is a value whatever it is called', async () => {
    const { call } = await connectAgent(createMemoryWindow(), 'auto');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:mirror',
        values: {
          keep: 'quad',
          mask: 'area',
          maskSelection: {
            parts: [
              { op: 'add', shape: { kind: 'sky' } },
              { op: 'subtract', shape: { kind: 'subject' } },
            ],
            feather: 0,
            invert: false,
          },
        },
        layerId: null,
      })
    ).data;
    const [layer] = (
      await call('get_photo', { photoId: null, detail: 'layers' })
    ).data.layers;
    expect(layer.values).toEqual({ keep: 'quad', mask: 'area' });
    expect(layer.mask.parts).toHaveLength(2);
    const changed = (
      await call('set_values', {
        photoId: null,
        stepId,
        values: { keep: 'left' },
        props: null,
      })
    ).data;
    expect(JSON.stringify(changed)).toContain('"keep":"left"');
  });
});

describe('what an edit says back', () => {
  test('only what changed: added, edited with its values, moved, removed', async () => {
    const { call } = await connectAgent(createMemoryWindow());
    const a = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:adjust',
        values: null,
        layerId: null,
      })
    ).data;
    expect(a).toEqual({
      changed: true,
      photoId: 'beach.jpg',
      did: expect.any(String),
      proposed: true,
      stepId: a.stepId,
      added: [
        {
          stepId: a.stepId,
          toolId: 'layer:adjust',
          summary: expect.any(String),
        },
      ],
    });
    const b = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:blur',
        values: null,
        layerId: null,
      })
    ).data;
    const set = (
      await call('set_values', {
        photoId: null,
        stepId: a.stepId,
        values: { contrast: 15 },
      })
    ).data;
    expect(set.edited).toEqual([
      expect.objectContaining({ stepId: a.stepId, set: { contrast: 15 } }),
    ]);
    const moved = (
      await call('move', { photoId: null, id: a.stepId, direction: 'up' })
    ).data;
    expect(moved.moved).toEqual([expect.any(String)]);
    const hidden = (
      await call('set_hidden', { photoId: null, id: b.stepId, hidden: true })
    ).data;
    expect(hidden.edited).toEqual([
      expect.objectContaining({ stepId: b.stepId, hidden: true }),
    ]);
    const removed = (await call('remove', { photoId: null, id: b.stepId }))
      .data;
    expect(removed.removed).toEqual([b.stepId]);
  });

  test('a layer’s groupId sets the layer’s own opacity', async () => {
    const { call } = await connectAgent(createMemoryWindow(), 'auto');
    const { layerId } = (
      await call('add_layer', {
        photoId: null,
        ...text('Hi', box(0.1, 0.1, 0.5, 0.2)),
      })
    ).data;
    const set = (
      await call('set_values', {
        photoId: null,
        stepId: layerId,
        values: { opacity: 40 },
      })
    ).data;
    expect(set.edited).toEqual([
      expect.objectContaining({
        toolId: 'layer:board',
        set: { opacity: 40 },
      }),
    ]);
  });
});

describe('checking a photo by its numbers', () => {
  test('a tidy poster has nothing to say but its colors and tones', async () => {
    const window = createMemoryWindow([]);
    const { call } = await connectAgent(window, 'auto');
    await call('new_canvas', {
      width: 1080,
      height: 1350,
      background: '#1d3557',
      name: 'Poster',
      pages: null,
      gap: null,
    });
    await call('add_layer', {
      photoId: null,
      ...text('Summer', box(0.1, 0.1, 0.8, 0.2), { color: '#ffffff' }),
    });
    const { data } = await call('check', { photoId: null });
    expect(data).toMatchObject({
      size: { width: 1080, height: 1350 },
      findings: [],
      tone: { mean: expect.any(Number) },
    });
    expect(data.colors[0]).toMatch(/^#1d3557 \d+%$/);
  });

  test('finds text off the canvas, text over text, low contrast and a crowded edge', async () => {
    const window = createMemoryWindow([]);
    const { call } = await connectAgent(window);
    await call('new_canvas', {
      width: 1000,
      height: 1000,
      background: '#ffffff',
      name: null,
      pages: null,
      gap: null,
    });
    const add = async (values: ReturnType<typeof text>) =>
      (await call('add_layer', { photoId: null, ...values })).data
        .stepId as string;
    const pale = await add(
      text('Pale', box(0.1, 0.1, 0.4, 0.1), { color: '#eeeeee' }),
    );
    const over = await add(
      text('Over', box(0.3, 0.15, 0.4, 0.1), { color: '#000000' }),
    );
    const cut = await add(
      text('Cut', box(0.8, 0.5, 0.4, 0.1), { color: '#000000' }),
    );
    const near = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: { placement: box(0.01, 0.8, 0.1, 0.1), fill: '#e11d48' },
        layerId: null,
      })
    ).data.stepId;
    const { data, bytes } = await call('check', { photoId: null });
    // The checks see what is proposed, before the person accepts it.
    expect(data.proposed).toBe(true);
    expect(data.findings).toEqual(
      expect.arrayContaining([
        { issue: 'clipped', id: cut, off: 50, what: '“Cut”' },
        {
          issue: 'overlap',
          ids: [pale, over],
          share: 25,
          what: ['“Pale”', '“Over”'],
        },
        { issue: 'edge', id: near, gap: 1, what: expect.any(String) },
        {
          issue: 'contrast',
          id: pale,
          what: '“Pale”',
          ratio: 1.2,
          needs: 3,
        },
      ]),
    );
    expect(data.findings).toHaveLength(4);
    // Small enough to call after every change.
    expect(bytes).toBeLessThan(900);
  });
});
