import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const NONE = {
  photoId: null,
  guides: null,
  layout: null,
  ids: null,
  grid: null,
  settings: null,
  perspective: null,
};

describe('guides', () => {
  test('guides in units at the resolution, a layout, the grid', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    await call('guides', {
      ...NONE,
      action: 'settings',
      settings: { units: 'mm', ppi: 254 },
    });
    // 254 pixels an inch: 10 mm is 100 px; 50% of the width.
    const added = await call('guides', {
      ...NONE,
      action: 'add',
      guides: [
        { axis: 'x', at: '10mm' },
        { axis: 'y', at: '50%' },
      ],
    });
    const { layout } = added.data;
    expect(layout.units).toBe('mm');
    expect(layout.ppi).toBe(254);
    expect(layout.guides.map((g: { at: number }) => g.at)[0]).toBeCloseTo(100);
    const [first] = layout.guides;
    const moved = await call('guides', {
      ...NONE,
      action: 'move',
      ids: [first.id],
      guides: [{ axis: 'x', at: 120 }],
    });
    expect(moved.data.layout.guides[0].at).toBe(120);
    // A bleed of 3 mm: 30 px at 254 pixels an inch.
    const bled = await call('guides', {
      ...NONE,
      action: 'settings',
      settings: { bleed: '3mm' },
    });
    expect(bled.data.layout.bleed).toBeCloseTo(30);
    const laid = await call('guides', {
      ...NONE,
      action: 'layout',
      layout: { columns: 2, clear: true },
    });
    expect(
      laid.data.layout.guides.map((g: { axis: string }) => g.axis),
    ).toEqual(['x', 'x', 'x']);
    const grid = await call('guides', {
      ...NONE,
      action: 'grid',
      grid: { every: '1in', subdivisions: 4 },
    });
    expect(grid.data.layout.grid).toEqual({
      every: 254,
      subdivisions: 4,
      visible: true,
    });
    const photo = await call('get_photo', { photoId: null, detail: null });
    expect(photo.data.layout.grid.every).toBe(254);
    await expect(
      call('guides', {
        ...NONE,
        action: 'add',
        guides: [{ axis: 'x', at: 'wide' }],
      }),
    ).rejects.toThrow('"wide" is no length.');
  });

  test('a perspective grid, and layers put on its planes and taken off', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const set = await call('guides', {
      ...NONE,
      action: 'perspective',
      perspective: { points: 2, cell: 40 },
    });
    const grid = set.data.layout.perspective;
    expect(grid).toMatchObject({ points: 2, cell: 40, visible: true });
    expect(grid.right.y).toBe(grid.left.y);
    const shape = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: null,
        layerId: null,
      })
    ).data.stepId as string;
    const reshape = {
      photoId: null,
      ids: [shape],
      flip: null,
      skew: null,
      corners: null,
      warp: null,
    };
    const on = await call('reshape', {
      ...reshape,
      plane: { on: 'right', x: 1, y: 0, width: 3, height: 2, depth: null },
    });
    expect(on.data.did).toBe('Attach to perspective');
    const values = async () =>
      (await call('get_photo', { photoId: null, detail: shape })).data;
    expect(JSON.stringify(await values())).toContain('"warp":"perspective"');
    await call('reshape', {
      ...reshape,
      plane: { on: 'off', x: 0, y: 0, width: null, height: null, depth: null },
    });
    expect(JSON.stringify(await values())).not.toContain('perspective');
    const gone = await call('guides', {
      ...NONE,
      action: 'perspective',
    });
    expect(gone.data.layout.perspective).toBeUndefined();
    await expect(
      call('reshape', {
        ...reshape,
        plane: {
          on: 'left',
          x: 0,
          y: 0,
          width: null,
          height: null,
          depth: null,
        },
      }),
    ).rejects.toThrow('no perspective grid');
  });
});
