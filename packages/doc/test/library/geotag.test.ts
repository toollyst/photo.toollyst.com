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
  trackClock,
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

describe('the camera’s clock', () => {
  /** A track of some hours from a time, going slowly north. */
  const along = (
    latitude: number,
    longitude: number,
    from: string,
    hours = 4,
  ) =>
    Array.from({ length: hours * 12 + 1 }, (_, i) => ({
      latitude: latitude + i / 1000,
      longitude,
      at: Date.parse(from) + i * 300_000,
    }));
  const taken = (...times: string[]) =>
    times.map((time, i) => item(`p${i}`, { file: { taken: time } }));

  it('goes by where the track was, that day', () => {
    // Seoul, 10:00 to 14:00 there.
    const seoul = along(37.5, 127, '2026-09-29T01:00:00Z');
    expect(
      trackClock(taken('2026-09-29T11:00:00', '2026-09-29T13:30:00'), seoul),
    ).toBe(540);
    // New York in summer and in winter.
    const june = along(40.7, -74, '2026-06-10T14:00:00Z');
    expect(trackClock(taken('2026-06-10T12:00:00'), june)).toBe(-240);
    const january = along(40.7, -74, '2026-01-10T14:00:00Z');
    expect(trackClock(taken('2026-01-10T11:00:00'), january)).toBe(-300);
    // Nepal's quarter hour.
    const kathmandu = along(27.7, 85.3, '2026-10-02T03:00:00Z');
    expect(trackClock(taken('2026-10-02T10:00:00'), kathmandu)).toBe(345);
  });

  it('is the one left as it was at home, where that puts them on the track', () => {
    // Paris, the camera still in Seoul: 9 hours ahead, seven more than there.
    const paris = along(48.85, 2.35, '2026-07-01T08:00:00Z');
    const items = taken('2026-07-01T17:30:00', '2026-07-01T20:40:00');
    expect(trackClock(items, paris, 540)).toBe(540);
    // Not known where home is: whichever puts them there, nearest to the place's.
    expect(geotagItems(items, paris, trackClock(items, paris)).size).toBe(2);
  });

  it('is what the files say, before any guess', () => {
    const paris = along(48.85, 2.35, '2026-07-01T08:00:00Z');
    const items = [
      item('a', { file: { taken: '2026-07-01T11:00:00', zone: 60 } }),
      ...taken('2026-07-01T11:30:00'),
      // Another trip's, nowhere near the track.
      item('b', { file: { taken: '2020-07-01T11:00:00', zone: 540 } }),
      item('c', { file: { taken: '2020-07-02T11:00:00', zone: 540 } }),
    ];
    expect(trackClock(items, paris)).toBe(60);
  });

  it('with no photo of that time, is the place’s', () => {
    const seoul = along(37.5, 127, '2026-09-29T01:00:00Z');
    expect(trackClock(taken('2020-01-01T00:00:00'), seoul)).toBe(540);
    expect(trackClock([], [])).toBe(0);
  });

  it('leaves photos whose file has a place', () => {
    const seoul = along(37.5, 127, '2026-09-29T01:00:00Z');
    const items = [
      item('phone', { file: { taken: '2026-09-29T11:00:00', gps: BUSAN } }),
    ];
    expect(geotagItems(items, seoul, 540).size).toBe(0);
    expect(geotagItems(items, seoul, 540, true).size).toBe(1);
  });
});
