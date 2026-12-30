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
  /** Whether nobody else changed it since it was found. */
  alone: boolean;
  /** The last of the history made by it. */
  entry?: string;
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
    const stack = store.undoStack[photoId] ?? [];
    // Undone since, or nothing made yet: from here.
    const goesOn =
      begun?.entry !== undefined && stack.some(({ id }) => id === begun?.entry);
    let next: Omit<Begun, 'has' | 'entry'> | null = null;
    store.edit(photoId, (now) => {
      const from: Begun =
        begun && goesOn
          ? begun
          : {
              start: {
                ...layersOf(now),
                selection: now.selection,
                layout: now.layout,
              },
              so: layersOf(now),
              has: layersOf(now),
              key: `${name}:${crypto.randomUUID()}`,
              alone: true,
            };
      const { start, so, has, key } = from;
      const made = make(start);
      const to = {
        steps: made?.steps ?? start.steps,
        groups: made?.groups ?? start.groups,
      };
      // Then as made. Thousands of layers are gone through twice otherwise,
      // at every move.
      const alone =
        from.alone && has.steps === now.steps && has.groups === now.groups;
      next = { start, so: to, key, alone };
      return {
        label: made?.label ?? name,
        key,
        mergeAnyTime: true,
        live: true,
        selection: now.selection,
        result: undefined,
        // What it measures by is one thing: as made, or as it was found.
        ...(made?.layout || start.layout !== now.layout
          ? { layout: made?.layout ?? start.layout ?? {} }
          : {}),
        ...(alone ? to : replayChange(start, to, replayChange(so, start, now))),
      };
    });
    const { photos, undoStack } = usePhotoStore.getState();
    const photo = photos[photoId];
    // Assigned in the edit above, which runs at once.
    const kept = next as Omit<Begun, 'has' | 'entry'> | null;
    if (!photo || !kept) return;
    const last = undoStack[photoId]?.at(-1);
    begun = {
      ...kept,
      has: layersOf(photo),
      entry: last && last !== stack.at(-1) ? last.id : begun?.entry,
    };
  };
}

/** A form's own, for as long as it is open. */
export const useLiveForm = ({ id }: Photo, name: string) =>
  useMemo(() => liveForm(id, name), [id, name]);
