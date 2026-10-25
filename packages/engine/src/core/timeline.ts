/*
 * Photoshop's video timeline: a track a layer (a step or a layer's group,
 * by id), each its clip (when it starts and ends), how it fades in and out,
 * and its keyframes, how it moves (across and down, 0–1 of the picture),
 * scales (%), turns (degrees) and how opaque it is (0–100) along the way;
 * and the track `VIEW_TRACK`, the whole picture's pan and zoom (Photoshop's
 * Pan & Zoom), its fades to and from a color. Times are in seconds. Pure.
 */

/** The track that is the whole picture's view: pan, zoom, turn and fades. */
export const VIEW_TRACK = 'view';

export const TRACK_CHANNELS = [
  'x',
  'y',
  'scale',
  'rotation',
  'opacity',
] as const;
export type TrackChannel = (typeof TRACK_CHANNELS)[number];

/** How a keyframe goes on to the next: straight, eased in and out, or held. */
export type KeyEase = 'linear' | 'smooth' | 'hold';

export type TimeKey = { t: number; value: number; ease?: KeyEase };

export type TimelineTrack = {
  id: string;
  /** When its clip starts and ends; left out, the timeline's start and end. */
  start?: number;
  end?: number;
  /** Seconds it fades in from its start and out to its end. */
  fadeIn?: number;
  fadeOut?: number;
  /**
   * The colors (#rrggbb) it fades in from and out to, as Photoshop's Fade
   * With Black, White or Color; left out, from and to what is under it.
   */
  fadeInColor?: string;
  fadeOutColor?: string;
  keys?: Partial<Record<TrackChannel, TimeKey[]>>;
};

/** The longest a time on the timeline is, in seconds: as long as a video layer (10 hours; was 10 minutes). */
export const MAX_DURATION = 36_000;

/** What a channel is when it has no keys. */
const REST: Record<TrackChannel, number> = {
  x: 0,
  y: 0,
  scale: 100,
  rotation: 0,
  opacity: 100,
};

/** Each channel's range. */
const RANGE: Record<TrackChannel, [number, number]> = {
  x: [-4, 4],
  y: [-4, 4],
  scale: [1, 2000],
  rotation: [-3600, 3600],
  opacity: [0, 100],
};

const finite = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n);
const round = (n: number, places = 4) => {
  const k = 10 ** places;
  return Math.round(n * k) / k;
};
const clamp = (n: number, [min, max]: [number, number]) =>
  Math.min(max, Math.max(min, n));
const isHex = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const time = (n: number) => round(clamp(n, [0, MAX_DURATION]), 3);

/** A channel's keys as kept: in time order, one a moment, in range. */
function cleanKeys(value: unknown, channel: TrackChannel): TimeKey[] {
  if (!Array.isArray(value)) return [];
  const byTime = new Map<number, TimeKey>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { t, value: v, ease } = item as Record<string, unknown>;
    if (!finite(t) || !finite(v)) continue;
    const key: TimeKey = { t: time(t), value: round(clamp(v, RANGE[channel])) };
    if (ease === 'smooth' || ease === 'hold') key.ease = ease;
    byTime.set(key.t, key);
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

/** One track as kept: only what it sets. Null without an id. */
export function cleanTrack(value: unknown): TimelineTrack | null {
  if (!value || typeof value !== 'object') return null;
  const { id, start, end, fadeIn, fadeOut, fadeInColor, fadeOutColor, keys } =
    value as Record<string, unknown>;
  if (typeof id !== 'string' || !id || id.length > 64) return null;
  const track: TimelineTrack = { id };
  if (finite(start) && start > 0) track.start = time(start);
  if (finite(end)) track.end = time(end);
  if (track.end !== undefined && track.end <= (track.start ?? 0)) {
    delete track.end;
  }
  if (finite(fadeIn) && fadeIn > 0) track.fadeIn = time(fadeIn);
  if (finite(fadeOut) && fadeOut > 0) track.fadeOut = time(fadeOut);
  if (isHex(fadeInColor)) track.fadeInColor = fadeInColor.toLowerCase();
  if (isHex(fadeOutColor)) track.fadeOutColor = fadeOutColor.toLowerCase();
  if (keys && typeof keys === 'object') {
    const kept: Partial<Record<TrackChannel, TimeKey[]>> = {};
    for (const channel of TRACK_CHANNELS) {
      const list = cleanKeys(
        (keys as Record<string, unknown>)[channel],
        channel,
      );
      if (list.length) kept[channel] = list;
    }
    if (Object.keys(kept).length) track.keys = kept;
  }
  return track;
}

/** Tracks as the prop keeps them: one a layer, the last given winning. */
export function normalizeTracks(value: readonly unknown[]): TimelineTrack[] {
  const byId = new Map<string, TimelineTrack>();
  for (const item of value) {
    const track = cleanTrack(item);
    if (track) byId.set(track.id, track);
  }
  return [...byId.values()];
}

/** A channel's value at `t`: between keys as the earlier one eases; its rest with none. */
export function keyValue(
  keys: readonly TimeKey[] | undefined,
  channel: TrackChannel,
  t: number,
): number {
  if (!keys?.length) return REST[channel];
  if (t <= keys[0].t) return keys[0].value;
  const last = keys[keys.length - 1];
  if (t >= last.t) return last.value;
  let i = 0;
  while (keys[i + 1].t <= t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  if (a.ease === 'hold') return a.value;
  let u = (t - a.t) / (b.t - a.t);
  if (a.ease === 'smooth') u = u * u * (3 - 2 * u);
  return a.value + (b.value - a.value) * u;
}

/** A track at a moment. */
export type TrackState = {
  /** Whether its clip is on at all. */
  shown: boolean;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  /** Its opacity from its keys (0–100); null when it has none. */
  opacity: number | null;
  /** How far faded in, 0 (gone) to 1. */
  fade: number;
  /** Which fade it is in, when it is fading: its fade in's or its fade out's. */
  fading: 'in' | 'out' | null;
};

/** Track `track` at `t` on a timeline `duration` seconds long. */
export function trackAt(
  track: TimelineTrack,
  t: number,
  duration: number,
): TrackState {
  const start = track.start ?? 0;
  const end = Math.min(track.end ?? duration, duration);
  const shown = t >= start && t < end;
  const into = track.fadeIn ? (t - start) / track.fadeIn : 1;
  const outOf = track.fadeOut ? (end - t) / track.fadeOut : 1;
  const fade = Math.min(1, into, outOf);
  const fading = !shown || fade >= 1 ? null : into <= outOf ? 'in' : 'out';
  const at = (channel: TrackChannel) =>
    keyValue(track.keys?.[channel], channel, t);
  return {
    shown,
    x: at('x'),
    y: at('y'),
    scale: at('scale'),
    rotation: at('rotation'),
    opacity: track.keys?.opacity?.length ? at('opacity') : null,
    fade: shown ? Math.min(1, Math.max(0, fade)) : 0,
    fading,
  };
}

/**
 * Where the view is at a moment: the part of the picture (0–1, its middle
 * moved `x`, `y` and seen `scale` % larger, turned) the video shows, and
 * how far the fade color covers it (0 none, 1 all).
 */
export type ViewState = {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  cover: number;
};

/** The view track at `t` (none: the whole picture, no fade). */
export function viewAt(
  track: TimelineTrack | undefined,
  t: number,
  duration: number,
): ViewState {
  if (!track) return { x: 0, y: 0, scale: 100, rotation: 0, cover: 0 };
  const state = trackAt({ ...track, start: 0, end: undefined }, t, duration);
  const opacity = state.opacity ?? 100;
  return {
    x: state.x,
    y: state.y,
    scale: Math.max(1, state.scale),
    rotation: state.rotation,
    cover: 1 - (state.fade * opacity) / 100,
  };
}

/** How many frames a timeline makes. */
export const frameCount = (duration: number, fps: number) =>
  Math.max(1, Math.round(duration * fps));
