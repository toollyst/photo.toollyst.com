import { type AreaChange, channelView } from '@photo/doc';
import {
  loadSelection,
  type Photo,
  saveSelection,
  selectArea,
} from '@photo/editor';
import type { AreaChannel } from '@photo/engine';

import { type Look, lookOver } from '../../../shared/model/stage/looks';

/* The selections a photo keeps by name, and those its light and colors make. */

/** What of the picture's own is a selection: its bright parts in, its dark ones out. */
export type Light = AreaChannel;

const lookOf = (photo: Photo, id: string): Look => ({
  photoId: photo.id,
  // Saved into again it is another, by the same name.
  key: `channel ${id} ${JSON.stringify(photo.channels?.find((each) => each.id === id)?.area ?? '')}`,
  make: (now) => channelView(now, id),
});

/** Shows what one would select, in white, on the stage; null: nothing. */
export const lookAtSaved = (photo: Photo, id: string | null) =>
  lookOver(id ? lookOf(photo, id) : null);

/** How a press changes what is selected: as the keys held say, else as it was set; with nothing selected yet, in its place. */
export function changeBy(
  photo: Photo,
  { shiftKey, altKey }: { shiftKey: boolean; altKey: boolean },
  set: AreaChange,
): AreaChange {
  if (!photo.area) return 'replace';
  if (shiftKey && altKey) return 'intersect';
  if (shiftKey) return 'add';
  return altKey ? 'subtract' : set;
}

export const selectSaved = (photoId: string, id: string, change: AreaChange) =>
  loadSelection(photoId, id, change);

export const selectLight = (
  photoId: string,
  channel: Light,
  change: AreaChange,
) => selectArea(photoId, { kind: 'channel', channel }, change);

/** Keeps the selection by a name of its own; its id, undefined when a photo has no room for another. */
export const keepSelection = (photoId: string) => saveSelection(photoId);
