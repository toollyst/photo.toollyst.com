import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('a web gallery to a file', () => {
  test('every open photo, with the settings made whole', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png', 'c.jpg']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('web_gallery', {
      photoIds: null,
      settings: { title: 'Trip', grid: 'aspect', columns: 3, caption: '{n}' },
      save: null,
    });
    expect(data).toMatchObject({
      name: 'Web gallery.zip',
      mimeType: 'application/zip',
      photos: 3,
    });
    const [made] = window.galleriesWith;
    expect(made.photoIds).toEqual(['a.jpg', 'b.png', 'c.jpg']);
    expect(made.settings).toMatchObject({
      title: 'Trip',
      grid: 'aspect',
      columns: 3,
      caption: '{n}',
      thumb: 480,
      large: 1600,
    });
    expect(made.save).toBe(false);
  });

  test('chosen photos, saved too; a photo that isn’t open is an error', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png']);
    const { call, attempt } = await connectAgent(window, 'ask');
    await call('web_gallery', {
      photoIds: ['b.png'],
      settings: null,
      save: true,
    });
    expect(window.galleriesWith[0]).toMatchObject({
      photoIds: ['b.png'],
      save: true,
    });
    const missing = await attempt('web_gallery', {
      photoIds: ['zz.jpg'],
      settings: null,
      save: null,
    });
    expect(missing.result.isError).toBe(true);
  });
});
