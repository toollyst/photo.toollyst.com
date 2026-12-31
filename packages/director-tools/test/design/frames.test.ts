import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

describe('frames', () => {
  test('an agent turns a shape into a frame a photo fills, then puts another in', async () => {
    const window = createMemoryWindow(['beach.jpg', 'city.jpg', 'park.jpg']);
    const { call } = await connectAgent(window, 'auto');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: { shape: 'ellipse' },
        layerId: null,
      })
    ).data;
    const frame = (id: string, picture: string | null) =>
      call('layer', {
        photoId: null,
        id,
        action: 'frame',
        with: picture ? [picture] : null,
        name: null,
      });
    const made = await frame(stepId, 'city.jpg');
    expect(made.data).toMatchObject({
      changed: true,
      did: 'Convert to frame',
      frameId: stepId,
    });
    const [fill] = made.data.fills as string[];
    const steps = () => documentOf(window)?.steps ?? [];
    expect(steps().find((step) => step.id === fill)?.values).toMatchObject({
      photos: ['city.jpg'],
      mask: 'layer',
      maskLayer: stepId,
    });

    // From its layer's id, another photo goes in the same fill.
    const again = await frame(made.data.groupId as string, 'park.jpg');
    expect(again.data).toMatchObject({ changed: true, fills: [fill] });
    expect(steps().find((step) => step.id === fill)?.values.photos).toEqual([
      'park.jpg',
    ]);
    await expect(frame(stepId, null)).rejects.toThrow(/Give the photo/);
  });

  test('says what can’t be a frame', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: { shape: 'line' },
        layerId: null,
      })
    ).data;
    await expect(
      call('layer', {
        photoId: null,
        id: stepId,
        action: 'frame',
        with: null,
        name: null,
      }),
    ).rejects.toThrow(/not a line/);
  });
});
