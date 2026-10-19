import { describe, expect, it } from 'vitest';

import {
  OPENING_ATTRIBUTE,
  photoPath,
  readPhotoPath,
  studioBootScript,
} from '../../src/shared/lib/studio-path';

describe('the studio’s addresses', () => {
  it('name a work, in either language', () => {
    expect(readPhotoPath('/works/beach-poster')).toEqual({
      locale: 'en',
      id: 'beach-poster',
    });
    expect(readPhotoPath('/ko/works/3f2a-11')).toEqual({
      locale: 'ko',
      id: '3f2a-11',
    });
    expect(readPhotoPath('/works/abc/')?.id).toBe('abc');
  });

  it('leave every other page to itself', () => {
    for (const path of [
      '/',
      '/ko',
      '/works',
      '/works/a/b',
      '/fr/works/a',
      '/desktop',
    ]) {
      expect(readPhotoPath(path)).toBeNull();
    }
  });

  it('are written as they are read', () => {
    for (const [locale, id] of [
      ['ko', '0b1c2d3e-aaaa-4bbb-8ccc-123456789abc'],
      ['en', 'a b/c'],
    ] as const) {
      expect(readPhotoPath(photoPath(locale, id))).toEqual({ locale, id });
    }
    expect(photoPath('ko', 'x')).toBe('/ko/works/x');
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
    expect(marked('/ko/works/beach')).toBe(true);
    expect(marked('/')).toBe(false);
    expect(marked('/desktop')).toBe(false);
  });
});
