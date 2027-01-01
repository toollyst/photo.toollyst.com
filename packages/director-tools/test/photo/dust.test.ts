import { expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const PHOTO = 'beach.jpg';

test('dust heals the specks on a layer of their own, or says there are none', async () => {
  const window = createMemoryWindow();
  const agent = await connectAgent(window, 'auto');
  const none = await agent.call('dust', { photoId: null });
  expect(none.data).toMatchObject({
    changed: false,
    note: expect.stringContaining('No dust'),
  });
  window.dust.set(PHOTO, [
    { x: 0.2, y: 0.3, size: 0.01, takes: 0.1, sure: 3 },
    { x: 0.7, y: 0.1, size: 0.02, takes: 0.02, sure: 3 },
  ]);
  const some = await agent.call('dust', { photoId: null });
  expect(some.data).toMatchObject({ healed: 1 });
  expect(window.committed.get(PHOTO)?.steps).toMatchObject([
    { toolId: 'layer:heal', name: 'Dust', id: some.data.stepId },
  ]);
  const more = await agent.call('dust', {
    photoId: null,
    sensitivity: 100,
  });
  expect(more.data).toMatchObject({ healed: 2 });
  expect(window.committed.get(PHOTO)?.steps).toHaveLength(1);
});
