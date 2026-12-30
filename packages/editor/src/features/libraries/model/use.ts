import {
  applyGraphicStyle,
  applySwatch,
  applyTextStyle,
  chained,
  type Edit,
  type LibraryKind,
  ownCopyOf,
  type PhotoDocument,
  takeFromLibrary,
} from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { sharedLibraryItems } from './library';

/** What of the library goes on layers: its colors and styles. */
export type Wearable = Extract<
  LibraryKind,
  'swatches' | 'characterStyles' | 'paragraphStyles' | 'graphicStyles'
>;

/** A color or style the photo has, put on layers; those it can't go on are left. */
function wearing(
  photo: PhotoDocument,
  kind: Wearable,
  own: string,
  ids: readonly string[],
): Edit<unknown> | null {
  if (kind === 'swatches') return applySwatch(photo, ids, own);
  if (kind === 'graphicStyles') return applyGraphicStyle(photo, ids, own);
  return chained(
    photo,
    ids.map(
      (id) => (now: PhotoDocument) =>
        applyTextStyle(
          now,
          id,
          kind === 'characterStyles' ? 'character' : 'paragraph',
          own,
          {},
        ),
    ),
  );
}

/**
 * A color or style of the library put on layers of a photo (steps, or
 * layers by group id), the photo's own copy of it made first where it has
 * none, all one undo. Whether anything took it; with no layers, it comes
 * among the photo's own.
 */
export async function wearFromLibrary(
  photoId: string,
  { id, kind }: { id: string; kind: Wearable },
  ids: readonly string[],
): Promise<boolean> {
  const { items, ...files } = await sharedLibraryItems([id]);
  const item = items[kind]?.[0];
  if (!item) return false;
  let worn = false;
  usePhotoStore.getState().edit(photoId, (photo) => {
    const takes = takeFromLibrary(photo, items, files);
    const made = chained(photo, [
      () => (ownCopyOf(photo, kind, item) ? null : takes),
      (now) => {
        const own = ownCopyOf(now, kind, item);
        const edit = own && ids.length ? wearing(now, kind, own, ids) : null;
        worn = !!edit;
        return edit;
      },
    ]);
    // Taken for nothing that can wear it: not at all.
    if (!made || (ids.length && !worn)) return null;
    return {
      ...made,
      label: worn ? 'Use from library' : (takes?.label ?? made.label),
      ...(takes?.assets ? { assets: takes.assets } : {}),
    };
  });
  return worn;
}
