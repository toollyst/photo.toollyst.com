import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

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
      settings: { fade: 3, color: 40, edge: 60, mode: 'screen' },
    });
    expect(made.data).toMatchObject({
      groupId: expect.any(String),
      skyId: expect.any(String),
      maskId: expect.any(String),
    });
    const after = documentOf(window);
    expect(window.drafts.has('beach.jpg')).toBe(true);
    expect(after?.groups[made.data.skyId as string]).toMatchObject({
      parent: made.data.groupId,
    });
    const image = after?.steps.find((step) => step.toolId === 'layer:image');
    expect(image?.values).toMatchObject({ photos: ['sunset.jpg'] });
    const match = after?.steps.find((step) => step.toolId === 'layer:match');
    expect(match?.values).toMatchObject({
      color: 40,
      maskLayer: made.data.maskId,
      maskInvert: true,
    });
    const edge = after?.steps.find(
      (step) => step.toolId === 'layer:decontaminate',
    );
    expect(edge?.values).toMatchObject({ amount: 60 });
    const lit = after?.steps.find(
      (step) =>
        after.groups[step.groupId ?? '']?.name === 'Foreground lighting',
    );
    expect(lit?.values).toMatchObject({ blend: 'screen' });

    const self = await attempt('replace_sky', {
      photoId: null,
      sky: 'beach.jpg',
    });
    expect(self.result.isError).toBe(true);
    expect(self.text).toContain('open the sky first');
  });
});
