import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WEB_GALLERY,
  type GalleryPhoto,
  NO_INFO,
  normalizeWebGallerySettings,
  webGalleryExports,
  webGalleryPages,
} from '../../src';

const photo = (n: number, title?: string): GalleryPhoto => ({
  facts: {
    name: `photo ${n}`,
    width: 600,
    height: 400,
    today: '2026-10-20',
    ...(title ? { info: { ...NO_INFO, title } } : {}),
  },
  large: { path: `images/00${n}.jpg`, width: 600, height: 400 },
  thumb: { path: `thumbs/00${n}.jpg`, width: 480, height: 320 },
});

const page = (pages: { path: string; text: string }[], path: string) =>
  pages.find((each) => each.path === path)?.text ?? '';

describe('a web gallery', () => {
  it('is a grid page, a page a photo and a style sheet', () => {
    const pages = webGalleryPages(DEFAULT_WEB_GALLERY, [
      photo(1),
      photo(2),
      photo(3),
    ]);
    expect(pages.map((each) => each.path)).toEqual([
      'index.html',
      'photos/001.html',
      'photos/002.html',
      'photos/003.html',
      'style.css',
      'gallery.js',
    ]);
    const index = page(pages, 'index.html');
    expect(index).toContain('<h1>Gallery</h1>');
    expect(index).toContain(
      '<a href="photos/002.html"><img src="thumbs/002.jpg"',
    );
    expect(index).toContain('href="style.css"');
  });

  it('links each photo to the one before, after and the grid', () => {
    const pages = webGalleryPages(DEFAULT_WEB_GALLERY, [
      photo(1),
      photo(2),
      photo(3),
    ]);
    const first = page(pages, 'photos/001.html');
    expect(first).not.toContain('rel="prev"');
    expect(first).toContain('href="../photos/002.html" rel="next"');
    const middle = page(pages, 'photos/002.html');
    expect(middle).toContain('href="../photos/001.html" rel="prev"');
    expect(middle).toContain('href="../photos/003.html" rel="next"');
    expect(middle).toContain('href="../index.html"');
    expect(middle).toContain('<img src="../images/002.jpg" width="600"');
    expect(middle).toContain('href="../style.css"');
    expect(page(pages, 'photos/003.html')).not.toContain('rel="next"');
  });

  it('writes the caption from its template, and escapes what people wrote', () => {
    const settings = normalizeWebGallerySettings({
      title: 'Tom & <Jerry>',
      caption: '{n}. {title}',
    });
    const pages = webGalleryPages(settings, [photo(1, 'A "big" <day>')]);
    const index = page(pages, 'index.html');
    expect(index).toContain('<h1>Tom &amp; &lt;Jerry&gt;</h1>');
    expect(index).toContain('alt="A &quot;big&quot; &lt;day&gt;"');
    expect(page(pages, 'photos/001.html')).toContain(
      '<p>1. A &quot;big&quot; &lt;day&gt;</p>',
    );
  });

  it('has no caption when its template comes to nothing', () => {
    const pages = webGalleryPages(DEFAULT_WEB_GALLERY, [photo(1)]);
    expect(page(pages, 'photos/001.html')).not.toContain('<p>');
  });

  it('cuts thumbnails to squares, or keeps their shape', () => {
    const square = page(
      webGalleryPages(DEFAULT_WEB_GALLERY, [photo(1)]),
      'style.css',
    );
    expect(square).toContain('aspect-ratio:1/1');
    expect(square).toContain('repeat(4,minmax(0,1fr))');
    const aspect = page(
      webGalleryPages(
        normalizeWebGallerySettings({ grid: 'aspect', columns: 6 }),
        [photo(1)],
      ),
      'style.css',
    );
    expect(aspect).not.toContain('aspect-ratio');
    expect(aspect).toContain('repeat(6,minmax(0,1fr))');
  });

  it('is nothing without photos', () => {
    expect(webGalleryPages(DEFAULT_WEB_GALLERY, [])).toEqual([]);
  });

  it('keeps settings in range', () => {
    const settings = normalizeWebGallerySettings({
      columns: 0,
      thumb: 0,
      background: 'red',
      grid: 'round',
    });
    expect(settings).toMatchObject({
      columns: 1,
      thumb: 1,
      background: DEFAULT_WEB_GALLERY.background,
      grid: 'square',
    });
  });

  it('makes the large pictures and thumbnails as JPEGs by their long side, named by their place', () => {
    const { large, thumb } = webGalleryExports(
      normalizeWebGallerySettings({ large: 1200, thumb: 300, quality: 70 }),
    );
    expect(large).toMatchObject({
      format: 'jpeg',
      quality: 70,
      size: { fit: 'long', long: 1200, enlarge: false },
      naming: { template: '{n:3}' },
    });
    expect(thumb.size.long).toBe(300);
    expect(thumb.naming.template).toBe('{n:3}');
  });
});
