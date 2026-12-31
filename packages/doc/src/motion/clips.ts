import {
  type KeyEase,
  type TimeKey,
  type TimelineTrack,
  TRACK_CHANNELS,
  type TrackChannel,
  VIEW_TRACK,
} from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import {
  endsWithClips,
  keepingEnd,
  LEAST,
  mediaClips,
  trimMedia,
} from './media-clips';
import { setTimeline, setTrack, timelineOf } from './timeline';

/*
 * What a hand does on the timeline: a clip moved in time with its keys, an
 * end of it pulled, keys picked and moved, taken away or eased, and what a
 * layer is at a moment said as keys there. Each is one edit.
 */

/** A key, by its track, its channel and when it is. */
export type KeyRef = { id: string; channel: TrackChannel; t: number };

const at = (t: number) => Math.round(t * 1000) / 1000;
const isAt = (a: number, b: number) => Math.abs(a - b) < 1e-3;

const trackOf = (photo: PhotoDocument, id: string): TimelineTrack =>
  timelineOf(photo)?.timeline.tracks.find((track) => track.id === id) ?? { id };

const lengthOf = (photo: PhotoDocument) =>
  timelineOf(photo)?.timeline.duration ?? 5;

/** When a clip is on: from its start to its end, or the timeline's. */
export function clipSpan(photo: PhotoDocument, id: string) {
  const duration = lengthOf(photo);
  const track = trackOf(photo, id);
  return {
    start: track.start ?? 0,
    end: Math.min(track.end ?? duration, duration),
  };
}

/**
 * Clips moved by so long, their keys with them, as far as the timeline goes:
 * a sound may go on past its end, and it goes on with its last video. The
 * first of them says how far.
 */
export function moveClips(
  photo: PhotoDocument,
  ids: readonly string[],
  by: number,
): Edit | null {
  const duration = lengthOf(photo);
  const tracks = timelineOf(photo)?.timeline.tracks ?? [];
  if (!ids.length) return null;
  const media = mediaClips(photo);
  const grows = endsWithClips(photo);
  const spans = ids.map((id) => {
    const track = tracks.find((each) => each.id === id);
    const start = track?.start ?? 0;
    const end = track?.end ?? duration;
    const kind = media.find((clip) => clip.id === id)?.kind;
    const most =
      kind === 'video' && grows
        ? Number.POSITIVE_INFINITY
        : duration - (kind === 'sound' ? start + LEAST : end);
    return { id, start, end, most: Math.max(0, most) };
  });
  const least = -Math.min(...spans.map(({ start }) => start));
  const most = Math.min(...spans.map((span) => span.most));
  const step = at(Math.max(least, Math.min(most, by)));
  if (!step) return null;
  const all: TimelineTrack[] = [
    ...tracks,
    ...ids
      .filter((id) => !tracks.some((track) => track.id === id))
      .map((id) => ({ id })),
  ];
  const moved = all.map((track) => {
    const span = spans.find(({ id }) => id === track.id);
    if (!span) return track;
    return {
      ...track,
      start: at(span.start + step),
      end: at(span.end + step),
      ...(track.keys
        ? { keys: eachKey(track, (key) => ({ ...key, t: at(key.t + step) })) }
        : {}),
    };
  });
  return keepingEnd(photo, 'Move clip', [
    (now) => setTimeline(now, { tracks: moved }),
  ]);
}

function eachKey(
  track: TimelineTrack,
  change: (key: TimeKey, channel: TrackChannel) => TimeKey | null,
): NonNullable<TimelineTrack['keys']> {
  const keys: NonNullable<TimelineTrack['keys']> = {};
  for (const channel of TRACK_CHANNELS) {
    const list = track.keys?.[channel]?.flatMap(
      (key) => change(key, channel) ?? [],
    );
    if (list?.length) keys[channel] = list;
  }
  return keys;
}

/** An end of a clip pulled to `t`, never past its other end. */
export function trimClip(
  photo: PhotoDocument,
  id: string,
  edge: 'start' | 'end',
  t: number,
): Edit | null {
  if (id === VIEW_TRACK) return null;
  if (mediaClips(photo).some((clip) => clip.id === id)) {
    return trimMedia(photo, id, edge, t);
  }
  const duration = lengthOf(photo);
  const { start, end } = clipSpan(photo, id);
  const to =
    edge === 'start'
      ? Math.max(0, Math.min(end - LEAST, t))
      : Math.min(duration, Math.max(start + LEAST, t));
  const edit = setTrack(photo, id, { [edge]: at(to) });
  return edit && { ...edit, label: 'Trim clip' };
}

/** Every key of a track, those at one moment together: a mark on its row each. */
export function keyMoments(
  track: TimelineTrack | undefined,
): { t: number; keys: KeyRef[]; ease: KeyEase }[] {
  const byTime = new Map<number, { keys: KeyRef[]; ease: KeyEase }>();
  if (!track) return [];
  for (const channel of TRACK_CHANNELS) {
    for (const key of track.keys?.[channel] ?? []) {
      const same = byTime.get(key.t) ?? {
        keys: [],
        ease: key.ease ?? 'linear',
      };
      same.keys.push({ id: track.id, channel, t: key.t });
      byTime.set(key.t, same);
    }
  }
  return [...byTime]
    .map(([t, each]) => ({ t, ...each }))
    .sort((a, b) => a.t - b.t);
}

const isIn = (
  refs: readonly KeyRef[],
  id: string,
  channel: string,
  t: number,
) =>
  refs.some(
    (ref) => ref.id === id && ref.channel === channel && isAt(ref.t, t),
  );

/** Changes the keys said, on whichever tracks they are. */
function changeKeys(
  photo: PhotoDocument,
  refs: readonly KeyRef[],
  label: string,
  change: (key: TimeKey) => TimeKey | null,
): Edit | null {
  const found = timelineOf(photo);
  if (!found || !refs.length) return null;
  const edit = setTimeline(photo, {
    tracks: found.timeline.tracks.map((track) => {
      if (!refs.some(({ id }) => id === track.id)) return track;
      const { keys: _, ...rest } = track;
      const moved = eachKey(track, (key, channel) =>
        isIn(refs, track.id, channel, key.t) ? null : key,
      );
      // What is changed goes over what was where it comes to.
      for (const channel of TRACK_CHANNELS) {
        for (const key of track.keys?.[channel] ?? []) {
          if (!isIn(refs, track.id, channel, key.t)) continue;
          const next = change(key);
          if (!next) continue;
          moved[channel] = [
            ...(moved[channel] ?? []).filter(({ t }) => !isAt(t, next.t)),
            next,
          ].sort((a, b) => a.t - b.t);
        }
      }
      return Object.keys(moved).length ? { ...rest, keys: moved } : rest;
    }),
  });
  return edit && { ...edit, label };
}

/** Keys moved by so long together, none past the timeline's ends. */
export function moveKeys(
  photo: PhotoDocument,
  refs: readonly KeyRef[],
  by: number,
): Edit | null {
  if (!refs.length) return null;
  const times = refs.map(({ t }) => t);
  const step = at(
    Math.max(
      -Math.min(...times),
      Math.min(lengthOf(photo) - Math.max(...times), by),
    ),
  );
  if (!step) return null;
  return changeKeys(photo, refs, 'Move keyframe', (key) => ({
    ...key,
    t: at(key.t + step),
  }));
}

export const removeKeys = (photo: PhotoDocument, refs: readonly KeyRef[]) =>
  changeKeys(photo, refs, 'Remove keyframe', () => null);

/** How keys go on to the ones after them. */
export const easeKeys = (
  photo: PhotoDocument,
  refs: readonly KeyRef[],
  ease: KeyEase,
) =>
  changeKeys(photo, refs, 'Keyframe pace', ({ ease: _, ...key }) =>
    ease === 'linear' ? key : { ...key, ease },
  );

/**
 * What a layer is at `t`, said as keys there: the channels given, the rest
 * as they are. A channel with no key yet gets one, so all of the clip has
 * it; from the second on it goes from one to the other.
 */
export function keyAt(
  photo: PhotoDocument,
  id: string,
  t: number,
  values: Partial<Record<TrackChannel, number>>,
): Edit | null {
  const track = trackOf(photo, id);
  const keys: Partial<Record<TrackChannel, TimeKey[]>> = {};
  for (const channel of TRACK_CHANNELS) {
    const value = values[channel];
    if (value === undefined) continue;
    const before = track.keys?.[channel] ?? [];
    const own = before.find((key) => isAt(key.t, t));
    keys[channel] = [
      ...before.filter((key) => key !== own),
      { ...(own ?? { ease: 'smooth' as const }), t: at(t), value },
    ];
  }
  if (!Object.keys(keys).length) return null;
  // A place is both ways at once: the one with no keys yet is held where
  // the other has them, so that only this moment's place is another.
  for (const [one, other] of [
    ['x', 'y'],
    ['y', 'x'],
  ] as const) {
    if (!keys[one] || track.keys?.[one]?.length) continue;
    const held = (track.keys?.[other] ?? [])
      .filter((key) => !isAt(key.t, t))
      .map((key) => ({ ...key, value: 0 }));
    keys[one] = [...held, ...keys[one]].sort((a, b) => a.t - b.t);
  }
  const edit = setTrack(photo, id, { keys });
  return edit && { ...edit, label: 'Keyframe' };
}
