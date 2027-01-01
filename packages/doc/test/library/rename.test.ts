import { describe, expect, it } from 'vitest';

import { renamedPhotos } from '../../src';

const photo = (id: string, name: string, taken?: string) => ({
  id,
  name,
  file: taken ? { taken } : null,
  width: 30,
  height: 20,
});
const TODAY = '2027-01-01';
const names = (
  photos: Parameters<typeof renamedPhotos>[0],
  template: string,
  start = 1,
) => renamedPhotos(photos, { template, start }, TODAY).map(({ next }) => next);

describe('many photos named at once', () => {
  it('numbers them in their order, each keeping what it ends with', () => {
    expect(
      names([photo('a', 'IMG_9.JPG'), photo('b', 'x.y.cr3')], 'Jeju-{n:3}', 8),
    ).toEqual(['Jeju-008.JPG', 'Jeju-009.cr3']);
    expect(names([photo('a', 'IMG_9.JPG')], '{taken}-{name}')).toEqual([
      'IMG_9.JPG',
    ]);
    expect(
      names([photo('a', 'IMG_9.JPG', '2026-05-06T07:08:09')], '{taken}-{name}'),
    ).toEqual(['2026-05-06-IMG_9.JPG']);
  });

  it('a name that is no file’s has nothing to keep, and none is left without one', () => {
    expect(names([photo('a', 'My poster')], '{name} {date}')).toEqual([
      'My poster 2027-01-01',
    ]);
    expect(names([photo('a', 'St. Ives in June')], '{name}')).toEqual([
      'St. Ives in June',
    ]);
    expect(names([photo('a', 'a.jpg')], '  ')).toEqual(['a.jpg']);
  });

  it('two that would be the same are told apart', () => {
    expect(
      names(
        [photo('a', 'a.jpg'), photo('b', 'b.jpg'), photo('c', 'c.png')],
        'Trip',
      ),
    ).toEqual(['Trip.jpg', 'Trip-2.jpg', 'Trip.png']);
  });
});
