import { type Area, normalizeArea } from '@photo/engine';

import { type AreaChange, selectArea } from './area';
import type { PhotoDocument, SavedChannel } from './document';
import type { Edit } from './edit';

/*
 * Selections saved by name, as Photoshop keeps them in alpha channels
 * (Select › Save Selection, Load Selection): kept with the document,
 * loaded back in place of the selection or combined with it, saved again
 * into one, renamed and deleted. Each one undo.
 */

/** The most selections a photo keeps by name. */
export const MAX_CHANNELS = 50;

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
