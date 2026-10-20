import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

describe('replace_sky', () => {
  test('puts another open photo’s sky in as layers, proposed, and says which', async () => {
    const window = createMemoryWindow(['beach.jpg', 'sunset.jpg']);
    window.activeId = 'beach.jpg';
    const { call, attempt } = await connectAgent(window, 'propose');
    const made = await call('replace_sky', {
      photoId: null,
      sky: 'sunset.jpg',
      settings: { fade: 3, lighting: 40 },
    });
    expect(made.data).toMatchObject({
      groupId: expect.any(String),
      skyId: expect.any(String),
    });
    const after = documentOf(window);
    expect(window.drafts.has('beach.jpg')).toBe(true);
    expect(after?.groups[made.data.skyId as string]).toMatchObject({
      parent: made.data.groupId,
    });
    const image = after?.steps.find((step) => step.toolId === 'layer:image');
    expect(image?.values).toMatchObject({ photos: ['sunset.jpg'] });
    const match = after?.steps.find((step) => step.toolId === 'layer:match');
    expect(match?.values).toMatchObject({ color: 40, maskInvert: true });

    const self = await attempt('replace_sky', {
      photoId: null,
      sky: 'beach.jpg',
    });
    expect(self.result.isError).toBe(true);
    expect(self.text).toContain('open the sky first');
  });
});
