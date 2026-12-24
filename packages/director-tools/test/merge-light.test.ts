import type { JsonObject } from '@photo/director-mcp';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

/*
 * Merging a bracket's light as an agent does it: the RAWs' camera data is
 * read as the photos join the merge, however it is asked for.
 */

const stackOf = (window: ReturnType<typeof createMemoryWindow>) =>
  window.committed
    .get('beach.jpg')
    ?.steps.find((step) => step.toolId === 'layer:stack');

const add = (values: JsonObject) => ({
  photoId: 'beach.jpg',
  toolId: 'layer:stack',
  layerId: null,
  values,
});

const PHOTOS = ['beach.jpg', 'dark.jpg'];
const other = 'dark.jpg';

describe('HDR (keeps the light)', () => {
  test('add_layer and set_values read the camera data the merge needs', async () => {
    const window = createMemoryWindow(PHOTOS);
    const { call } = await connectAgent(window, 'auto');
    const cameras = [{ photo: other, data: `camera-${other}` }];
    await call('add_layer', add({ mode: 'light', photos: [other] }));
    expect(stackOf(window)?.values.cameras).toEqual(cameras);
    expect(window.committed.get('beach.jpg')?.steps[0]).toMatchObject({
      toolId: 'layer:raw',
      values: { linear: 'camera-beach.jpg' },
    });
    // One undo takes the merge and the RAW step back.
    await call('undo', { photoId: 'beach.jpg', redo: false });
    expect(window.committed.get('beach.jpg')?.steps).toEqual([]);

    await call('add_layer', add({ mode: 'median', photos: [other] }));
    expect(stackOf(window)?.values.cameras).toEqual([]);
    for (const [values, props] of [
      [{ mode: 'light' }, null],
      [null, { 'layer.mode': 'light' }],
    ]) {
      const { data } = await call('set_values', {
        photoId: 'beach.jpg',
        stepId: stackOf(window)?.id ?? null,
        values,
        props,
      });
      expect(data.changed).toBe(true);
      expect(stackOf(window)?.values).toMatchObject({ mode: 'light', cameras });
      await call('undo', { photoId: 'beach.jpg', redo: false });
      expect(stackOf(window)?.values.mode).toBe('median');
    }
  });

  test('says which photo’s RAW can’t be read, and changes nothing', async () => {
    const window = createMemoryWindow(PHOTOS);
    const { call } = await connectAgent(window, 'auto');
    window.rawGone.add(other);
    await expect(
      call('add_layer', add({ mode: 'light', photos: [other] })),
    ).rejects.toThrow(`photo ${other} can't be read`);
    expect(window.committed.get('beach.jpg')?.steps ?? []).toEqual([]);
  });
});
