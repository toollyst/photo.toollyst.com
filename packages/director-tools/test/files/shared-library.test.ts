import type { PhotoDocument } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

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

  test('a style’s files go with it, and a save that can’t keep them says why (RT-159)', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const picture = new Blob(['png bytes'], { type: 'image/png' });
    window.assets.set('picture-1', picture);
    window.committed.set('a.jpg', {
      ...(window.committed.get('a.jpg') as PhotoDocument),
      library: {
        graphicStyles: [
          {
            id: 'tiles',
            name: 'Tiles',
            style: {
              fillStyle: 'pattern',
              fillPattern: 'image',
              fillPatternImage: 'picture-1',
            },
          },
        ],
        characterStyles: [
          { id: 'lost', name: 'Lost', style: { font: 'a:font-gone' } },
        ],
      },
    });
    const { call, attempt } = await connectAgent(window, 'auto');

    // The font file isn't there: nothing is kept, and the agent hears why.
    const refused = await attempt('libraries', {
      ...LIBRARY,
      photoId: 'a.jpg',
      action: 'save',
    });
    expect(refused.result.isError).toBe(true);
    expect(JSON.stringify(refused.result.content)).toContain(
      'the photo doesn’t have the file font-gone that a style uses',
    );
    expect(window.library).toEqual({});

    await call('libraries', {
      ...LIBRARY,
      photoId: 'a.jpg',
      action: 'save',
      kinds: ['graphicStyles'],
    });
    // The photo it came from lets the picture go.
    window.assets.delete('picture-1');
    const used = await call('libraries', {
      ...LIBRARY,
      photoId: 'b.jpg',
      action: 'use',
    });
    expect(used.data.ids).toHaveLength(1);
    expect(window.assets.get('picture-1')).toBe(picture);
    expect(
      documentOf(window, 'b.jpg')?.library?.graphicStyles?.[0].style
        .fillPatternImage,
    ).toBe('picture-1');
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
