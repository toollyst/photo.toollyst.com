import { MAX_DURATION, type TimelineTrack, VIEW_TRACK } from '@photo/engine';
import type { PhotoDocument } from '../document';
import { chained, type Edit } from '../edit';
import { groupChain } from '../read';
import {
  keepingEnd,
  type MediaClip,
  mediaClips,
  shiftTracks,
  withValues,
} from './media-clips';
import { AUDIO_TOOL, setTrack, timelineOf } from './timeline';

/** Photoshop's transitions: fade (to what is under), with black, white or a color, or cross fade. */
export const TRANSITIONS = [
  'fade',
  'fade-black',
  'fade-white',
  'fade-color',
  'cross-fade',
] as const;
export type Transition = (typeof TRANSITIONS)[number];

export type TransitionChange = {
  kind: Transition;
  /** Which end of the clip. */
  at: 'start' | 'end';
  seconds: number;
  /** fade-color: the color (#rrggbb). */
  color?: string;
};

/** Where a layer is in the stack: the place of its first step. */
function stackIndex(photo: PhotoDocument, id: string): number {
  return photo.steps.findIndex(
    (step) =>
      step.id === id || groupChain(photo.groups, step.groupId).includes(id),
  );
}

/**
 * A transition at one end of the clip of `id`, as Photoshop's: a fade (to
 * what is under it, or with black, white or a color), or a cross fade with
 * the clip that ends where
 * it starts (or starts where it ends): the two overlap by `seconds` about
 * the cut and the one on top fades across. One undo; null when there is
 * no such clip next to it.
 */
export function addTransition(
  photo: PhotoDocument,
  id: string,
  { kind, at, seconds, color }: TransitionChange,
): Edit | null {
  const length =
    Math.round(Math.min(MAX_DURATION, Math.max(0, seconds)) * 1000) / 1000;
  if (!(length > 0)) return null;
  const done = (edit: Edit | null) =>
    edit ? { ...edit, label: 'Add transition' } : null;
  if (kind !== 'cross-fade') {
    const fadeColor =
      kind === 'fade-black'
        ? '#000000'
        : kind === 'fade-white'
          ? '#ffffff'
          : kind === 'fade-color'
            ? (color ?? '#000000')
            : null;
    return done(
      setTrack(
        photo,
        id,
        at === 'start'
          ? { fadeIn: length, fadeInColor: fadeColor }
          : { fadeOut: length, fadeOutColor: fadeColor },
      ),
    );
  }
  const found = timelineOf(photo);
  if (!found || id === VIEW_TRACK) return null;
  const { tracks, duration } = found.timeline;
  const isSound = (each: string) =>
    photo.steps.some((step) => step.id === each && step.toolId === AUDIO_TOOL);
  const span = (track: TimelineTrack) => ({
    track,
    start: track.start ?? 0,
    end: Math.min(track.end ?? duration, duration),
  });
  const me = tracks.find((track) => track.id === id);
  if (!me) return null;
  const mine = span(me);
  const cut = at === 'start' ? mine.start : mine.end;
  // The clip on the other side of the cut: the nearest that touches it.
  const other = tracks
    .filter(
      (track) =>
        track.id !== id &&
        track.id !== VIEW_TRACK &&
        isSound(track.id) === isSound(id) &&
        stackIndex(photo, track.id) >= 0,
    )
    .map(span)
    .map((each) => ({
      ...each,
      gap: Math.abs((at === 'start' ? each.end : each.start) - cut),
    }))
    .filter((each) => each.gap < 0.05)
    .sort((a, b) => a.gap - b.gap)[0];
  if (!other) return null;
  const [first, second] = at === 'start' ? [other, mine] : [mine, other];
  const media = crossMedia(photo, first.track.id, second.track.id, length);
  if (media) return done(media);
  const half = length / 2;
  const upper =
    stackIndex(photo, first.track.id) > stackIndex(photo, second.track.id)
      ? first
      : second;
  return done(
    chained(photo, [
      (now) =>
        setTrack(now, first.track.id, {
          end: Math.round((cut + half) * 1000) / 1000,
          ...(upper === first ? { fadeOut: length, fadeOutColor: null } : {}),
        }),
      (now) =>
        setTrack(now, second.track.id, {
          start: Math.max(0, Math.round((cut - half) * 1000) / 1000),
          ...(upper === second ? { fadeIn: length, fadeInColor: null } : {}),
        }),
    ]),
  );
}

/**
 * Two clips that play a file, one going over into the other in `length`
 * seconds: each shown so much longer out of what its file has more, half
 * and half where it can be; what isn't there is made up for by the second,
 * and all after it, coming earlier. Null when one of them plays none.
 */
function crossMedia(
  photo: PhotoDocument,
  firstId: string,
  secondId: string,
  length: number,
): Edit | null {
  const clips = mediaClips(photo);
  const first = clips.find(({ id }) => id === firstId);
  const second = clips.find(({ id }) => id === secondId);
  if (!first || !second || first.kind !== second.kind) return null;
  const secondsOf = ({ start, end }: MediaClip) => end - start;
  const over = Math.min(length, secondsOf(first) / 2, secondsOf(second) / 2);
  const after = Math.max(
    0,
    first.whole > 0
      ? (first.whole - first.from) / first.speed - secondsOf(first)
      : over,
  );
  const before = second.from / second.speed;
  const half = over / 2;
  const longer = Math.min(after, Math.max(half, over - before));
  const sooner = Math.min(before, over - longer);
  const missing = over - longer - sooner;
  const isAbove = stackIndex(photo, secondId) > stackIndex(photo, firstId);
  const isSound = first.kind === 'sound';
  return keepingEnd(photo, 'Add transition', [
    (now) =>
      withValues(
        now,
        new Map([
          [second.stepId, { inPoint: second.from - sooner * second.speed }],
        ]),
      ),
    (now) =>
      setTrack(now, secondId, {
        start: second.start - sooner,
        ...(isAbove || isSound ? { fadeIn: over, fadeInColor: null } : {}),
      }),
    (now) =>
      setTrack(now, firstId, {
        end: first.end + longer,
        ...(!isAbove || isSound ? { fadeOut: over, fadeOutColor: null } : {}),
      }),
    (now) =>
      missing > 0.001
        ? shiftTracks(now, (start, id) =>
            id === secondId || (id !== firstId && start >= first.end - 0.001)
              ? -missing
              : 0,
          )
        : null,
  ]);
}
