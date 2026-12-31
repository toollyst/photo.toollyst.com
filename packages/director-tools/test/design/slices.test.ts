import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

const SLICE = {
  photoId: null,
  id: null,
  name: null,
  box: null,
  of: null,
  alone: null,
  ids: null,
  scales: null,
};

describe('slices for agents', () => {
  test('a box and a layer’s asset, from guides, at sizes, taken away', async () => {
    const window = createMemoryWindow();
    const { call, attempt } = await connectAgent(window, 'auto');
    const box = await call('slices', {
      ...SLICE,
      action: 'add',
      name: 'Header',
      box: { x: 0, y: 0, width: 1600, height: 200 },
    });
    expect(typeof box.data.sliceId).toBe('string');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: null,
      layerId: null,
      name: 'Logo',
    });
    const stepId = added.data.stepId as string;
    await call('slices', { ...SLICE, action: 'add', of: stepId, alone: true });
    expect(documentOf(window)?.layout?.slices).toMatchObject([
      { name: 'Header', box: { x: 0, y: 0, width: 1600, height: 200 } },
      { of: stepId, alone: true },
    ]);
    await call('slices', {
      ...SLICE,
      action: 'scales',
      scales: [
        { scale: 1, suffix: '', format: 'png' },
        { scale: 2, suffix: '@2x', format: 'png' },
      ],
    });
    expect(documentOf(window)?.layout?.sliceScales).toHaveLength(2);
    await call('guides', {
      photoId: null,
      guides: [{ axis: 'x', at: 800 }],
      layout: null,
      ids: null,
      grid: null,
      settings: null,
      perspective: null,
      action: 'add',
    });
    const cut = await call('slices', { ...SLICE, action: 'from_guides' });
    expect(cut.data.count).toBe(2);
    // The box slice is made again from the guides; the layer's stays.
    expect(
      documentOf(window)?.layout?.slices?.map((slice) => slice.name),
    ).toEqual(['Shape', 'Slice 1', 'Slice 2']);
    const gone = await call('slices', {
      ...SLICE,
      action: 'remove',
      ids: ['Slice 1'],
    });
    expect(gone.data.count).toBe(1);
    const wrong = await attempt('slices', { ...SLICE, action: 'add' });
    expect(wrong.result.isError).toBe(true);
  });
});
