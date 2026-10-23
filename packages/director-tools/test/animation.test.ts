// Photoshop's frame animation as a tool: as many frames as the person
// makes, memory the only limit.

import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

const NONE = {
  photoId: null,
  index: null,
  to: null,
  count: null,
  frame: null,
  settings: null,
};

describe('animation', () => {
  test('has no cap on frames, their place or how many are tweened', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: { shape: 'rect' },
        layerId: null,
      })
    ).data;
    let made = 0;
    for (let n = 0; n < 250; n++) {
      made = (
        (await call('animation', { ...NONE, action: 'add' })).data
          .frames as unknown[]
      ).length;
    }
    expect(made).toBe(251);
    await call('animation', {
      ...NONE,
      action: 'set',
      index: 240,
      frame: {
        delay: null,
        changes: [
          { id: stepId, hidden: null, dx: 0.5, dy: null, opacity: null },
        ],
        clear: null,
      },
    });
    const tweened = await call('animation', {
      ...NONE,
      action: 'tween',
      index: 239,
      to: 240,
      count: 300,
    });
    const frames = tweened.data.frames as { changes: { dx?: number }[] }[];
    expect(frames).toHaveLength(551);
    expect(frames[390].changes[0].dx).toBeCloseTo(0.25, 2);
  }, 60_000);
});
