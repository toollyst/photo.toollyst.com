import {
  holdsPhotos,
  type RetouchAim,
  type RetouchOn,
  retouchOn,
  selectedThing,
} from '@photo/doc';
import { msg, type Photo, type RetouchAt, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

import { say } from '../../lib/say';
import { HELD_WORDS } from './aim-words';
import { isBlankBottom, useBlankBottom } from './counted-picture';

/*
 * What the tools that paint on the picture are aimed at on each photo: told by what is
 * selected, until the person says otherwise, and again once something else
 * is selected.
 */

type Aimed = { aim: Exclude<RetouchAim, 'auto'>; layer: string | null };

const useAimed = create<Readonly<Record<string, Aimed | undefined>>>(
  () => ({}),
);

/** Photos known to have none under their layers. */
const useBlanks = create<Readonly<Record<string, boolean | undefined>>>(
  () => ({}),
);

const layerOf = (photo: Photo) => selectedThing(photo)?.id ?? null;

usePhotoStore.subscribe(({ photos }, before) => {
  if (photos === before.photos) return;
  for (const [id, aimed] of Object.entries(useAimed.getState())) {
    const photo = photos[id];
    if (aimed && (!photo || layerOf(photo) !== aimed.layer)) {
      useAimed.setState({ [id]: undefined });
    }
  }
});

export const setRetouchAim = (photo: Photo, aim: RetouchAim) =>
  useAimed.setState({
    [photo.id]: aim === 'auto' ? undefined : { aim, layer: layerOf(photo) },
  });

export const useRetouchAim = (photoId: string): RetouchAim =>
  useAimed((s) => s[photoId]?.aim) ?? 'auto';

/** Where the tools are aimed at, for a press. */
export const atNow = (photoId: string): RetouchAt => ({
  aim: useAimed.getState()[photoId]?.aim ?? 'auto',
  blank: useBlanks.getState()[photoId] ?? false,
});

/** Finds out whether there is a photo under a photo's layers, for the first press. */
export async function lookUnder(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo || useBlanks.getState()[photoId] !== undefined) return;
  const blank = await isBlankBottom(photo).catch(() => false);
  useBlanks.setState({ [photoId]: blank });
}

/** What the tools are on now, or would be aimed at `as`, while rendering. */
export function useRetouchOn(photo: Photo, as?: RetouchAim): RetouchOn {
  const now = useRetouchAim(photo.id);
  const aim = as ?? now;
  const blank = useBlankBottom(photo.id, holdsPhotos(photo)) === true;
  return retouchOn(photo, { aim, blank });
}

/** Whether a tool can paint where it is aimed; says why not. */
export function canPaint(photoId: string): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  const held = photo && retouchOn(photo, atNow(photoId)).held;
  if (held) say(msg('Nothing is painted'), HELD_WORDS[held]);
  return !!photo && !held;
}
