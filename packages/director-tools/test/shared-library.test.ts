import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

const documentOf = (window: MemoryWindow, photoId: string) =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

const SWATCH = {
  photoId: 'a.jpg',
  kind: 'swatch',
  action: 'set',
  id: null,
  name: 'Brand red',
  swatch: { color: '#ff0000', global: false },
  style: null,
  to: null,
};

const LIBRARY = { photoId: null, ids: null, kinds: null };

describe('the library on the device, for agents', () => {
  test('saves a photo’s swatch, uses it in another photo, forgets it', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const { call } = await connectAgent(window, 'auto');
    await call('swatches', SWATCH);

    const saved = await call('libraries', {
      ...LIBRARY,
      photoId: 'a.jpg',
      action: 'save',
    });
    const [item] = saved.data.swatches as { id: string; name: string }[];
    expect(item).toMatchObject({ name: 'Brand red', color: '#ff0000' });

    const used = await call('libraries', {
      ...LIBRARY,
      photoId: 'b.jpg',
      action: 'use',
    });
    expect(used.data.ids).toHaveLength(1);
    expect(documentOf(window, 'b.jpg')?.library?.swatches).toMatchObject([
      { name: 'Brand red', color: '#ff0000' },
    ]);

    const gone = await call('libraries', {
      ...LIBRARY,
      action: 'remove',
      ids: [item.id],
    });
    expect(gone.data).toEqual({});
    // The photo keeps its copy.
    expect(documentOf(window, 'b.jpg')?.library?.swatches).toHaveLength(1);
  });

  test('looking may list, not keep', async () => {
    const window = createMemoryWindow(['a.jpg']);
    const { call, attempt } = await connectAgent(window, 'ask');
    const list = await call('libraries', { ...LIBRARY, action: 'list' });
    expect(list.data).toEqual({});
    const refused = await attempt('libraries', {
      ...LIBRARY,
      action: 'save',
    });
    expect(refused.result.isError).toBe(true);
  });
});
