import { describe, expect, it } from 'vitest';

import {
  OPENING_ATTRIBUTE,
  photoPath,
  readHomePath,
  readPhotoPath,
  shelfPath,
  studioBootScript,
} from '../../src/shared/lib/studio-path';

describe('the studio’s addresses', () => {
  it('name a sample or a work, in either language', () => {
    expect(readPhotoPath('/samples/beach-poster')).toEqual({
      locale: 'en',
      kind: 'sample',
      id: 'beach-poster',
    });
    expect(readPhotoPath('/ko/works/3f2a-11')).toEqual({
      locale: 'ko',
      kind: 'work',
      id: '3f2a-11',
    });
    expect(readPhotoPath('/works/abc/')?.id).toBe('abc');
  });

  it('leave every other page to itself', () => {
    for (const path of [
      '/',
      '/ko',
      '/tools/resize-image',
      '/samples',
      '/works/a/b',
      '/fr/works/a',
      '/desktop',
    ]) {
      expect(readPhotoPath(path)).toBeNull();
    }
  });

  it('are written as they are read', () => {
    for (const [locale, kind, id] of [
      ['en', 'sample', 'party-poster'],
      ['ko', 'work', '0b1c2d3e-aaaa-4bbb-8ccc-123456789abc'],
      ['en', 'work', 'a b/c'],
    ] as const) {
      const path = photoPath(locale, { kind, id });
      expect(readPhotoPath(path)).toEqual({ locale, kind, id });
    }
    expect(photoPath('ko', { kind: 'sample', id: 'x' })).toBe('/ko/samples/x');
  });

  it('name Home’s shelf on the studio’s own Home only', () => {
    expect(readHomePath('/')).toEqual({ locale: 'en', shelf: null });
    expect(readHomePath('/ko')).toEqual({ locale: 'ko', shelf: null });
    expect(readHomePath('/samples')).toEqual({
      locale: 'en',
      shelf: 'samples',
    });
    expect(readHomePath('/ko/recent/')).toEqual({
      locale: 'ko',
      shelf: 'recent',
    });
    for (const path of [
      '/tools/resize-image',
      '/samples/x',
      '/works',
      '/desktop',
    ]) {
      expect(readHomePath(path)).toBeNull();
    }
    expect(shelfPath('en', 'samples')).toBe('/samples');
    expect(shelfPath('ko', 'recent')).toBe('/ko/recent');
    expect(readHomePath(shelfPath('ko', 'samples'))?.shelf).toBe('samples');
  });

  it('mark the page as opening before it paints, for a photo’s address only', () => {
    const marked = (pathname: string) => {
      const attributes = new Map<string, string>();
      const run = new Function('location', 'document', studioBootScript);
      run(
        { pathname },
        {
          documentElement: {
            setAttribute: (name: string, value: string) =>
              attributes.set(name, value),
          },
        },
      );
      return attributes.has(OPENING_ATTRIBUTE);
    };
    expect(marked('/works/abc')).toBe(true);
    expect(marked('/ko/samples/beach')).toBe(true);
    expect(marked('/')).toBe(false);
    expect(marked('/samples')).toBe(false);
    expect(marked('/tools/resize-image')).toBe(false);
  });
});
