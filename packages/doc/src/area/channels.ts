import {
  type Area,
  type AreaChannel,
  type CalcBlend,
  normalizeArea,
} from '@photo/engine';
import type { PhotoDocument, SavedChannel } from '../document';
import type { Edit } from '../edit';
import { type AreaChange, sampledNow, selectArea } from './area';

/*
 * Selections saved by name, as Photoshop keeps them in alpha channels
 * (Select › Save Selection, Load Selection): kept with the document,
 * loaded back in place of the selection or combined with it, saved again
 * into one, renamed and deleted. Each one undo.
 */

/**
 * The most selections a photo keeps by name: as many alpha channels as
 * Photoshop gives an RGB photo (56 channels, 3 of them its colors).
 */
export const MAX_CHANNELS = 53;

const LABELS: Record<AreaChange, string> = {
  replace: 'Load selection',
  add: 'Add channel to selection',
  subtract: 'Subtract channel from selection',
  intersect: 'Intersect channel with selection',
};

const channelEdit = <Result>(
  photo: PhotoDocument,
  label: string,
  channels: SavedChannel[],
  result: Result,
): Edit<Result> => ({
  label,
  steps: photo.steps,
  selection: photo.selection,
  channels,
  result,
});

const channelOf = (photo: PhotoDocument, id: string) =>
  photo.channels?.find((channel) => channel.id === id);

/** A name not taken yet: `Alpha 1`, `Alpha 2` … */
function freeName(photo: PhotoDocument): string {
  const taken = new Set((photo.channels ?? []).map((channel) => channel.name));
  let n = 1;
  while (taken.has(`Alpha ${n}`)) n++;
  return `Alpha ${n}`;
}

/** `area` combined into `into` by `change`, as one selection. */
function combined(into: Area, area: Area, change: AreaChange): Area | null {
  if (change === 'replace') return structuredClone(area);
  return normalizeArea({
    parts: [
      { op: 'add', shape: { kind: 'area', area: into } },
      { op: change, shape: { kind: 'area', area } },
    ],
    feather: 0,
    invert: false,
  });
}

/**
 * Channels made from pixels kept as assets (a Photoshop file's alpha
 * channels), after those the photo has, named as given (or the next
 * Alpha). The result is their ids; null when there are none to add or no
 * room.
 */
export function addPixelChannels(
  photo: PhotoDocument,
  channels: readonly { name: string; asset: string }[],
): Edit<string[]> | null {
  const kept = [...(photo.channels ?? [])];
  const room = MAX_CHANNELS - kept.length;
  if (!channels.length || room <= 0) return null;
  const ids: string[] = [];
  for (const { name, asset } of channels.slice(0, room)) {
    const id = crypto.randomUUID();
    ids.push(id);
    kept.push({
      id,
      name: name.trim() || freeName({ ...photo, channels: kept }),
      area: {
        parts: [{ op: 'add', shape: { kind: 'pixels', asset } }],
        feather: 0,
        invert: false,
      },
    });
  }
  return channelEdit(photo, 'Add channels', kept, ids);
}

/**
 * Saves the selection: as a new channel (`name`, or the next Alpha), or
 * into the channel `into`, combined with what it holds. The result is the
 * channel's id; null with nothing selected.
 */
export function saveChannel(
  photo: PhotoDocument,
  {
    name,
    into,
    change = 'replace',
  }: { name?: string; into?: string; change?: AreaChange } = {},
): Edit<string> | null {
  const area = photo.area;
  if (!area) return null;
  const channels = photo.channels ?? [];
  if (into) {
    const channel = channelOf(photo, into);
    const next = channel && combined(channel.area, area, change);
    if (!channel || !next) return null;
    return channelEdit(
      photo,
      'Save selection',
      channels.map((each) =>
        each.id === into
          ? { ...each, area: next, ...(name ? { name } : {}) }
          : each,
      ),
      into,
    );
  }
  if (channels.length >= MAX_CHANNELS) return null;
  const ids = new Set(channels.map((channel) => channel.id));
  let n = channels.length + 1;
  while (ids.has(`channel-${n}`)) n++;
  const id = `channel-${n}`;
  return channelEdit(
    photo,
    'Save selection',
    [
      ...channels,
      {
        id,
        name: name?.trim() || freeName(photo),
        area: structuredClone(area),
      },
    ],
    id,
  );
}

/** Loads a channel as the selection, or into it by `change`. */
export function loadChannel(
  photo: PhotoDocument,
  id: string,
  change: AreaChange = 'replace',
): Edit<true> | null {
  const channel = channelOf(photo, id);
  if (!channel) return null;
  if (change === 'replace' || !photo.area) {
    if (change === 'subtract' || change === 'intersect') return null;
    return {
      label: LABELS.replace,
      steps: photo.steps,
      selection: photo.selection,
      area: structuredClone(channel.area),
      result: true,
    };
  }
  const made = selectArea(photo, { kind: 'area', area: channel.area }, change);
  return made && { ...made, label: LABELS[change] };
}

export function renameChannel(
  photo: PhotoDocument,
  id: string,
  name: string,
): Edit | null {
  const channel = channelOf(photo, id);
  const named = name.trim();
  if (!channel || !named || named === channel.name) return null;
  return channelEdit(
    photo,
    'Rename channel',
    (photo.channels ?? []).map((each) =>
      each.id === id ? { ...each, name: named } : each,
    ),
    undefined,
  );
}

export function deleteChannel(photo: PhotoDocument, id: string): Edit | null {
  if (!channelOf(photo, id)) return null;
  return channelEdit(
    photo,
    'Delete channel',
    (photo.channels ?? []).filter((each) => each.id !== id),
    undefined,
  );
}

/**
 * What Calculations takes a mask from: a color channel's light (of one
 * layer, `from`, or of what shows), a saved channel, or the selection;
 * inverted when `invert` is set.
 */
export type CalcSource = (
  | { channel: AreaChannel; from?: string }
  | { saved: string }
  | { selection: true }
) & { invert?: boolean };

function sourceArea(photo: PhotoDocument, source: CalcSource): Area | null {
  let area: Area | null | undefined;
  if ('channel' in source) {
    const shape = sampledNow(photo, {
      kind: 'channel',
      channel: source.channel,
      ...(source.from ? { from: source.from } : {}),
    });
    area =
      shape &&
      normalizeArea({
        parts: [{ op: 'add', shape }],
        feather: 0,
        invert: false,
      });
  } else if ('saved' in source) {
    area = channelOf(photo, source.saved)?.area;
  } else {
    area = photo.area;
  }
  if (!area) return null;
  return source.invert
    ? { ...structuredClone(area), invert: !area.invert }
    : area;
}

/**
 * Photoshop's Image › Calculations: `source`'s mask blended onto `onto`'s
 * by `blend` at `opacity` (0–100), as a new channel (`name`, or the next
 * Alpha; its id the result) or as the selection. Null when a source is
 * missing (no selection, no such channel).
 */
export function calculations(
  photo: PhotoDocument,
  {
    source,
    onto,
    blend,
    opacity = 100,
    into = 'channel',
    name,
  }: {
    source: CalcSource;
    onto: CalcSource;
    blend: CalcBlend;
    opacity?: number;
    into?: 'channel' | 'selection';
    name?: string;
  },
): Edit<string | true> | null {
  const a = sourceArea(photo, source);
  const b = sourceArea(photo, onto);
  if (!a || !b) return null;
  const shape = { kind: 'calc' as const, source: a, onto: b, blend, opacity };
  if (into === 'selection') {
    const made = selectArea(photo, shape, 'replace');
    return made && { ...made, label: 'Calculations' };
  }
  const area = normalizeArea({
    parts: [{ op: 'add', shape }],
    feather: 0,
    invert: false,
  });
  const made = area && saveChannel({ ...photo, area }, name ? { name } : {});
  return made && { ...made, label: 'Calculations' };
}
