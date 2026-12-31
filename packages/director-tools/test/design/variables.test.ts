import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const NONE = {
  photoId: 'beach.jpg',
  id: null,
  layer: null,
  kind: null,
  name: null,
  values: null,
  text: null,
  replace: null,
};

const stepOf = (window: MemoryWindow, id: string) =>
  window.committed.get('beach.jpg')?.steps.find((step) => step.id === id);

describe('variables and data sets', () => {
  test('a design filled from a sheet, a row at a time', async () => {
    const window = createMemoryWindow(['beach.jpg', 'pool.png']);
    const { call, attempt } = await connectAgent(window, 'auto');
    const add = async (toolId: string, values: Record<string, string>) =>
      (
        await call('add_layer', {
          photoId: 'beach.jpg',
          toolId,
          values,
          layerId: null,
        })
      ).data.stepId as string;
    const title = await add('layer:text', { text: 'Hello' });
    const picture = await add('layer:image', {});
    const badge = await add('layer:shape', {});
    await call('variables', {
      ...NONE,
      action: 'define',
      layer: title,
      kind: 'text',
      name: 'title',
    });
    await call('variables', {
      ...NONE,
      action: 'define',
      layer: picture,
      kind: 'picture',
      name: 'photo',
    });
    await call('variables', {
      ...NONE,
      action: 'define',
      layer: badge,
      kind: 'visibility',
      name: 'badge',
    });
    // A text variable on a shape can't be.
    const wrong = await attempt('variables', {
      ...NONE,
      action: 'define',
      layer: badge,
      kind: 'text',
    });
    expect(JSON.stringify(wrong.result)).toContain('Nothing changed');
    const imported = await call('variables', {
      ...NONE,
      action: 'import',
      text: 'title,photo,badge,price\nSummer,pool,no,10\nWinter,beach.jpg,yes,12',
    });
    expect(imported.data).toMatchObject({ sets: 2, unknown: ['price'] });
    const applied = await call('variables', {
      ...NONE,
      action: 'apply',
      id: 'Data Set 1',
    });
    expect(applied.data.missing).toEqual([]);
    expect(stepOf(window, title)?.values.text).toBe('Summer');
    expect(stepOf(window, picture)?.values.photos).toEqual(['pool.png']);
    expect(stepOf(window, badge)?.enabled).toBe(false);
    const photo = await call('get_photo', {
      photoId: 'beach.jpg',
      detail: null,
    });
    expect(photo.data.variables).toHaveLength(3);
    expect(photo.data.dataSets[1]).toMatchObject({
      name: 'Data Set 2',
      values: { title: 'Winter', photo: 'beach.jpg', badge: true },
    });
  });

  test('takes an id or a name, and says what it needs', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    await expect(
      call('variables', { ...NONE, action: 'apply' }),
    ).rejects.toThrow('apply takes `id`');
    await expect(
      call('variables', { ...NONE, action: 'define' }),
    ).rejects.toThrow('define takes `layer` and `kind`');
  });
});
