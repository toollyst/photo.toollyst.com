import { type Edit, type PhotoDocument, replayChange } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { useRef } from 'react';

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

/**
 * What a form makes, seen on the photo as it is set: worked out each time
 * from the photo as the form found it, so nothing adds up, and onto the
 * photo as it is now, so an agent's change meanwhile stays. All of it is
 * one undo.
 */
export function useLiveForm(photo: Photo, name: string) {
  const begun = useRef<{ start: PhotoDocument; so: Layers; key: string }>(null);
  return (make: (start: PhotoDocument) => Edit | null) => {
    usePhotoStore.getState().edit(photo.id, (now) => {
      // Taken back since, or nothing made yet: from here.
      const last = begun.current;
      const from =
        last && last.so.steps.length === now.steps.length
          ? last
          : {
              start: {
                steps: now.steps,
                groups: now.groups,
                selection: now.selection,
              },
              so: { steps: now.steps, groups: now.groups },
              key: `${name}:${crypto.randomUUID()}`,
            };
      const { start, so, key } = from;
      const made = make(start);
      const next = {
        steps: made?.steps ?? start.steps,
        groups: made?.groups ?? start.groups,
      };
      const without = replayChange(so, start, now);
      begun.current = { start, so: next, key };
      return {
        label: made?.label ?? name,
        key,
        live: true,
        selection: now.selection,
        result: undefined,
        ...replayChange(start, next, without),
      };
    });
  };
}
