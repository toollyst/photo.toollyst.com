import { describe, expect, it } from 'vitest';

import {
  changeInfo,
  distanceKm,
  filterItems,
  geotagItems,
  type LibraryItem,
  NO_INFO,
  readFilter,
  readInfo,
  readTrack,
  trackPlace,
} from '../../src';

const SEOUL = { latitude: 37.5665, longitude: 126.978 };
const BUSAN = { latitude: 35.1796, longitude: 129.0756 };

const item = (
  id: string,
  more: Partial<Pick<LibraryItem, 'info' | 'file'>> = {},
): LibraryItem => ({
  id,
  name: `${id}.jpg`,
  createdAt: 0,
  updatedAt: 0,
  edited: false,
  info: NO_INFO,
  file: null,
  ...more,
});

const GPX = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>
  <trkpt lat="37.5" lon="127.0"><ele>10</ele><time>2026-09-29T09:00:00Z</time></trkpt>
  <trkpt lon="127.2" lat="37.7"><time>2026-09-29T09:10:00Z</time></trkpt>
  <trkpt lat="37.7" lon="127.2"/>
  <trkpt lat="38.0" lon="127.5"><time>2026-09-29T12:00:00Z</time></trkpt>
  <trkpt lat="91" lon="0"><time>2026-09-29T12:01:00Z</time></trkpt>
</trkseg></trk></gpx>`;

describe('places', () => {
  it('a person’s place is kept over the file’s, and taken off again', () => {
    const placed = changeInfo(NO_INFO, { location: SEOUL });
    expect(placed.location).toEqual(SEOUL);
    expect(readInfo(JSON.parse(JSON.stringify(placed)))).toEqual(placed);
    expect(changeInfo(placed, { location: null })).toEqual(NO_INFO);
    expect(readInfo({ location: { latitude: 100, longitude: 0 } })).toEqual(
      NO_INFO,
    );
    // Seoul to Busan, about 325 km.
    expect(distanceKm(SEOUL, BUSAN)).toBeCloseTo(325, -1);
  });

  it('find photos near a place, and those with one or none', () => {
    const items = [
      item('city', { file: { gps: SEOUL } }),
      item('moved', {
        file: { gps: SEOUL },
        info: { ...NO_INFO, location: BUSAN },
      }),
      item('nowhere'),
    ];
    const near = readFilter({ near: { ...SEOUL, km: 10 } });
    expect(near).toEqual({ near: { ...SEOUL, km: 10 } });
    expect(filterItems(items, near, 0).map((each) => each.id)).toEqual([
      'city',
    ]);
    expect(
      filterItems(items, { located: false }, 0).map((each) => each.id),
    ).toEqual(['nowhere']);
    expect(readFilter({ near: { ...SEOUL, km: 0 } })).toEqual({});
  });
});

describe('a tracklog', () => {
  const track = readTrack(GPX);

  it('reads its timed points, oldest first', () => {
    expect(track.map((point) => point.latitude)).toEqual([37.5, 37.7, 38]);
  });

  it('places a time on the line between two points, and nowhere while it was off', () => {
    const at = Date.parse('2026-09-29T09:05:00Z');
    expect(trackPlace(track, at)).toEqual({ latitude: 37.6, longitude: 127.1 });
    // Nearly three hours between two points: off.
    expect(trackPlace(track, Date.parse('2026-09-29T10:30:00Z'))).toBeNull();
    expect(trackPlace(track, Date.parse('2026-09-29T08:59:30Z'))).toMatchObject(
      { latitude: 37.5 },
    );
    expect(trackPlace(track, Date.parse('2026-09-29T08:00:00Z'))).toBeNull();
  });

  it('auto-tags photos by their camera’s clock, ahead of UTC', () => {
    const items = [
      // 18:05 in Korea is 09:05 UTC.
      item('walk', { file: { taken: '2026-09-29T18:05:00' } }),
      item('placed', {
        file: { taken: '2026-09-29T18:05:00' },
        info: { ...NO_INFO, location: BUSAN },
      }),
      item('later', { file: { taken: '2026-09-29T23:00:00' } }),
      item('undated'),
    ];
    const tagged = geotagItems(items, track, 540);
    expect([...tagged]).toEqual([
      ['walk', { latitude: 37.6, longitude: 127.1 }],
    ]);
    expect(geotagItems(items, track, 540, true).has('placed')).toBe(true);
  });
});
