import type { GeoPoint } from './distance';
import { type LibraryItem, placeOf, takenOf } from './library';
import { clockAt } from './zone-places';

/*
 * Lightroom's tracklog (Map › Tracklog › Auto-Tag Photos): a GPX file a
 * phone or GPS logger kept while the camera took photos, read into timed
 * points, and each photo placed where the track was when it was taken (in
 * between two points, on the line between them). A camera's clock says
 * local time with no zone: `offset` says how far ahead of UTC it was, and
 * `trackClock` finds it. Photos that have a place already, or taken while
 * the track was off, are left as they are. Pure; nothing leaves the device.
 */

/** A point of a track: where, and when (ms since 1970, UTC). */
export type TrackPoint = GeoPoint & { at: number };

/** A gap longer than this in a track is time it was off, not a line, in ms. */
export const TRACK_GAP = 30 * 60_000;

const attribute = (tag: string, name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`).exec(tag)?.[1];

/**
 * A GPX file's timed points (track and route points), oldest first;
 * points with no time or place are left out. Every point is kept
 * (Lightroom stops at 50,000): placing a photo is a binary search.
 */
export function readTrack(gpx: string): TrackPoint[] {
  const points: TrackPoint[] = [];
  const pattern =
    /<(?:\w+:)?(trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?\1\s*>)/g;
  for (const match of gpx.matchAll(pattern)) {
    const latitude = Number(attribute(match[2], 'lat'));
    const longitude = Number(attribute(match[2], 'lon'));
    const time = /<(?:\w+:)?time>\s*([^<]+?)\s*<\//.exec(match[3] ?? '')?.[1];
    const at = time ? Date.parse(time) : Number.NaN;
    if (
      !Number.isFinite(at) ||
      !(Math.abs(latitude) <= 90) ||
      !(Math.abs(longitude) <= 180)
    ) {
      continue;
    }
    points.push({ latitude, longitude, at });
  }
  return points.sort((a, b) => a.at - b.at);
}

/**
 * Where a track was at `at` (ms, UTC): between the two points around it,
 * or at one within a minute when it is outside them. Null when the track
 * was off then.
 */
export function trackPlace(
  track: readonly TrackPoint[],
  at: number,
): GeoPoint | null {
  if (!track.length) return null;
  const near = 60_000;
  const first = track[0];
  const last = track[track.length - 1];
  if (at <= first.at) return first.at - at <= near ? place(first) : null;
  if (at >= last.at) return at - last.at <= near ? place(last) : null;
  let low = 0;
  let high = track.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (track[middle].at <= at) low = middle;
    else high = middle;
  }
  const a = track[low];
  const b = track[high];
  if (b.at - a.at > TRACK_GAP) {
    if (at - a.at <= near) return place(a);
    if (b.at - at <= near) return place(b);
    return null;
  }
  const t = b.at === a.at ? 0 : (at - a.at) / (b.at - a.at);
  return place({
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
  });
}

const place = ({ latitude, longitude }: GeoPoint): GeoPoint => ({
  latitude: Math.round(latitude * 1e6) / 1e6,
  longitude: Math.round(longitude * 1e6) / 1e6,
});

/**
 * Where each photo was taken by a track: photos with a capture time while
 * the track was on, with no place yet (`replace` places those with one
 * too). `offset` is the camera clock ahead of UTC, in minutes (Korea:
 * 540). By photo id.
 */
export function geotagItems(
  items: readonly LibraryItem[],
  track: readonly TrackPoint[],
  offset = 0,
  replace = false,
): Map<string, GeoPoint> {
  const placed = new Map<string, GeoPoint>();
  for (const item of items) {
    if (!replace && placeOf(item.info, item.file)) continue;
    const local = takenOf(item.info, item.file);
    if (local === null) continue;
    const found = trackPlace(track, local - offset * 60_000);
    if (found) placed.set(item.id, found);
  }
  return placed;
}

/** Every clock people go by, ahead of UTC in minutes. */
export const CLOCKS = [
  -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -150,
  -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360, 390, 420, 480,
  525, 540, 570, 600, 630, 660, 690, 720, 765, 780, 825, 840,
];

/** How much of the most a likelier clock may place and still be taken. */
const AS_GOOD = 0.95;

/**
 * How far ahead of UTC the camera's clock was, for photos taken along a
 * track, in minutes: what most of their files say, where any does; else
 * the clock where the track was that day; else the one of `here` (the
 * device's, a camera left as it is at home); else whichever puts the most
 * photos on the track. 0 with no track.
 */
export function trackClock(
  items: readonly LibraryItem[],
  track: readonly TrackPoint[],
  here?: number,
): number {
  if (!track.length) return 0;
  const taken = items.flatMap(({ info, file }) => {
    const at = takenOf(info, file);
    // A time the person set is on no camera's clock.
    return at === null
      ? []
      : [{ at, zone: info.taken ? undefined : file?.zone }];
  });
  const placed = (clock: number, times: readonly { at: number }[]) =>
    times.filter(({ at }) => trackPlace(track, at - clock * 60_000)).length;

  const said = new Map<number, { at: number }[]>();
  for (const { at, zone } of taken) {
    if (zone === undefined) continue;
    const alike = said.get(zone);
    if (alike) alike.push({ at });
    else said.set(zone, [{ at }]);
  }
  const files = [...said]
    .map(([clock, times]) => ({ clock, count: placed(clock, times) }))
    .filter(({ count }) => count)
    .sort((a, b) => b.count - a.count);
  if (files.length) return files[0].clock;

  const middle = track[track.length >> 1];
  const there = clockAt(middle, middle.at);
  const clocks = new Set([there, ...(here === undefined ? [] : [here])]);
  const ways = [...clocks, ...CLOCKS.filter((clock) => !clocks.has(clock))].map(
    (clock) => ({ clock, count: placed(clock, taken) }),
  );
  const most = Math.max(...ways.map(({ count }) => count));
  if (!most) return there;
  const likely = ways
    .slice(0, clocks.size)
    .find(({ count }) => count >= most * AS_GOOD);
  if (likely) return likely.clock;
  return ways
    .filter(({ count }) => count === most)
    .sort((a, b) => Math.abs(a.clock - there) - Math.abs(b.clock - there))[0]
    .clock;
}
