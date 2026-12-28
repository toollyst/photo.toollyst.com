import type { Look, PhotoLooks } from '@photo/editor';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

/** What is there of a photo's pictures now. */
export function usePhotoLook(looks: PhotoLooks, id: string): Look {
  return useSyncExternalStore(
    useCallback((heard) => looks.listen(id, heard), [looks, id]),
    () => looks.get(id),
    () => looks.get(id),
  );
}

/** How many pixels each photo has; 0 for one not known yet. */
export function useSizes(looks: PhotoLooks, ids: readonly string[]): number[] {
  const all = useSyncExternalStore(
    useCallback(
      (heard) => {
        const ends = ids.map((id) => looks.listen(id, heard));
        return () => {
          for (const end of ends) end();
        };
      },
      [looks, ids],
    ),
    () => said(looks, ids),
    () => said(looks, ids),
  );
  return useMemo(() => all.split(',').map(Number), [all]);
}

const said = (looks: PhotoLooks, ids: readonly string[]) =>
  ids
    .map((id) => {
      const { photo } = looks.get(id);
      return photo ? photo.width * photo.height : 0;
    })
    .join();
