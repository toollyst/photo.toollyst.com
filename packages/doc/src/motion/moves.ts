import type { TimeKey, TimelineTrack, TrackChannel } from '@photo/engine';
import type { PhotoDocument } from '../document';
import { chained, type Edit } from '../edit';
import { clipSpan } from './clips';
import { setTrack, timelineOf } from './timeline';

/*
 * Ready-made movements for a layer: how it comes in, what it does while it
 * is there, and how it goes. Each is only fades and keys, to be moved and
 * changed as any. Several layers at once each start a little after the one
 * before, all as fast as each other, whatever their size.
 */

/** How a layer comes in; it goes the same way, the other way round. */
export const ENTRIES = [
  'fade',
  'rise',
  'fall',
  'from-left',
  'from-right',
  'grow',
  'shrink',
  'pop',
  'turn',
] as const;
export type Entry = (typeof ENTRIES)[number];

/** What a layer does while it is there. */
export const STAYS = [
  'zoom-in',
  'zoom-out',
  'drift-left',
  'drift-right',
  'drift-up',
  'drift-down',
  'spin',
  'breathe',
  'sway',
] as const;
export type Stay = (typeof STAYS)[number];

export type Moves = {
  /** null: comes in as nothing did it. */
  enter?: Entry | null;
  stay?: Stay | null;
  exit?: Entry | null;
  /** Seconds it comes in and goes in. */
  seconds?: number;
  /** Seconds each layer starts after the one before. */
  apart?: number;
};

/** What a channel is at rest. */
const REST: Record<TrackChannel, number> = {
  x: 0,
  y: 0,
  scale: 100,
  rotation: 0,
  opacity: 100,
};

type Way = Partial<
  Record<TrackChannel, readonly (readonly [number, number])[]>
>;

/** From where it isn't yet (0) to where it is (1): each channel's marks on the way. */
const WAYS: Record<Entry, Way> = {
  fade: {},
  rise: {
    y: [
      [0, 0.08],
      [1, 0],
    ],
  },
  fall: {
    y: [
      [0, -0.08],
      [1, 0],
    ],
  },
  'from-left': {
    x: [
      [0, -0.12],
      [1, 0],
    ],
  },
  'from-right': {
    x: [
      [0, 0.12],
      [1, 0],
    ],
  },
  grow: {
    scale: [
      [0, 80],
      [1, 100],
    ],
  },
  shrink: {
    scale: [
      [0, 125],
      [1, 100],
    ],
  },
  pop: {
    scale: [
      [0, 40],
      [0.6, 108],
      [0.82, 97],
      [1, 100],
    ],
  },
  turn: {
    rotation: [
      [0, -12],
      [1, 0],
    ],
    scale: [
      [0, 90],
      [1, 100],
    ],
  },
};

/** Beats of a movement that goes round, in seconds. */
const BEAT = 1.2;

function stayKeys(
  stay: Stay,
  from: number,
  to: number,
): Partial<Record<TrackChannel, TimeKey[]>> {
  const ramp = (a: number, b: number): TimeKey[] => [
    { t: from, value: a, ease: 'linear' },
    { t: to, value: b },
  ];
  const round = (values: readonly number[], rest: number): TimeKey[] => {
    const count = Math.max(2, Math.round((to - from) / BEAT / 2) * 2);
    return Array.from({ length: count + 1 }, (_, i) => ({
      t: from + ((to - from) * i) / count,
      value: i === 0 || i === count ? rest : values[i % values.length],
      ease: 'smooth' as const,
    }));
  };
  switch (stay) {
    case 'zoom-in':
      return { scale: ramp(100, 115) };
    case 'zoom-out':
      return { scale: ramp(115, 100) };
    case 'drift-left':
      return { x: ramp(0, -0.05) };
    case 'drift-right':
      return { x: ramp(0, 0.05) };
    case 'drift-up':
      return { y: ramp(0, -0.05) };
    case 'drift-down':
      return { y: ramp(0, 0.05) };
    case 'spin':
      return { rotation: ramp(0, 360) };
    case 'breathe':
      return { scale: round([100, 106], 100) };
    case 'sway':
      return { rotation: round([-4, 4], 0) };
  }
}

const isNear = (a: number, b: number) => Math.abs(a - b) < 1e-3;

/** A track with these movements in place of what it had for them. */
function movedTrack(
  track: TimelineTrack,
  { enter, stay, exit, seconds = 0.6 }: Moves,
  { start, end }: { start: number; end: number },
) {
  const long = Math.min(seconds, (end - start) / 2);
  const hasIn = enter !== undefined ? !!enter : (track.fadeIn ?? 0) > 0;
  const hasOut = exit !== undefined ? !!exit : (track.fadeOut ?? 0) > 0;
  const inTo = start + (hasIn ? (enter ? long : (track.fadeIn ?? 0)) : 0);
  const outFrom = end - (hasOut ? (exit ? long : (track.fadeOut ?? 0)) : 0);
  const keys: Partial<Record<TrackChannel, TimeKey[]>> = {};
  const add = (channel: TrackChannel, list: readonly TimeKey[]) => {
    keys[channel] = [
      ...(keys[channel] ?? []).filter(
        ({ t }) => !list.some((key) => isNear(key.t, t)),
      ),
      ...list,
    ].sort((a, b) => a.t - b.t);
  };
  // What isn't said stays: the keys of the part it is in.
  for (const [channel, list] of Object.entries(track.keys ?? {}) as [
    TrackChannel,
    TimeKey[],
  ][]) {
    const kept = list.filter(({ t }) =>
      t < inTo - 1e-3
        ? enter === undefined
        : t > outFrom + 1e-3
          ? exit === undefined
          : stay === undefined,
    );
    if (kept.length) add(channel, kept);
  }
  const stays = stay ? stayKeys(stay, inTo, outFrom) : {};
  for (const [channel, list] of Object.entries(stays) as [
    TrackChannel,
    TimeKey[],
  ][]) {
    add(channel, list);
  }
  /** What the layer is on the inner side of a way in or out: what it stays as. */
  const inner = (channel: TrackChannel, t: number) =>
    keys[channel]?.find((key) => isNear(key.t, t))?.value ?? REST[channel];
  const way = (entry: Entry, isIn: boolean) => {
    for (const [channel, marks] of Object.entries(WAYS[entry]) as [
      TrackChannel,
      readonly (readonly [number, number])[],
    ][]) {
      const rest = inner(channel, isIn ? inTo : outFrom);
      const off = channel === 'scale' ? rest / 100 : 1;
      add(
        channel,
        marks.map(([share, value]) => ({
          t: isIn ? start + long * share : end - long * share,
          value: channel === 'scale' ? value * off : rest + value,
          ease: 'smooth' as const,
        })),
      );
      // On from there as it stays.
      const after = stays[channel]?.find((key) => isNear(key.t, inTo));
      if (isIn && after) add(channel, [after]);
    }
  };
  if (enter) way(enter, true);
  if (exit) way(exit, false);
  return {
    keys: {
      x: keys.x ?? null,
      y: keys.y ?? null,
      scale: keys.scale ?? null,
      rotation: keys.rotation ?? null,
      opacity: keys.opacity ?? null,
    },
    ...(enter !== undefined ? { fadeIn: enter ? long : null } : {}),
    ...(exit !== undefined ? { fadeOut: exit ? long : null } : {}),
  };
}

/**
 * Puts movements on layers, first to last each starting `apart` seconds
 * after the one before; what isn't said of them stays as it was.
 */
export function animateLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  moves: Moves,
): Edit | null {
  const { apart = 0 } = moves;
  const edit = chained(
    photo,
    ids.map((id, i) => (now: PhotoDocument) => {
      const span = clipSpan(now, id);
      const start = Math.min(
        span.end - 0.1,
        Math.round((span.start + apart * i) * 1000) / 1000,
      );
      const track = timelineOf(now)?.timeline.tracks.find(
        (each) => each.id === id,
      ) ?? { id };
      return setTrack(now, id, {
        ...(apart && i ? { start } : {}),
        ...movedTrack(track, moves, { start, end: span.end }),
      });
    }),
  );
  return edit && { ...edit, label: 'Motion' };
}
