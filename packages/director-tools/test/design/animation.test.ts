// Photoshop's frame animation as a tool: as many frames as the person
// makes, memory the only limit, and past 50 the results say only some.

import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const NONE = {
  photoId: null,
  index: null,
  to: null,
  count: null,
  frame: null,
  settings: null,
};

describe('animation', () => {
  test('has no cap on frames, their place or how many are tweened, and says only what it touched past 50', async () => {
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
    let added: { count?: number; frames: { index: number }[] } = {
      frames: [],
    };
    for (let n = 0; n < 250; n++) {
      added = (await call('animation', { ...NONE, action: 'add' }))
        .data as typeof added;
    }
    // Past 50, an edit says only the frames it touched, and how many there are.
    expect(added.count).toBe(251);
    expect(added.frames.map((frame) => frame.index)).toEqual([250]);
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
    expect(tweened.data.count).toBe(551);
    expect((tweened.data.frames as unknown[]).length).toBe(300);
    // "list" pages them by index and count.
    const page = await call('animation', {
      ...NONE,
      action: 'list',
      index: 390,
      count: 2,
    });
    const frames = page.data.frames as {
      index: number;
      changes: { dx?: number }[];
    }[];
    expect(frames.map((frame) => frame.index)).toEqual([390, 391]);
    expect(frames[0].changes[0].dx).toBeCloseTo(0.25, 2);
    expect(page.data).toMatchObject({ count: 551, next: 392 });
    const first = await call('animation', { ...NONE, action: 'list' });
    expect((first.data.frames as unknown[]).length).toBe(50);
  }, 60_000);
});
