import { describe, expect, it } from 'vitest';

import {
  distanceKm,
  fromMap,
  isOnMap,
  kmPerPixel,
  leastZoom,
  mapOf,
  mapRound,
  onMap,
  placesUnder,
  pullMap,
  readPlace,
  ringOnMap,
  scaleLength,
  settleView,
  worldOf,
  zoomMap,
} from '../../src';

const SIZE = { width: 800, height: 600 };
const SEOUL = { latitude: 37.5665, longitude: 126.978 };
const BUSAN = { latitude: 35.1796, longitude: 129.0756 };
const VIEW = { ...SEOUL, zoom: 11 };

describe('the map', () => {
  it('has the world as street maps have it', () => {
    expect(worldOf({ latitude: 0, longitude: 0 })).toEqual({ x: 0.5, y: 0.5 });
    // The tile of Seoul's city hall at zoom 10 (256 px): 873, 396.
    const { x, y } = worldOf(SEOUL);
    expect([Math.floor(x * 1024), Math.floor(y * 1024)]).toEqual([873, 396]);
  });

  it('puts a place on it and takes it off again', () => {
    expect(onMap(VIEW, SIZE, SEOUL)).toEqual({ x: 400, y: 300 });
    for (const at of [
      { x: 0, y: 0 },
      { x: 799, y: 12 },
      { x: 13, y: 577 },
    ]) {
      const back = onMap(VIEW, SIZE, fromMap(VIEW, SIZE, at));
      expect(back.x).toBeCloseTo(at.x, 5);
      expect(back.y).toBeCloseTo(at.y, 5);
    }
    // 38 m to a pixel there at this zoom, whichever way it is asked.
    const there = fromMap(VIEW, SIZE, { x: 500, y: 300 });
    expect(distanceKm(SEOUL, there)).toBeCloseTo(100 * kmPerPixel(VIEW), 3);
  });

  it('keeps what is under the pointer there as it goes nearer', () => {
    const at = { x: 610, y: 130 };
    const under = fromMap(VIEW, SIZE, at);
    const near = zoomMap(VIEW, SIZE, 14.3, at);
    expect(near.zoom).toBe(14.3);
    expect(onMap(near, SIZE, under).x).toBeCloseTo(at.x, 5);
    expect(onMap(near, SIZE, under).y).toBeCloseTo(at.y, 5);
  });

  it('is pulled as far as the hand goes, and never past the world', () => {
    const pulled = pullMap(VIEW, SIZE, { x: 70, y: -40 });
    expect(onMap(pulled, SIZE, SEOUL).x).toBeCloseTo(470, 5);
    expect(onMap(pulled, SIZE, SEOUL).y).toBeCloseTo(260, 5);
    const far = settleView({ latitude: 89, longitude: 0, zoom: -3 }, SIZE);
    expect(far.zoom).toBe(leastZoom(SIZE));
    expect(fromMap(far, SIZE, { x: 0, y: 0 }).latitude).toBeCloseTo(85.05, 1);
    // Round the world and home again.
    let round = { latitude: 0, longitude: 179.9, zoom: 4 };
    round = pullMap(round, SIZE, { x: -100, y: 0 });
    expect(round.longitude).toBeLessThan(-170);
  });

  it('shows all of some places, round the world the short way', () => {
    const both = mapOf([SEOUL, BUSAN], SIZE);
    expect(both).not.toBeNull();
    if (!both) return;
    expect(isOnMap(both, SIZE, SEOUL) && isOnMap(both, SIZE, BUSAN)).toBe(true);
    const span = Math.abs(
      onMap(both, SIZE, SEOUL).y - onMap(both, SIZE, BUSAN).y,
    );
    expect(span).toBeCloseTo(600 - 96, 0);
    // Fiji and Samoa: over the date line, not over Africa.
    const sea = mapOf(
      [
        { latitude: -18, longitude: 178 },
        { latitude: -14, longitude: -172 },
      ],
      SIZE,
    );
    expect(Math.abs(sea?.longitude ?? 0)).toBeGreaterThan(170);
    expect(sea?.zoom).toBeGreaterThan(5);
    expect(mapOf([], SIZE)).toBeNull();
    expect(mapOf([SEOUL, SEOUL], SIZE)?.zoom).toBe(15);
  });

  it('draws what is within some km of a place', () => {
    const place = { ...SEOUL, km: 5 };
    const view = mapRound(place, SIZE);
    const ring = ringOnMap(view, SIZE, place);
    for (const at of ring) {
      expect(distanceKm(SEOUL, fromMap(view, SIZE, at))).toBeCloseTo(5, 2);
    }
    expect(Math.min(...ring.map(({ y }) => y))).toBeGreaterThan(20);
    expect(Math.min(...ring.map(({ y }) => y))).toBeLessThan(40);
    expect([0.0123, 0.4, 7, 1999].map(scaleLength)).toEqual([
      0.01, 0.2, 5, 1000,
    ]);
  });

  it('finds the photos under a press, the nearest first', () => {
    const near = fromMap(VIEW, SIZE, { x: 405, y: 300 });
    expect(
      placesUnder(VIEW, SIZE, [BUSAN, near, SEOUL], { x: 401, y: 300 }, 8),
    ).toEqual([2, 1]);
  });
});

describe('a place written down', () => {
  const near = (text: string) => {
    const place = readPlace(text);
    return (
      place && [
        Number(place.latitude.toFixed(4)),
        Number(place.longitude.toFixed(4)),
      ]
    );
  };

  it.each([
    '37.5665, 126.978',
    '(37.5665, 126.978)',
    '37.5665 126.978',
    '37.5665,126.978',
    '37,5665 126,978',
    '37,5665; 126,978',
    '37.5665° N, 126.978° E',
    'N 37.5665 E 126.978',
    'E126.978 N37.5665',
    '37°33′59.4″N 126°58′40.8″E',
    '37°33\'59.4"N 126°58\'40.8"E',
    '37 33 59.4 N 126 58 40.8 E',
    "37° 33.99' N, 126° 58.68' E",
    '37:33:59.4, 126:58:40.8',
    'geo:37.5665,126.978?z=12',
    'https://www.google.com/maps/@37.5665,126.978,15z',
    'https://www.google.com/maps/place/City+Hall/@37.1,126.1,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d37.5665!4d126.978',
    'https://maps.google.com/?q=37.5665%2C126.978',
    'https://www.google.com/maps/search/?api=1&query=37.5665,126.978',
    'https://maps.apple.com/?ll=37.5665,126.978&q=City%20Hall',
    'https://www.openstreetmap.org/?mlat=37.5665&mlon=126.978#map=5/1.0/2.0',
    'https://www.openstreetmap.org/#map=15/37.5665/126.978',
    'https://map.kakao.com/link/map/시청,37.5665,126.978',
  ])('%s', (text) => {
    expect(near(text)).toEqual([37.5665, 126.978]);
  });

  it('knows south and west', () => {
    expect(near('33°52′S 151°12′E')).toEqual([-33.8667, 151.2]);
    expect(near('40.7128, -74.006')).toEqual([40.7128, -74.006]);
    expect(near('40.7128 N 74.006 W')).toEqual([40.7128, -74.006]);
  });

  it.each([
    '',
    'Seoul',
    '37.5665',
    '137.5, 226.9',
    '37.5 N, 126.9 N',
    '1 2 3',
    '37 75 00 N 126 00 00 E',
    'https://maps.app.goo.gl/abcdef',
    '2026-09-29',
  ])('says none: %s', (text) => {
    expect(readPlace(text)).toBeNull();
  });
});
