import {
  getLayerSpec,
  normalizeValue,
  type TimelineTrack,
  TRACK_CHANNELS,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { chained, type Edit, toolStep } from '../edit';
import { duplicate } from '../edits';
import { removeLayers } from '../layers/layer-list';
import { layerName } from '../layers/layer-name';
import { groupSteps, isStepOn } from '../read';
import {
  AUDIO_TOOL,
  clipTrack,
  setTimeline,
  setTrack,
  speedOf,
  timelineOf,
  VIDEO_TOOL,
} from './timeline';

/*
 * Clips that play a file, a video or a sound, as a hand works on them: an
 * end pulled takes along where in its file it starts, one is cut in two,
 * the gaps between them closed. What is laid over them goes along with the
 * clips it is over, and the timeline ends with the last of them as long as
 * it did before.
 */

/** Shorter than this a clip isn't, in seconds. */
export const LEAST = 0.05;
/** Nearer than this, two times are one. */
const SAME = 1.5e-3;

const at = (t: number) => Math.round(t * 1000) / 1000;
/** Where in a file: finer, so that pulling an end to and fro stays where it was. */
const within = (t: number) => Math.round(t * 1e6) / 1e6;

export type MediaClip = {
  /** What its track is of: the layer a video is on, a sound's own step. */
  id: string;
  /** The step that plays the file. */
  stepId: string;
  kind: 'video' | 'sound';
  /** The file; '' where it has none yet. */
  asset: string;
  /** When it is on, in seconds of the timeline. */
  start: number;
  end: number;
  /** Where in its file it starts, and how long that is. */
  from: number;
  whole: number;
  /** 1 as recorded. */
  speed: number;
  keepsPitch: boolean;
  /** 100 as recorded. */
  volume: number;
};

/** The clips of a photo that play a file, whether they are shown or not. */
export function mediaClips(photo: PhotoDocument): MediaClip[] {
  const timeline = timelineOf(photo)?.timeline;
  const duration = timeline?.duration ?? 5;
  return photo.steps.flatMap((step): MediaClip[] => {
    const isSound = step.toolId === AUDIO_TOOL;
    if (!isSound && step.toolId !== VIDEO_TOOL) return [];
    const asset = String(
      (isSound ? step.values.audio : step.values.video) ?? '',
    );
    const track = clipTrack(photo, timeline?.tracks ?? [], step);
    return [
      {
        id: track?.id ?? step.groupId ?? step.id,
        stepId: step.id,
        kind: isSound ? 'sound' : 'video',
        asset,
        start: track?.start ?? 0,
        end: Math.min(track?.end ?? duration, duration),
        from: Number(step.values.inPoint) || 0,
        whole: Number(step.values.length) || 0,
        speed: speedOf(step),
        keepsPitch: step.values.keepsPitch !== false,
        volume: Number(step.values.volume ?? 100),
      },
    ];
  });
}

/** The clips a timeline ends with: its videos, or its sounds where it has none. */
const leading = (clips: readonly MediaClip[]) => {
  const videos = clips.filter(({ kind }) => kind === 'video');
  return videos.length ? videos : clips;
};

/** When the last of them ends as its track says, past the timeline's end too. */
function lastEnd(photo: PhotoDocument): number | null {
  const tracks = timelineOf(photo)?.timeline.tracks ?? [];
  const ends = leading(mediaClips(photo)).map(
    ({ id, end }) => tracks.find((track) => track.id === id)?.end ?? end,
  );
  return ends.length ? Math.max(...ends) : null;
}

/** Whether the timeline ends where the last of its clips does. */
export function endsWithClips(photo: PhotoDocument): boolean {
  const timeline = timelineOf(photo)?.timeline;
  const last = lastEnd(photo);
  return (
    !!timeline && last !== null && Math.abs(last - timeline.duration) < SAME
  );
}

/** An edit after which the timeline ends with its last clip, where it did before it. */
export function keepingEnd(
  photo: PhotoDocument,
  label: string,
  makers: ((now: PhotoDocument) => Edit<unknown> | null)[],
): Edit | null {
  const follows = endsWithClips(photo);
  const edit = chained(photo, [
    ...makers,
    (now) => {
      const last = follows ? lastEnd(now) : null;
      return last ? setTimeline(now, { duration: last }) : null;
    },
  ]);
  return edit && { ...edit, label };
}

/** Values of these steps, each by its id. */
export const withValues = (
  photo: PhotoDocument,
  values: ReadonlyMap<string, Record<string, unknown>>,
): Edit | null =>
  values.size
    ? {
        label: 'Clip',
        steps: photo.steps.map((step) => {
          const own = values.get(step.id);
          return own ? { ...step, values: { ...step.values, ...own } } : step;
        }),
        selection: photo.selection,
        result: undefined,
      }
    : null;

/**
 * An end of a clip that plays a file pulled to `t`: what is seen and heard
 * stays where it was, less or more of it shown, never past what the file
 * has. Null when `id` is no such clip.
 */
export function trimMedia(
  photo: PhotoDocument,
  id: string,
  edge: 'start' | 'end',
  t: number,
): Edit | null {
  const clips = mediaClips(photo).filter((clip) => clip.id === id);
  if (!clips.length) return null;
  const { start, end } = clips[0];
  const { duration } = timelineOf(photo)?.timeline ?? { duration: end };
  if (edge === 'end') {
    const most = Math.min(
      endsWithClips(photo) ? Number.POSITIVE_INFINITY : duration,
      ...clips.map(({ from, whole, speed }) =>
        whole > 0 ? start + (whole - from) / speed : Number.POSITIVE_INFINITY,
      ),
    );
    const to = at(Math.min(most, Math.max(start + LEAST, t)));
    return keepingEnd(photo, 'Trim clip', [
      (now) => setTrack(now, id, { end: to }),
    ]);
  }
  const least = Math.max(
    0,
    ...clips.map(({ from, speed }) => start - from / speed),
  );
  const to = at(Math.max(least, Math.min(end - LEAST, t)));
  if (to === start) return null;
  return keepingEnd(photo, 'Trim clip', [
    (now) => setTrack(now, id, { start: to }),
    (now) =>
      withValues(
        now,
        new Map(
          clips.map(({ stepId, from, speed }) => [
            stepId,
            { inPoint: within(Math.max(0, from + (to - start) * speed)) },
          ]),
        ),
      ),
  ]);
}

/** The keys that say how a track is from `from` to `to`: those there, and the nearest to either side. */
function keysWithin(
  track: TimelineTrack,
  from: number,
  to: number,
): TimelineTrack['keys'] {
  const keys: NonNullable<TimelineTrack['keys']> = {};
  for (const channel of TRACK_CHANNELS) {
    const list = track.keys?.[channel];
    if (!list?.length) continue;
    const first = Math.max(
      0,
      list.findLastIndex(({ t }) => t <= from),
    );
    const after = list.findIndex(({ t }) => t >= to);
    keys[channel] = list.slice(first, after < 0 ? undefined : after + 1);
  }
  return keys;
}

/**
 * Clips cut in two at `t`, those of `ids` that are on then: each a layer
 * more, that goes on where the first ends, so nothing looks or sounds
 * otherwise until one of them is changed. The result: the second parts.
 */
export function splitClips(
  photo: PhotoDocument,
  ids: readonly string[],
  t: number,
): Edit<string[]> | null {
  const timeline = timelineOf(photo)?.timeline;
  if (!timeline) return null;
  const cut = at(t);
  const media = mediaClips(photo);
  const made: string[] = [];
  const edit = chained(
    photo,
    ids.flatMap((id) => {
      const track: TimelineTrack = timeline.tracks.find(
        (each) => each.id === id,
      ) ?? { id };
      const start = track.start ?? 0;
      const end = track.end ?? timeline.duration;
      const isOn =
        cut >= start + LEAST && cut <= Math.min(end, timeline.duration) - LEAST;
      if (!isOn) return [];
      const isGroup = !!photo.groups[id];
      let copy: string | undefined;
      let copies: [Step, Step][] = [];
      return [
        (now: PhotoDocument) => {
          const before = isGroup
            ? groupSteps(now, id)
            : now.steps.filter((step) => step.id === id);
          const doubled = duplicate(
            now,
            isGroup
              ? { kind: 'group', groupId: id }
              : { kind: 'step', stepId: id },
          );
          if (!doubled) return null;
          const own = new Set(now.steps.map((step) => step.id));
          const fresh = doubled.steps.filter((step) => !own.has(step.id));
          copies = before.map((step, i) => [step, fresh[i]]);
          copy = isGroup
            ? Object.keys(doubled.groups ?? {}).find(
                (group) =>
                  !now.groups[group] &&
                  doubled.groups?.[group].parent === now.groups[id].parent,
              )
            : fresh[0]?.id;
          if (!copy) return null;
          made.push(copy);
          return isGroup && doubled.groups
            ? {
                ...doubled,
                groups: {
                  ...doubled.groups,
                  [copy]: {
                    ...doubled.groups[copy],
                    name: now.groups[id].name,
                  },
                },
              }
            : doubled;
        },
        (now: PhotoDocument) => {
          if (!copy) return null;
          const second = copy;
          const ofIt = new Map(copies.map(([from, to]) => [from.id, to]));
          const { fadeOut, fadeOutColor, ...first } = track;
          const { fadeIn: _, fadeInColor: __, ...rest } = track;
          const tracks = timelineOf(now)?.timeline.tracks ?? [];
          return setTimeline(now, {
            tracks: [
              ...tracks.filter((each) => each.id !== id),
              {
                ...first,
                end: cut,
                ...(track.keys ? { keys: keysWithin(track, start, cut) } : {}),
              },
              {
                ...rest,
                id: second,
                start: cut,
                end,
                ...(track.keys ? { keys: keysWithin(track, cut, end) } : {}),
              },
              // What moves on the layer by itself moves on both.
              ...tracks.flatMap((each) => {
                const twin = ofIt.get(each.id);
                return twin && each.id !== id ? [{ ...each, id: twin.id }] : [];
              }),
            ],
          });
        },
        (now: PhotoDocument) =>
          withValues(
            now,
            new Map(
              copies.flatMap(([from, to]) => {
                const clip = media.find(({ stepId }) => stepId === from.id);
                return clip
                  ? [
                      [
                        to.id,
                        {
                          inPoint: within(
                            clip.from + (cut - start) * clip.speed,
                          ),
                        },
                      ] as const,
                    ]
                  : [];
              }),
            ),
          ),
      ];
    }),
  );
  return edit && made.length
    ? { ...edit, label: 'Split clip', result: made }
    : null;
}

/** Each track that starts at some time moved by what `by` says of it, its keys with it. */
export function shiftTracks(
  photo: PhotoDocument,
  by: (start: number, id: string) => number,
): Edit | null {
  const timeline = timelineOf(photo)?.timeline;
  if (!timeline) return null;
  return setTimeline(photo, {
    tracks: timeline.tracks.map((track) => {
      const { start = 0, end = timeline.duration } = track;
      const step = by(start, track.id);
      if (!step) return track;
      return {
        ...track,
        start: at(start + step),
        end: at(end + step),
        ...(track.keys
          ? {
              keys: Object.fromEntries(
                Object.entries(track.keys).map(([channel, keys]) => [
                  channel,
                  keys.map((key) => ({ ...key, t: at(key.t + step) })),
                ]),
              ),
            }
          : {}),
      };
    }),
  });
}

/** The times no video is on, before the last of them ends; with no video, no sound. */
export function clipGaps(
  photo: PhotoDocument,
): { start: number; end: number }[] {
  const spans = [...leading(mediaClips(photo))].sort(
    (a, b) => a.start - b.start,
  );
  const gaps: { start: number; end: number }[] = [];
  let until = 0;
  for (const { start, end } of spans) {
    if (start > until + SAME) gaps.push({ start: until, end: start });
    until = Math.max(until, end);
  }
  return gaps;
}

/**
 * The gaps between clips closed: each goes up to the one before it, and
 * what starts after a gap (words over a clip, its sound) goes along.
 */
export function closeGaps(photo: PhotoDocument): Edit | null {
  const gaps = clipGaps(photo);
  if (!gaps.length) return null;
  return keepingEnd(photo, 'Remove the gaps', [
    (now) =>
      shiftTracks(now, (start) => {
        let gone = 0;
        for (const gap of gaps) {
          if (start <= gap.start + SAME) break;
          gone += Math.min(start, gap.end) - gap.start;
        }
        return -gone;
      }),
  ]);
}

/** Clips taken off, a layer or a sound each; the timeline ends with the last of those left. */
export function removeClips(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit | null {
  const sounds = ids.filter((id) =>
    photo.steps.some((step) => step.id === id && step.toolId === AUDIO_TOOL),
  );
  const layers = ids.filter((id) => !sounds.includes(id));
  const edit = keepingEnd(photo, 'Remove clip', [
    (now) => (layers.length ? removeLayers(now, layers) : null),
    (now) =>
      sounds.length
        ? {
            label: 'Remove clip',
            steps: now.steps.filter(({ id }) => !sounds.includes(id)),
            selection: now.selection,
            result: undefined,
          }
        : null,
    (now) => {
      const { tracks = [] } = timelineOf(now)?.timeline ?? {};
      const kept = tracks.filter(
        ({ id }) =>
          !ids.includes(id) ||
          !!now.groups[id] ||
          now.steps.some((step) => step.id === id),
      );
      return kept.length < tracks.length
        ? setTimeline(now, { tracks: kept })
        : null;
    },
  ]);
  return edit;
}

/**
 * How fast a clip plays (%): the same of its file in less or more time.
 * After a video, what starts by then or later moves with its end; the
 * timeline too, where it ended with it. `id`: what plays it, or a layer it
 * is on.
 */
export function setClipSpeed(
  photo: PhotoDocument,
  id: string,
  speed: number,
): Edit | null {
  const clip = clipOf(photo, id);
  const spec = getLayerSpec('video')?.props.speed;
  if (!clip || !spec) return null;
  const next = Number(normalizeValue(spec, speed)) / 100;
  if (Math.abs(next - clip.speed) < 1e-6) return null;
  const { start, end, from, whole } = clip;
  const tracks = timelineOf(photo)?.timeline.tracks;
  const track = tracks?.find((each) => each.id === clip.id);
  const played = Math.min(
    ((track?.end ?? end) - start) * clip.speed,
    whole > from ? whole - from : Number.POSITIVE_INFINITY,
  );
  const until = at(start + played / next);
  return keepingEnd(photo, 'Clip speed', [
    (now) =>
      withValues(
        now,
        new Map([[clip.stepId, { speed: Math.round(next * 100) }]]),
      ),
    (now) => (track ? setTrack(now, clip.id, { end: until }) : null),
    (now) =>
      track && clip.kind === 'video'
        ? shiftTracks(now, (other, own) =>
            own !== clip.id && other >= end - SAME ? until - end : 0,
          )
        : null,
  ]);
}

/** The clip `id` is, or is on. */
export const clipOf = (photo: PhotoDocument, id: string) => {
  const clips = mediaClips(photo);
  return (
    clips.find((clip) => clip.stepId === id) ??
    clips.find((clip) => clip.id === id) ??
    clips.find((clip) =>
      groupSteps(photo, id).some((step) => step.id === clip.stepId),
    )
  );
};

/** How clips sound: how loud, and as high as they were when faster. */
export function setClipSound(
  photo: PhotoDocument,
  id: string,
  values: { volume?: number; keepsPitch?: boolean },
): Edit | null {
  const clip = clipOf(photo, id);
  const step = clip && photo.steps.find((each) => each.id === clip.stepId);
  const spec = getLayerSpec('video')?.props.volume;
  if (!step || !spec) return null;
  const next: Record<string, unknown> = { ...values };
  if (values.volume !== undefined) {
    next.volume = normalizeValue(spec, values.volume);
  }
  if (
    Object.entries(next).every(([key, value]) => step.values[key] === value)
  ) {
    return null;
  }
  const edit = withValues(photo, new Map([[step.id, next]]));
  return edit && { ...edit, label: 'Clip sound' };
}

/**
 * A video's own sound put on the timeline by itself, where it was heard:
 * the video is silent from then on. The result is the sound's step id.
 */
export function detachSound(
  photo: PhotoDocument,
  id: string,
): Edit<string> | null {
  const clip = clipOf(photo, id);
  const tool = getTool(AUDIO_TOOL);
  const video = photo.steps.find((step) => step.id === clip?.stepId);
  if (clip?.kind !== 'video' || !tool || !video || !isStepOn(photo, video)) {
    return null;
  }
  if (!(clip.volume > 0) || !timelineOf(photo)) return null;
  const track = timelineOf(photo)?.timeline.tracks.find(
    (each) => each.id === clip.id,
  );
  const step: Step = {
    ...toolStep(
      tool,
      {
        audio: clip.asset,
        inPoint: clip.from,
        length: clip.whole,
        speed: Math.round(clip.speed * 100),
        keepsPitch: clip.keepsPitch,
        volume: clip.volume,
      },
      [],
    ),
    name: layerName(photo, video),
  };
  const edit = chained(photo, [
    (now) => withValues(now, new Map([[clip.stepId, { volume: 0 }]])),
    (now) => ({
      label: 'Detach sound',
      steps: [...now.steps, step],
      selection: now.selection,
      result: undefined,
    }),
    (now) =>
      setTrack(now, step.id, {
        start: clip.start,
        end: track?.end ?? clip.end,
        fadeIn: track?.fadeIn ?? null,
        fadeOut: track?.fadeOut ?? null,
      }),
  ]);
  return edit && { ...edit, label: 'Detach sound', result: step.id };
}
