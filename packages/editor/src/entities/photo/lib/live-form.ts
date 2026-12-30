import { type Edit, type PhotoDocument, replayChange } from '@photo/doc';
import { useMemo } from 'react';

import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;
type Begun = {
  /** The photo as it was found. */
  start: PhotoDocument;
  /** What was made of it so far, as made and as the photo has it. */
  so: Layers;
  has: Layers;
  key: string;
};

const layersOf = ({ steps, groups }: Layers): Layers => ({ steps, groups });

/**
 * What a form or a drag makes, seen on the photo as it is set: worked out
 * each time from the photo as it found it, so nothing adds up, and onto the
 * photo as it is now, so an agent's change meanwhile stays. All of it is
 * one undo.
 */
export function liveForm(photoId: string, name: string) {
  let begun: Begun | null = null;
  return (make: (start: PhotoDocument) => Edit<unknown> | null) => {
    const store = usePhotoStore.getState();
    let next: Omit<Begun, 'has'> | null = null;
    store.edit(photoId, (now) => {
      // Taken back since, or nothing made yet: from here.
      const from: Begun =
        begun && begun.has.steps.length === now.steps.length
          ? begun
          : {
              start: { ...layersOf(now), selection: now.selection },
              so: layersOf(now),
              has: layersOf(now),
              key: `${name}:${crypto.randomUUID()}`,
            };
      const { start, so, has, key } = from;
      const made = make(start);
      const to = {
        steps: made?.steps ?? start.steps,
        groups: made?.groups ?? start.groups,
      };
      next = { start, so: to, key };
      // Nobody else changed it since: as made. Thousands of layers are
      // gone through twice otherwise, at every move.
      const alone = has.steps === now.steps && has.groups === now.groups;
      return {
        label: made?.label ?? name,
        key,
        live: true,
        selection: now.selection,
        result: undefined,
        ...(alone ? to : replayChange(start, to, replayChange(so, start, now))),
      };
    });
    const photo = usePhotoStore.getState().photos[photoId];
    // Assigned in the edit above, which runs at once.
    const kept = next as Omit<Begun, 'has'> | null;
    if (photo && kept) begun = { ...kept, has: layersOf(photo) };
  };
}

/** A form's own, for as long as it is open. */
export const useLiveForm = ({ id }: Photo, name: string) =>
  useMemo(() => liveForm(id, name), [id, name]);
