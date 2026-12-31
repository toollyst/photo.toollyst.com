import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('a distortion’s center', () => {
  test('is said by help and moved with set_values', async () => {
    const window = createMemoryWindow();
    const { call, help } = await connectAgent(window, 'auto');
    const said = await help('layer:distort');
    expect(said).toMatch(/centerX\??: number/);
    expect(said).toMatch(/centerY\??: number/);
    expect(said).toContain('What the effect is centered on');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:distort',
        values: { method: 'pinch' },
        layerId: null,
      })
    ).data;
    await call('set_values', {
      photoId: null,
      stepId,
      values: { centerX: 20, centerY: 75 },
      props: null,
    });
    expect(
      window.committed.get('beach.jpg')?.steps.find(({ id }) => id === stepId)
        ?.values,
    ).toMatchObject({ method: 'pinch', centerX: 20, centerY: 75 });
  });
});
