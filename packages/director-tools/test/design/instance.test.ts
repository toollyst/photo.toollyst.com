import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

describe('instances', () => {
  test('an agent adds one of a layer with add_layer, and help says how', async () => {
    const window = createMemoryWindow();
    const { call, help } = await connectAgent(window, 'auto');
    const { layerId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: { shape: 'star' },
        layerId: null,
      })
    ).data;
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:instance',
        values: {
          of: layerId,
          placement: { x: 0.5, y: 0, width: 0.5, height: 0.5, rotation: 0 },
        },
        layerId: null,
      })
    ).data;
    expect(
      documentOf(window)?.steps.find((step) => step.id === stepId)?.values,
    ).toMatchObject({ of: layerId });
    expect(await help('layer:instance')).toContain('of');

    // Broken: a copy of the star on a layer of its own, no instance left.
    const broken = await call('layer', {
      photoId: null,
      id: stepId,
      action: 'break',
      with: null,
      name: null,
    });
    const after = documentOf(window);
    expect(broken.data.layerId).toEqual(expect.any(String));
    expect(after?.steps.some((s) => s.toolId === 'layer:instance')).toBe(false);
    expect(after?.steps.filter((s) => s.toolId === 'layer:shape')).toHaveLength(
      2,
    );
    await expect(
      call('layer', {
        photoId: null,
        id: layerId,
        action: 'break',
        with: null,
        name: null,
      }),
    ).rejects.toThrow('break works on an instance step');
  });
});
