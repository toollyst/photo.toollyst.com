import { type RenamedPhoto, renamedPhotos } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { rewriteWork } from './sync';

/** How many works are written at once. */
const AT_ONCE = 16;

/** What photos (open or kept) would be called by a rule, in their order; those that stay as they are too. */
export function photoNames(
  ids: readonly string[],
  rule: { template: string; start: number },
  today: string,
): RenamedPhoto[] {
  const { photos } = usePhotoStore.getState();
  const works = new Map(
    useWorksStore.getState().works?.map((work) => [work.id, work]),
  );
  const named = ids.flatMap((id) => {
    const work = works.get(id);
    const open = photos[id];
    const size = work?.size ?? open?.source;
    return size
      ? [
          {
            id,
            name: open?.name ?? work?.name ?? '',
            info: open?.info ?? work?.info,
            file: work?.file ?? null,
            width: size.width,
            height: size.height,
          },
        ]
      : [];
  });
  return renamedPhotos(named, rule, today);
}

/**
 * Names photos (open or kept), each its own name: the app's, never that
 * of the person's file. Those it named, with the name each had.
 */
export async function renamePhotos(
  names: ReadonlyMap<string, string>,
): Promise<Map<string, string>> {
  const had = new Map<string, string>();
  await eachOf(names, AT_ONCE, async ([id, name]) => {
    const clean = name.trim();
    if (!clean) return;
    const onOpen = () => {
      const { photos, renamePhoto } = usePhotoStore.getState();
      if (!photos[id]) return;
      had.set(id, photos[id].name);
      renamePhoto(id, clean);
    };
    if (usePhotoStore.getState().photos[id]) {
      onOpen();
      return;
    }
    await rewriteWork(
      id,
      (before) => {
        had.set(id, before.name);
        return { ...before, name: clean };
      },
      onOpen,
    );
  });
  return had;
}
