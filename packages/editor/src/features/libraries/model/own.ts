import { freeName, libraryMark, linkedToLibrary } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { keepInSharedLibrary, sharedLibrary } from './library';
import type { Wearable } from './use';

/**
 * A photo's own color or style kept in the library, as it is now: in the
 * place of the one it came from, else by its name (a number after one that
 * is taken). It follows that one from now on. What it is called there; null
 * when the photo has none by that id. Throws, saying why, when it can't be
 * kept.
 */
export async function keepOwn(
  photoId: string,
  kind: Wearable,
  own: string,
): Promise<string | null> {
  const { library } = usePhotoStore.getState().photos[photoId] ?? {};
  const all = (library?.[kind] ?? []) as {
    id: string;
    name: string;
    from?: { id: string };
  }[];
  const item = all.find(({ id }) => id === own);
  if (!item) return null;
  const there = (await sharedLibrary()).filter((entry) => entry.kind === kind);
  const over = there.find(({ id }) => id === item.from?.id)?.id;
  const name = freeName(
    item.name,
    there.flatMap((entry) => (entry.id === over ? [] : entry.name)),
  );
  const ids = await keepInSharedLibrary(
    { [kind]: [{ ...item, name }] },
    library?.fonts ?? [],
    { over },
  );
  const id = ids?.[0] ?? over;
  if (id) {
    usePhotoStore.getState().keep(photoId, (now) => ({
      label: 'Keep in the library',
      steps: now.steps,
      selection: now.selection,
      library: linkedToLibrary(now, own, {
        id,
        was: libraryMark({ ...item, name }),
      }).library,
      result: undefined,
    }));
  }
  return name;
}
