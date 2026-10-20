import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

describe('Select › Same', () => {
  test('select with same picks every thing alike, and Global Edit finds the shape at any size', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const star = async (fill: string, width: number) =>
      (
        await call('add_layer', {
          photoId: null,
          toolId: 'layer:shape',
          values: {
            shape: 'star',
            fill,
            placement: { x: 0.1, y: 0.1, width, height: width, rotation: 0 },
          },
          layerId: null,
        })
      ).data.stepId as string;
    const red = await star('#ff0000', 0.2);
    const big = await star('#ff0000', 0.5);
    const blue = await star('#0000ff', 0.3);

    const fill = await call('select', { photoId: null, id: red, same: 'fill' });
    expect(fill.data).toMatchObject({ selected: red, picked: [red, big] });
    expect(window.picked.get('beach.jpg')).toEqual([red, big]);

    const shape = await call('select', {
      photoId: null,
      id: blue,
      same: 'shape',
    });
    expect(shape.data.picked).toEqual([red, big, blue]);

    await expect(
      call('select', { photoId: null, id: red, same: 'font' }),
    ).rejects.toThrow(/no font/);
  });
});
