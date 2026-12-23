import { type Photo, usePhotoStore } from '@photo/editor';
import { expect, test, vi } from 'vitest';

import { itemById } from '../src/features/add-items/model/items';

const told = vi.hoisted(() => vi.fn());
vi.mock('@photo/ui/components/toast', () => ({ toast: { add: told } }));
vi.mock('@photo/engine', async (original) => ({
  ...(await original<typeof import('@photo/engine')>()),
  renderEngine: {
    open: async () => {},
    flush: () => {},
    close: () => {},
    run: async () => 'stale',
  },
}));

const photo = (id: string, shows?: string): Photo => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(['source'], { type: 'image/png' }),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 100,
    height: 100,
    type: 'image/png',
    size: 6,
  },
  steps: shows
    ? [
        {
          id: `${id}-${shows}`,
          toolId: 'layer:image',
          values: { photos: [shows] },
          enabled: true,
        },
      ]
    : [],
  groups: {},
  selection: { kind: 'output' },
  createdAt: 0,
  updatedAt: 0,
});

const shownOnB = () =>
  usePhotoStore
    .getState()
    .photos.b.steps.flatMap((step) =>
      step.toolId === 'layer:image' ? (step.values.photos as string[]) : [],
    );

test('Another open photo skips one that shows this photo (E-11)', async () => {
  const item = itemById('image:photo');
  usePhotoStore.getState().addPhotos([photo('a', 'b'), photo('b')]);
  // Only that one is open: it is said why, once.
  expect(await item?.add('b')).toBe(false);
  expect(told).toHaveBeenCalledTimes(1);
  expect(shownOnB()).toEqual([]);
  usePhotoStore.getState().addPhotos([photo('c')]);
  expect(await item?.add('b')).toBe(true);
  expect(shownOnB()).toEqual(['c']);
  expect(told).toHaveBeenCalledTimes(1);
});
