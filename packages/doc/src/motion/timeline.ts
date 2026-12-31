import {
  defaultValues,
  getLayerSpec,
  normalizeValue,
  type Size,
  type TimeKey,
  type TimelineTrack,
  type TrackChannel,
  trackAt,
  VIEW_TRACK,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Selection, Step } from '../document';
import { chained, type Edit, toolStep } from '../edit';
import { addBoard } from '../edits';
import { jobOf } from '../jobs';
import { placedBounds, transformSteps } from '../layers/transform';
import { groupChain, isStepOn, ownStepOf, zoneSpans } from '../read';
import type { BakePlan } from '../retouch/bake';
import { opacityOf, withOpacity } from './animation';

/*
 * Photoshop's video timeline: kept on one Video timeline step among the
 * export settings (`layer:timeline`), its tracks each a layer's clip, fades
 * and keyframes, and the view's pan and zoom. The document is what is
 * edited; a moment of the video is the document with each track as it is
 * then (`timelineDocument`), drawn whole by the render worker when the
 * video is saved; the view crops and fades the drawn picture.
 */

export const TIMELINE_TOOL = 'layer:timeline';
export const VIDEO_TOOL = 'layer:video';
export const AUDIO_TOOL = 'layer:audio';

export type TimelineFormat = 'mp4' | 'gif';

export type Timeline = {
  tracks: TimelineTrack[];
  /** Seconds. */
  duration: number;
  fps: number;
  fadeColor: string;
  /** The video's height in pixels; null the document's. */
  height: number | null;
  format: TimelineFormat;
  quality: number;
};

/** The photo's timeline and its step, when it has one and it is on. */
export function timelineOf(
  photo: PhotoDocument,
): { step: Step; timeline: Timeline } | null {
  const tool = getTool(TIMELINE_TOOL);
  if (!tool) return null;
  for (let i = photo.steps.length - 1; i >= 0; i--) {
    const step = photo.steps[i];
    if (step.toolId !== TIMELINE_TOOL || !isStepOn(photo, step)) continue;
    const values = valuesOf(tool, step);
    return {
      step,
      timeline: {
        tracks: values.tracks as TimelineTrack[],
        duration: Number(values.duration) || 5,
        fps: Number(values.fps) || 30,
        fadeColor: String(values.fadeColor),
        height: values.size === 'document' ? null : Number(values.size) || null,
        format: values.format === 'gif' ? 'gif' : 'mp4',
        quality: Number(values.quality),
      },
    };
  }
  return null;
}

/** Tracks as the prop keeps them. */
function cleanTracks(tracks: readonly unknown[]): TimelineTrack[] {
  const spec = getLayerSpec('timeline')?.props.tracks;
  return spec
    ? (normalizeValue(spec, tracks) as TimelineTrack[])
    : (tracks as TimelineTrack[]);
}

/** What `setTimeline` takes: the timeline's own values, as the layer keeps them. */
export type TimelineChange = Partial<{
  tracks: TimelineTrack[];
  duration: number;
  fps: number;
  fadeColor: string;
  height: number | null;
  format: TimelineFormat;
  quality: number;
}>;

/**
 * Sets the timeline (its step after the export settings, made when there
 * is none), or takes it away (null). Null when nothing changes.
 */
export function setTimeline(
  photo: PhotoDocument,
  change: TimelineChange | null,
  label = 'Video timeline',
): Edit | null {
  const tool = getTool(TIMELINE_TOOL);
  if (!tool) return null;
  const step = [...photo.steps]
    .reverse()
    .find((each) => each.toolId === TIMELINE_TOOL);
  if (!change) {
    return step
      ? {
          label: 'Remove video timeline',
          steps: photo.steps.filter((each) => each.id !== step.id),
          selection: photo.selection,
          result: undefined,
        }
      : null;
  }
  const before = step ? valuesOf(tool, step) : defaultValues(tool);
  const { height, tracks, ...rest } = change;
  const values: Record<string, unknown> = { ...before, ...rest };
  if (height !== undefined) {
    values.size = height === null ? 'document' : String(height);
  }
  if (change.fps !== undefined) values.fps = String(change.fps);
  values.tracks = cleanTracks(tracks ?? (before.tracks as TimelineTrack[]));
  // As the layer keeps them: the select's options, numbers in range.
  const kept = getLayerSpec('timeline');
  if (kept) {
    for (const [key, spec] of Object.entries(kept.props)) {
      values[key] = normalizeValue(spec, values[key]);
    }
  }
  if (step) {
    if (JSON.stringify(values) === JSON.stringify(before) && step.enabled) {
      return null;
    }
    return {
      label,
      steps: photo.steps.map((each) =>
        each.id === step.id
          ? { ...each, enabled: true, values: { ...each.values, ...values } }
          : each,
      ),
      selection: photo.selection,
      result: undefined,
    };
  }
  return {
    label,
    steps: [...photo.steps, toolStep(tool, values, [])],
    selection: photo.selection,
    result: undefined,
  };
}

const tracksNow = (photo: PhotoDocument) =>
  timelineOf(photo)?.timeline.tracks ?? [];

/** Whether `id` is something a track can be: a step, a layer, or the view. */
const isTrackable = (photo: PhotoDocument, id: string) =>
  id === VIEW_TRACK ||
  !!photo.groups[id] ||
  photo.steps.some((step) => step.id === id && step.toolId !== TIMELINE_TOOL);

/** What `setTrack` changes of a track; null takes a field away. */
export type TrackChange = {
  start?: number | null;
  end?: number | null;
  fadeIn?: number | null;
  fadeOut?: number | null;
  /** The colors it fades in from and out to (#rrggbb); null, what is under it. */
  fadeInColor?: string | null;
  fadeOutColor?: string | null;
  /** Each channel's keys, all of them; null or [] takes them away. */
  keys?: Partial<Record<TrackChannel, TimeKey[] | null>>;
};

/**
 * Changes the track of `id` (a step, a layer or `VIEW_TRACK`), making it
 * (and the timeline) when there is none; null takes the track away. Null
 * when `id` is none of these or nothing changes.
 */
export function setTrack(
  photo: PhotoDocument,
  id: string,
  change: TrackChange | null,
): Edit | null {
  if (!isTrackable(photo, id)) return null;
  const tracks = tracksNow(photo);
  const before = tracks.find((track) => track.id === id);
  if (!change) {
    return before
      ? setTimeline(
          photo,
          { tracks: tracks.filter((track) => track !== before) },
          'Remove track',
        )
      : null;
  }
  const next: Record<string, unknown> = { ...(before ?? { id }) };
  for (const field of [
    'start',
    'end',
    'fadeIn',
    'fadeOut',
    'fadeInColor',
    'fadeOutColor',
  ] as const) {
    const value = change[field];
    if (value === null) delete next[field];
    else if (value !== undefined) next[field] = value;
  }
  if (change.keys) {
    const keys: Record<string, TimeKey[]> = { ...(before?.keys ?? {}) };
    for (const [channel, list] of Object.entries(change.keys)) {
      if (list?.length) keys[channel] = list;
      else delete keys[channel];
    }
    next.keys = keys;
  }
  const changed = next as TimelineTrack;
  return setTimeline(
    photo,
    {
      tracks: before
        ? tracks.map((track) => (track === before ? changed : track))
        : [...tracks, changed],
    },
    'Change track',
  );
}

/**
 * A keyframe on `id`'s `channel` at `key.t`, in place of one there; or,
 * with `value` null, the one there taken away. Null when nothing changes.
 */
export function setKey(
  photo: PhotoDocument,
  id: string,
  channel: TrackChannel,
  key: Omit<TimeKey, 'value'> & { value: number | null },
): Edit | null {
  const track = tracksNow(photo).find((each) => each.id === id);
  const keys = (track?.keys?.[channel] ?? []).filter(
    (each) => Math.abs(each.t - key.t) > 1e-3,
  );
  if (key.value !== null) {
    keys.push({
      t: key.t,
      value: key.value,
      ...(key.ease ? { ease: key.ease } : {}),
    });
  } else if (keys.length === (track?.keys?.[channel]?.length ?? 0)) {
    return null;
  }
  const edit = setTrack(photo, id, { keys: { [channel]: keys } });
  return (
    edit && {
      ...edit,
      label: key.value === null ? 'Remove keyframe' : 'Keyframe',
    }
  );
}

/** Photoshop's motion presets for a clip, as keyframes from its start to its end. */
export const MOTIONS = [
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'pan-up',
  'pan-down',
  'rotate',
  'rotate-zoom',
] as const;
export type Motion = (typeof MOTIONS)[number];

/**
 * Puts motion `motion` on `id`'s clip (Photoshop's Pan & Zoom, Pan, Zoom,
 * Rotate, Rotate & Zoom): its place, scale and turn keyed from where the
 * clip starts to where it ends, in place of what it had, by `amount`
 * (the zoom's %, a pan's share of the picture %, a turn's degrees). A pan
 * of the view zooms in enough to keep the picture's edges out.
 */
export function addMotion(
  photo: PhotoDocument,
  id: string,
  motion: Motion,
  amount?: number,
): Edit | null {
  const found = timelineOf(photo);
  const track = found?.timeline.tracks.find((each) => each.id === id);
  const duration = found?.timeline.duration ?? 5;
  const start = track?.start ?? 0;
  const end = Math.min(track?.end ?? duration, duration);
  const ramp = (from: number, to: number): TimeKey[] => [
    { t: start, value: from, ease: 'smooth' },
    { t: end, value: to },
  ];
  const zoom = amount ?? 20;
  const pan = (amount ?? 10) / 100;
  const turn = amount ?? 15;
  // The view panned is zoomed in by twice the pan, so no edge shows.
  const panZoom: TimeKey[] | null =
    id === VIEW_TRACK ? ramp(100 + pan * 200, 100 + pan * 200) : null;
  const keys: Partial<Record<TrackChannel, TimeKey[] | null>> = {
    x: null,
    y: null,
    scale: null,
    rotation: null,
  };
  switch (motion) {
    case 'zoom-in':
      keys.scale = ramp(100, 100 + zoom);
      break;
    case 'zoom-out':
      keys.scale = ramp(100 + zoom, 100);
      break;
    case 'pan-left':
      keys.x = ramp(pan / 2, -pan / 2);
      keys.scale = panZoom;
      break;
    case 'pan-right':
      keys.x = ramp(-pan / 2, pan / 2);
      keys.scale = panZoom;
      break;
    case 'pan-up':
      keys.y = ramp(pan / 2, -pan / 2);
      keys.scale = panZoom;
      break;
    case 'pan-down':
      keys.y = ramp(-pan / 2, pan / 2);
      keys.scale = panZoom;
      break;
    case 'rotate':
      keys.rotation = ramp(0, turn);
      break;
    case 'rotate-zoom':
      keys.rotation = ramp(0, turn);
      keys.scale = ramp(100, 100 + zoom);
      break;
  }
  const edit = setTrack(photo, id, { keys });
  return edit && { ...edit, label: 'Motion' };
}

/** The document as the video shows it at `t` seconds; `size` the picture's pixels, for true turns. */
export function timelineDocument(
  photo: PhotoDocument,
  t: number,
  size?: Size,
  stills?: ReadonlyMap<string, string>,
): PhotoDocument {
  const found = timelineOf(photo);
  if (!found) return withStills(photo, stills);
  const { tracks, duration } = found.timeline;
  let shown = photo;
  for (const track of tracks) {
    if (track.id === VIEW_TRACK) continue;
    const state = trackAt(track, t, duration);
    const group = shown.groups[track.id];
    const step = shown.steps.find((each) => each.id === track.id);
    if (!group && !step) continue;
    if (!state.shown) {
      shown = group
        ? {
            ...shown,
            groups: {
              ...shown.groups,
              [track.id]: { ...group, enabled: false },
            },
          }
        : {
            ...shown,
            steps: shown.steps.map((each) =>
              each.id === track.id ? { ...each, enabled: false } : each,
            ),
          };
      continue;
    }
    const target = group ? ownStepOf(shown, track.id)?.id : track.id;
    // A layer fading with a color is covered by it (its color overlay):
    // the layer itself, or the one a step is alone on. Otherwise it fades
    // to what is under it.
    const color =
      state.fading === 'in'
        ? track.fadeInColor
        : state.fading === 'out'
          ? track.fadeOutColor
          : undefined;
    const covered = color
      ? group
        ? target
        : step && soleOnLayer(shown, step)
      : undefined;
    const opacity =
      (state.opacity ?? opacityOf(shown, track.id)) *
      (covered ? 1 : state.fade);
    if (state.opacity !== null || state.fade < 1) {
      shown = {
        ...shown,
        steps: shown.steps.map((each) => {
          let next =
            each.id === target
              ? withOpacity(each, Math.round(opacity * 100) / 100)
              : each;
          if (each.id === covered) {
            next = {
              ...next,
              values: {
                ...next.values,
                styleOverlay: true,
                styleOverlayColor: color,
                styleOverlayOpacity: Math.round((1 - state.fade) * 1000) / 10,
                styleOverlayBlend: 'source-over',
              },
            };
          }
          return next;
        }),
      };
    }
    const scale = state.scale / 100;
    if (state.x || state.y || state.rotation || Math.abs(scale - 1) > 1e-6) {
      const from = placedBounds(shown, [track.id], size);
      if (!from) continue;
      const width = from.width * scale;
      const height = from.height * scale;
      const moved = transformSteps(shown, [track.id], {
        from,
        to: {
          x: from.x + (from.width - width) / 2 + state.x,
          y: from.y + (from.height - height) / 2 + state.y,
          width,
          height,
        },
        rotation: state.rotation,
        size,
      });
      if (moved) shown = { ...shown, steps: moved.steps };
    }
  }
  return withStills(shown, stills);
}

/** The layer's own step when `step` is the only thing on its layer. */
function soleOnLayer(photo: PhotoDocument, step: Step): string | undefined {
  const layer = step.groupId;
  if (!layer || !photo.groups[layer]?.board) return undefined;
  const on = photo.steps.filter(
    (each) => each.groupId === layer && each.toolId !== 'layer:board',
  );
  return on.length === 1 ? ownStepOf(photo, layer)?.id : undefined;
}

/** Video layers showing the frames `stills` gives them (step id → asset id). */
function withStills(
  photo: PhotoDocument,
  stills: ReadonlyMap<string, string> | undefined,
): PhotoDocument {
  if (!stills?.size) return photo;
  return {
    ...photo,
    steps: photo.steps.map((step) => {
      const still = stills.get(step.id);
      return still
        ? { ...step, values: { ...step.values, asset: still } }
        : step;
    }),
  };
}

/** What the render worker draws at `t`: the whole picture as the video shows it. */
export function timelinePlan(
  photo: PhotoDocument,
  t: number,
  size?: Size,
  stills?: ReadonlyMap<string, string>,
): BakePlan {
  const shown = timelineDocument(photo, t, size, stills);
  const [, end] = zoneSpans(shown).layer;
  return {
    under: shown.steps.slice(0, end).map((step) => jobOf(shown, step)),
    draw: [],
    clear: false,
  };
}

/**
 * What the layers do at `t`, as a string: two moments with the same one
 * draw the same picture (the view aside), so a still stretch is drawn once.
 */
export function momentKey(photo: PhotoDocument, t: number): string {
  const found = timelineOf(photo);
  if (!found) return '';
  const { tracks, duration } = found.timeline;
  const frames = videoMoments(photo, t).map(
    (moment) => `${moment.stepId}@${moment.seconds}`,
  );
  return JSON.stringify([
    frames,
    tracks
      .filter((track) => track.id !== VIEW_TRACK)
      .map((track) => {
        const state = trackAt(track, t, duration);
        return state.shown
          ? [
              state.x,
              state.y,
              state.scale,
              state.rotation,
              state.opacity,
              state.fade,
            ].map((n) => (n === null ? null : Math.round(n * 1e4) / 1e4))
          : 0;
      }),
  ]);
}

/** The track that times `step`: its own, or that of the nearest layer it is on. */
export function clipTrack(
  photo: PhotoDocument,
  tracks: readonly TimelineTrack[],
  step: Step,
): TimelineTrack | undefined {
  for (const id of [step.id, ...groupChain(photo.groups, step.groupId)]) {
    const track = tracks.find((each) => each.id === id);
    if (track) return track;
  }
  return undefined;
}

/** How fast a video or a sound plays: 1 as recorded. */
export const speedOf = (step: Step) => (Number(step.values.speed) || 100) / 100;

/** Where a video layer's file is, how far in, at a moment. */
export type VideoMoment = { stepId: string; video: string; seconds: number };

/**
 * The frame each video layer shows at `t`: its in point, and on from there
 * as its clip plays at its speed (held at its last frame past the video's
 * end). Layers whose clip is off then are left out.
 */
export function videoMoments(photo: PhotoDocument, t: number): VideoMoment[] {
  const found = timelineOf(photo);
  return photo.steps.flatMap((step) => {
    if (step.toolId !== VIDEO_TOOL || !step.enabled) return [];
    const video = String(step.values.video ?? '');
    if (!video) return [];
    const inPoint = Number(step.values.inPoint) || 0;
    const length = Number(step.values.length) || 0;
    let into = 0;
    if (found) {
      const track = clipTrack(photo, found.timeline.tracks, step);
      const start = track?.start ?? 0;
      const end = Math.min(
        track?.end ?? found.timeline.duration,
        found.timeline.duration,
      );
      if (t < start || t >= end) return [];
      into = t - start;
    }
    const last = length > 0 ? Math.max(0, length - 0.001) : Infinity;
    const seconds =
      Math.round(Math.min(inPoint + into * speedOf(step), last) * 1e6) / 1e6;
    return [{ stepId: step.id, video, seconds }];
  });
}

/** The frame rate a timeline can have that goes best with a video's. */
const nearestRate = (fps: number) => {
  const spec = getLayerSpec('timeline')?.props.fps;
  const rates =
    spec && 'options' in spec
      ? spec.options.map(({ value }) => Number(value))
      : [30];
  // Under the slowest or over the fastest, one it divides into evenly.
  const off = (rate: number) =>
    Math.min(Math.abs(rate - fps), Math.abs(rate * 2 - fps) + 1e-3);
  return rates.reduce((best, rate) => (off(rate) < off(best) ? rate : best));
};

/** What `placeVideo` puts on: the files' ids, the video's size and length. */
export type PlacedVideo = {
  videoId: string;
  /** Its first frame's pixels. */
  stillId: string;
  video: Size & { duration: number; fps?: number };
  /** The picture the layers draw on, in pixels. */
  frame: Size;
  name: string;
};

/**
 * Puts a video on the photo, as Photoshop's Place a video clip: a layer
 * of its own with the clip fitted inside the canvas, and its track on the
 * video timeline after the last clip (the timeline made, or made long
 * enough). One undo; the result is the video layer's step id.
 */
export function placeVideo(
  photo: PhotoDocument,
  { videoId, stillId, video, frame, name }: PlacedVideo,
  others: string[],
): Edit<string> | null {
  if (!video.width || !video.height || !frame.width || !frame.height) {
    return null;
  }
  const scale = Math.min(
    frame.width / video.width,
    frame.height / video.height,
  );
  const width = (video.width * scale) / frame.width;
  const height = (video.height * scale) / frame.height;
  const found = timelineOf(photo);
  // After the last clip: the latest end of a video layer's track.
  const start = Math.max(
    0,
    ...photo.steps
      .filter((step) => step.toolId === VIDEO_TOOL)
      .map((step) => {
        const track = found && clipTrack(photo, found.timeline.tracks, step);
        return track
          ? Math.min(
              track.end ?? found.timeline.duration,
              found.timeline.duration,
            )
          : 0;
      }),
  );
  const end = Math.round((start + video.duration) * 1000) / 1000;
  const last = found
    ? photo.steps.findLast((step) => step.toolId === VIDEO_TOOL)
    : undefined;
  const after: Selection | null = last
    ? { kind: 'step', stepId: last.id }
    : null;
  let stepId: string | null = null;
  const edit = chained(photo, [
    (now) => {
      // Right over the last clip, under the words laid over it.
      const added = addBoard(after ? { ...now, selection: after } : now, {
        name,
        contents: [
          {
            toolId: VIDEO_TOOL,
            values: {
              video: videoId,
              asset: stillId,
              inPoint: 0,
              length: video.duration,
              placement: {
                x: (1 - width) / 2,
                y: (1 - height) / 2,
                width,
                height,
                rotation: 0,
              },
            },
          },
        ],
        others,
      });
      stepId = added?.result ?? null;
      return added;
    },
    (now) => {
      const layer = now.steps.find((step) => step.id === stepId)?.groupId;
      return layer ? setTrack(now, layer, { start, end }) : null;
    },
    (now) => {
      const length = timelineOf(now)?.timeline.duration ?? 0;
      // A new timeline is as long as its clip; another grows to hold it.
      return !found || end > length
        ? setTimeline(now, {
            duration: end,
            // A timeline of its own goes by its frames.
            ...(found || !video.fps ? {} : { fps: nearestRate(video.fps) }),
          })
        : null;
    },
  ]);
  return edit && stepId
    ? { ...edit, label: `Add ${name}`, result: stepId }
    : null;
}

/**
 * A sound in the video's mix: an audio layer's, or a video layer's own.
 * It plays the file `asset` from `from` for `length` seconds, starting at
 * `at` on the timeline, `rate` times as fast as recorded (a video at its
 * speed), as loud as `volume` (1 is as recorded), fading in
 * over `fadeIn` seconds from `at` and out over `fadeOut` up to `end`, the
 * end of its clip.
 */
export type AudioPiece = {
  stepId: string;
  asset: string;
  at: number;
  from: number;
  length: number;
  rate: number;
  /** As high as it was, however fast. */
  keepsPitch: boolean;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  end: number;
};

/**
 * What the video sounds like: each audio layer and each video layer with a
 * volume, while its clip is on (and the layer shown), cut at the video's
 * end. Empty without a timeline.
 */
export function audioMix(photo: PhotoDocument): AudioPiece[] {
  const found = timelineOf(photo);
  if (!found) return [];
  const { tracks, duration } = found.timeline;
  const pieces = photo.steps.flatMap((step): AudioPiece[] => {
    if (step.toolId !== AUDIO_TOOL && step.toolId !== VIDEO_TOOL) return [];
    if (!isStepOn(photo, step)) return [];
    const asset = String(
      (step.toolId === AUDIO_TOOL ? step.values.audio : step.values.video) ??
        '',
    );
    const volume = Number(step.values.volume ?? 100) / 100;
    if (!asset || !(volume > 0)) return [];
    const track = clipTrack(photo, tracks, step);
    const at = track?.start ?? 0;
    const end = Math.min(track?.end ?? duration, duration);
    const from = Number(step.values.inPoint) || 0;
    const whole = Number(step.values.length) || 0;
    const rate = speedOf(step);
    const length = Math.min(
      end - at,
      whole > 0 ? (whole - from) / rate : Infinity,
    );
    if (!(length > 0)) return [];
    return [
      {
        stepId: step.id,
        asset,
        at,
        from,
        length,
        rate,
        keepsPitch: step.values.keepsPitch !== false,
        volume,
        fadeIn: track?.fadeIn ?? 0,
        fadeOut: track?.fadeOut ?? 0,
        end,
      },
    ];
  });
  // Where one video goes over into another, so does its sound.
  const isVideo = ({ stepId }: AudioPiece) =>
    photo.steps.some(
      (each) => each.id === stepId && each.toolId === VIDEO_TOOL,
    );
  const videos = pieces.filter(isVideo);
  for (const one of videos) {
    for (const next of videos) {
      const over = one.end - next.at;
      const crosses = next.at > one.at && over > 0 && one.end < next.end;
      if (!crosses || !(one.fadeOut > 0 || next.fadeIn > 0)) continue;
      one.fadeOut = Math.max(one.fadeOut, over);
      next.fadeIn = Math.max(next.fadeIn, over);
    }
  }
  return pieces;
}

/** What `placeAudio` puts on: the file's id, its length and name. */
export type PlacedAudio = {
  audioId: string;
  duration: number;
  name: string;
  /** Where on the timeline it starts; after the last sound when left out. */
  at?: number;
};

/** Where the last sound on the timeline ends. */
function lastSoundEnd(photo: PhotoDocument): number {
  const timeline = timelineOf(photo)?.timeline;
  if (!timeline) return 0;
  const ends = photo.steps.flatMap((step) => {
    const track =
      step.toolId === AUDIO_TOOL &&
      timeline.tracks.find((each) => each.id === step.id);
    return track
      ? [Math.min(track.end ?? timeline.duration, timeline.duration)]
      : [];
  });
  return Math.max(0, ...ends);
}

/**
 * Puts a sound on the video timeline, as Photoshop's Add Audio: an audio
 * layer of the file, its clip after the last sound's (the timeline made as
 * long as it when there is none; one there keeps its length, so music
 * longer than the video ends with it). One undo; the result is its step id.
 */
export function placeAudio(
  photo: PhotoDocument,
  { audioId, duration, name, at }: PlacedAudio,
  others: string[],
): Edit<string> | null {
  const tool = getTool(AUDIO_TOOL);
  if (!tool || !audioId || !(duration > 0)) return null;
  const found = timelineOf(photo);
  const start = found && at !== undefined ? at : lastSoundEnd(photo);
  const end = Math.round((start + duration) * 1000) / 1000;
  const step = {
    ...toolStep(tool, { audio: audioId, inPoint: 0, length: duration }, others),
    name,
  };
  const edit = chained(photo, [
    (now) => ({
      label: `Add ${name}`,
      steps: [...now.steps, step],
      selection: now.selection,
      result: undefined,
    }),
    (now) => setTrack(now, step.id, { start, end }),
    (now) => (found ? null : setTimeline(now, { duration: end })),
  ]);
  return edit ? { ...edit, label: `Add ${name}`, result: step.id } : null;
}
