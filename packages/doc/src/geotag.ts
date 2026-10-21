import { type GeoPoint, type LibraryItem, takenOf } from './library';

/*
 * Lightroom's tracklog (Map › Tracklog › Auto-Tag Photos): a GPX file a
 * phone or GPS logger kept while the camera took photos, read into timed
 * points, and each photo placed where the track was when it was taken (in
 * between two points, on the line between them). A camera's clock says
 * local time with no zone: `offset` says how far ahead of UTC it was.
 * Photos the person placed already, or taken while the track was off, are
 * left as they are. Pure; nothing leaves the device.
 */

/** A point of a track: where, and when (ms since 1970, UTC). */
export type TrackPoint = GeoPoint & { at: number };

/** The most points kept from one file. */
export const MAX_TRACK_POINTS = 200_000;

/** A gap longer than this in a track is time it was off, not a line, in ms. */
export const TRACK_GAP = 30 * 60_000;

const attribute = (tag: string, name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`).exec(tag)?.[1];

/**
 * A GPX file's timed points (track and route points), oldest first;
 * points with no time or place are left out.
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
    if (points.length >= MAX_TRACK_POINTS) break;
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
 * the track was on, not placed by the person already (`replace` places
 * those too). `offset` is the camera clock ahead of UTC, in minutes (Korea:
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
    if (item.info.location && !replace) continue;
    const local = takenOf(item.info, item.file);
    if (local === null) continue;
    const found = trackPlace(track, local - offset * 60_000);
    if (found) placed.set(item.id, found);
  }
  return placed;
}
