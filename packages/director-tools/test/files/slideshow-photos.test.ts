import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('a slideshow to a file', () => {
  test('a template, changed, for the photos given or every open one', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png', 'c.jpg']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('slideshow_photos', {
      photoIds: null,
      template: 'caption and rating',
      settings: {
        size: { width: 1280, height: 720 },
        intro: { text: 'Our trip', color: null, textColor: null },
        slide: 2,
        fade: 0.5,
      },
      save: null,
    });
    // A title and three photos: 4 × 2 s and 3 fades.
    expect(data).toMatchObject({
      slides: 4,
      seconds: 9.5,
      mimeType: 'video/mp4',
    });
    const [made] = window.slideshowsWith;
    expect(made.photoIds).toEqual(['a.jpg', 'b.png', 'c.jpg']);
    expect(made.save).toBe(false);
    expect(made.settings).toMatchObject({
      size: { width: 1280, height: 720 },
      background: '#1f1f1f',
      intro: { text: 'Our trip', color: '#000000', textColor: '#ffffff' },
      texts: [{ text: '{rating}' }, { text: '{caption}' }],
    });
  });

  test('a PDF, a backdrop of an open photo, a border taken off', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png']);
    const { call, attempt } = await connectAgent(window, 'ask');
    const { data } = await call('slideshow_photos', {
      photoIds: ['a.jpg'],
      template: 'Default',
      settings: {
        format: 'pdf',
        border: null,
        backdrop: { photo: 'b.png', opacity: 50 },
      },
      save: true,
    });
    expect(data).toMatchObject({ slides: 1, name: 'Slideshow.pdf' });
    const [made] = window.slideshowsWith;
    expect(made.settings.border).toBeNull();
    expect(made.settings.backdrop).toEqual({ photo: 'b.png', opacity: 50 });
    expect(made.save).toBe(true);
    const unknown = await attempt('slideshow_photos', {
      photoIds: null,
      template: 'Fireworks',
      settings: null,
      save: null,
    });
    expect(unknown.result.isError).toBe(true);
    expect(unknown.text).toContain('Caption and rating');
  });
});
