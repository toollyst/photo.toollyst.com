import type { LibraryUpdate } from '@photo/doc';
import {
  following,
  followNow,
  leaveNow,
  libraryNews,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useState } from 'react';

import { useLibraryEntries } from '../../../shared/model/library';
import { type Look, pressLook } from '../../../shared/model/stage/looks';

const NONE: readonly LibraryUpdate[] = [];

/** What of the photo the library has made anew, asked again as either changes. */
export function useNews({ id }: Photo): readonly LibraryUpdate[] {
  const entries = useLibraryEntries();
  const groups = usePhotoStore((s) => s.photos[id]?.groups);
  const library = usePhotoStore((s) => s.photos[id]?.library);
  const [news, setNews] = useState<{
    id: string;
    updates: readonly LibraryUpdate[];
  }>({ id, updates: NONE });
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is asked of
  useEffect(() => {
    let stale = false;
    void libraryNews(id).then(
      (updates) => {
        if (!stale) setNews({ id, updates });
      },
      (error) => console.warn(error),
    );
    return () => {
      stale = true;
    };
  }, [id, entries, groups, library]);
  return news.id === id ? news.updates : NONE;
}

/** The photo as it would be with them followed, to look at. */
export const newsLook = (
  photoId: string,
  updates: readonly LibraryUpdate[],
): Look => ({
  photoId,
  key: `library ${updates.map(({ own, mark }) => `${own}:${mark}`).join(' ')}`,
  near: true,
  make: async (photo) => {
    const edit = (await following(photoId, updates))(photo);
    return (
      edit && {
        steps: edit.steps,
        groups: edit.groups ?? photo.groups,
        assets: edit.assets,
      }
    );
  },
});

export async function follow(
  photoId: string,
  updates: readonly LibraryUpdate[],
) {
  try {
    await pressLook(newsLook(photoId, updates), () =>
      followNow(photoId, updates),
    );
  } catch (error) {
    console.warn(error);
    toast.add({
      type: 'error',
      title: translate('Couldn’t update it from the library'),
      description: error instanceof Error ? error.message : undefined,
    });
  }
}

export const leave = leaveNow;
