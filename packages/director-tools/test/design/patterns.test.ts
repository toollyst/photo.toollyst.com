import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

describe('define_pattern', () => {
  test('makes what shows a new pattern fill, then a layer into it', async () => {
    const window = createMemoryWindow();
    const { call, attempt } = await connectAgent(window, 'auto');
    const shape = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: { shape: 'ellipse' },
      layerId: null,
    });
    const made = await call('define_pattern', {
      photoId: null,
      from: null,
      into: null,
    });
    const stepId = made.data.stepId as string;
    const fill = () =>
      documentOf(window)?.steps.find((step) => step.id === stepId);
    expect(fill()?.toolId).toBe('layer:pattern');
    expect(fill()?.values).toMatchObject({ pattern: 'image' });
    const first = fill()?.values.image;
    expect(first).toEqual(expect.any(String));

    await call('define_pattern', {
      photoId: null,
      from: shape.data.stepId,
      into: stepId,
    });
    expect(fill()?.values.image).not.toBe(first);
    expect(
      documentOf(window)?.steps.filter(
        (step) => step.toolId === 'layer:pattern',
      ),
    ).toHaveLength(1);
    const wrong = await attempt('define_pattern', {
      photoId: null,
      from: null,
      into: shape.data.stepId,
    });
    expect(wrong.result.isError).toBe(true);
  });
});
