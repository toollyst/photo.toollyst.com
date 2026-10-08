import { describe, expect, it } from 'vitest';

import { readSampleEntry } from '../../src/features/samples/model/catalog';

const entry = {
  id: 'party-poster',
  name: 'Party poster',
  made: 'ai',
  file: 'party-poster.toollyst',
  thumbnail: 'party-poster.webp',
  aspect: 0.8,
};

describe('a sample on the CDN', () => {
  it('reads its files beside the list', () => {
    const read = readSampleEntry(entry);
    expect(read?.file).toMatch(/\/photo\/samples\/party-poster\.toollyst$/);
    expect(read?.thumbnail).toMatch(/\/photo\/samples\/party-poster\.webp$/);
  });

  it('takes no address from elsewhere, and nothing that is not a sample', () => {
    expect(
      readSampleEntry({ ...entry, file: 'https://evil.example/x.toollyst' }),
    ).toBeNull();
    expect(readSampleEntry({ ...entry, thumbnail: '../x.webp' })).toBeNull();
    expect(readSampleEntry({ ...entry, made: 'robot' })).toBeNull();
    expect(readSampleEntry({ ...entry, aspect: 0 })).toBeNull();
    expect(readSampleEntry(null)).toBeNull();
  });
});
