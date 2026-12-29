import { type Edit, type PhotoDocument, settleOn } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { worksKept } from '../../../entities/work';
import { rewriteKeptDocument } from './sync';

/**
 * One edit made on many photos (an action played as Photoshop's Batch):
 * an open photo gets it as an edit (one undo); a kept work that isn't open
 * has its saved settings changed at once (no undo). Returns what the edit
 * gave on each photo it changed, and the ids that are no photo (or whose
 * settings can't be read). The files an edit brings (`Edit.assets`: a
 * preset's LUT table) are kept with the work.
 */
export async function editWorks<Result>(
  ids: readonly string[],
  make: (document: PhotoDocument) => Edit<Result> | null,
): Promise<{ results: Record<string, Result>; missing: string[] }> {
  const results: Record<string, Result> = {};
  const missing: string[] = [];
  for (const id of new Set(ids)) {
    let made: Edit<Result> | null = null;
    const onOpen = () => {
      usePhotoStore.getState().edit(id, (target) => {
        made = make(target);
        return made;
      });
      return made !== null;
    };
    if (usePhotoStore.getState().photos[id]) {
      if (onOpen() && made) results[id] = (made as Edit<Result>).result;
      continue;
    }
    const did = worksKept()
      ? await rewriteKeptDocument(
          id,
          async ({ record, document }) => {
            made = make(document);
            if (!made) return null;
            return {
              document: settleOn(document, made, record),
              edit: { label: made.label },
              linked: {},
              assets: new Map(Object.entries(made.assets ?? {})),
            };
          },
          onOpen,
        ).catch(() => null)
      : null;
    if (did === null) missing.push(id);
    else if (did && made) results[id] = (made as Edit<Result>).result;
  }
  return { results, missing };
}
