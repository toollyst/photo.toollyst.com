import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const start = async () => {
  const window = createMemoryWindow();
  return { window, agent: await connectAgent(window, 'auto') };
};

describe('color_samples', () => {
  test('pins places, reads them, and takes them away', async () => {
    const { agent } = await start();
    const { data } = await agent.call('color_samples', {
      photoId: null,
      action: 'add',
      points: [
        { x: 0.25, y: 0.5 },
        { x: 0.75, y: 0.5 },
      ],
    });
    expect(data).toMatchObject({
      size: 1,
      samples: [{ at: [0.25, 0.5] }, { at: [0.75, 0.5] }],
    });
    await agent.call('color_samples', {
      photoId: null,
      action: 'size',
      size: 5,
    });
    const read = await agent.call('sample', {
      photoId: null,
      points: null,
      size: null,
      region: null,
      upTo: null,
      pinned: true,
    });
    const samples = read.data.samples as { at: { x: number } }[];
    expect(samples.map(({ at }) => at.x)).toEqual([0.25, 0.75]);
    const [first] = data.samples as { id: string }[];
    const left = await agent.call('color_samples', {
      photoId: null,
      action: 'remove',
      ids: [first.id],
    });
    expect(left.data.samples).toHaveLength(1);
    const list = await agent.call('color_samples', {
      photoId: null,
      action: 'list',
    });
    expect(list.data).toMatchObject({ size: 5, samples: left.data.samples });
  });
});
