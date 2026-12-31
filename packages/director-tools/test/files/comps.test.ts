import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const stepOf = (window: MemoryWindow, id: string) =>
  (
    window.drafts.get('beach.jpg') ?? window.committed.get('beach.jpg')
  )?.steps.find((step) => step.id === id);

const NONE = { photoId: null, id: null, name: null, comment: null, uses: null };

describe('comps', () => {
  test('saves a comp, brings it back, lists it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: { opacity: 80 },
        layerId: null,
      })
    ).data;
    const saved = await call('comps', { ...NONE, action: 'save', name: 'A' });
    const id = saved.data.id;
    await call('set_values', {
      photoId: null,
      stepId,
      values: { opacity: 20 },
      props: null,
    });
    expect(stepOf(window, stepId)?.values.opacity).toBe(20);
    await call('comps', { ...NONE, action: 'apply', id });
    expect(stepOf(window, stepId)?.values.opacity).toBe(80);
    const photo = await call('get_photo', { photoId: null, detail: null });
    expect(photo.data.comps).toEqual([
      {
        id,
        name: 'A',
        uses: { visibility: true, position: true, appearance: true },
      },
    ]);
    await expect(call('comps', { ...NONE, action: 'apply' })).rejects.toThrow(
      'apply takes the comp',
    );
  });
});
