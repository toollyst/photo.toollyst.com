import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

describe('blend', () => {
  test('makes the steps between two shapes, or says why not', async () => {
    const window = createMemoryWindow();
    const { call, attempt } = await connectAgent(window, 'auto');
    const shape = (fill: string, x: number) =>
      call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: {
          shape: 'ellipse',
          fill,
          placement: { x, y: 0, width: 0.1, height: 0.1, rotation: 0 },
        },
        layerId: null,
      });
    const a = (await shape('#000000', 0)).data.stepId;
    const b = (await shape('#ffffff', 0.9)).data.stepId;
    const made = await call('blend', {
      photoId: null,
      from: a,
      to: b,
      count: 4,
    });
    expect(made.data.stepIds).toHaveLength(4);
    const first = documentOf(window)?.steps.find(
      (step) => step.id === made.data.stepIds[0],
    );
    expect(first?.values.fill).toBe('#333333');
    const text = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:text',
        values: null,
        layerId: null,
      })
    ).data.stepId;
    const refused = await attempt('blend', {
      photoId: null,
      from: a,
      to: text,
      count: 2,
    });
    expect(refused.text).toContain('can’t blend');
  });
});
