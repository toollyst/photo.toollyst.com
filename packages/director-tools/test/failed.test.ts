import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

describe('get_photo', () => {
  test('says which steps could not be drawn, and why', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const read = async () =>
      (await call('get_photo', { photoId: null, detail: null })).data;
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: null,
        layerId: null,
      })
    ).data;
    expect((await read()).failed).toBeUndefined();
    window.errors.set('beach.jpg', {
      [stepId]: 'This pattern’s picture is missing.',
      gone: 'A step no longer there.',
    });
    expect((await read()).failed).toEqual([
      { stepId, error: 'This pattern’s picture is missing.' },
    ]);
    expect((await read()).uncalculated).toBeUndefined();
    window.uncalculated.set('beach.jpg', 'Out of memory.');
    expect((await read()).uncalculated).toBe('Out of memory.');
  });
});
