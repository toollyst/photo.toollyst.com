import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

describe('a book to a file', () => {
  test('a size, a cover and layouts in turn, for every open photo', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png', 'c.jpg', 'd.jpg']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('book_photos', {
      photoIds: null,
      settings: {
        size: 'small-square',
        ppi: 50,
        layouts: ['two-across'],
        cover: { title: 'Trip', color: null },
        caption: { text: '{name}', size: null, color: null },
      },
      save: null,
    });
    // The cover, then two pages of two (the cover's photo starts them over).
    expect(data).toMatchObject({ pages: 3, mimeType: 'application/pdf' });
    const [made] = window.booksWith;
    expect(made.photoIds).toEqual(['a.jpg', 'b.png', 'c.jpg', 'd.jpg']);
    expect(made.settings).toMatchObject({
      size: 'small-square',
      layouts: ['two-across'],
      cover: { title: 'Trip', color: '#ffffff' },
      caption: { text: '{name}', size: 9, color: '#000000' },
    });
  });

  test('a page of its own, as JPEG pages, saved too; no cover', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png']);
    const { call, attempt } = await connectAgent(window, 'ask');
    const { data } = await call('book_photos', {
      photoIds: ['b.png', 'a.jpg'],
      settings: {
        size: { width: 20, height: 20, unit: 'cm' },
        ppi: 40,
        format: 'jpeg',
        cover: null,
        layouts: ['one'],
      },
      save: true,
    });
    expect(data).toMatchObject({ pages: 2, name: 'Book.zip' });
    expect(window.booksWith[0].settings.cover).toBeNull();
    expect(window.booksWith[0].save).toBe(true);
    const missing = await attempt('book_photos', {
      photoIds: ['zz.jpg'],
      settings: null,
      save: null,
    });
    expect(missing.result.isError).toBe(true);
  });
});
