import type { LibraryEntry, LibraryKind } from '@photo/doc';
import {
  msg,
  placeFromLibrary,
  translate,
  usePhotoStore,
  usePicked,
  type Wearable,
  wearFromLibrary,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { selectedLayers } from '../../../shared/model/layer-actions';
import { LIBRARY_SHOWN } from '../../../shared/model/library';
import type { AddItem } from './items';

/** An item of the library, by its id there. */
export const LIBRARY_ID = 'library:';

/** What a kind is found by, besides its own name. */
const KIND_WORDS: Partial<Record<LibraryKind, string>> = {
  elements: msg('Layer'),
  swatches: msg('Color'),
  characterStyles: msg('Text style'),
  paragraphStyles: msg('Text style'),
  graphicStyles: msg('Styles'),
};

const isWearable = (kind: LibraryKind): kind is Wearable =>
  kind !== 'elements' && kind !== 'brushes' && kind !== 'shapes';

/** A color or style put on what is selected; a color with nothing selected comes among the photo's. */
async function wear(
  photoId: string,
  { id, kind, name }: LibraryEntry,
): Promise<boolean> {
  if (!isWearable(kind)) return false;
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  const { photoId: of, ids } = usePicked.getState();
  const on = selectedLayers(
    photo,
    of === photoId && ids.length > 1 ? ids : null,
  );
  if (!on.length && kind !== 'swatches') {
    toast.add({
      type: 'info',
      title: translate('Select what to put it on first'),
    });
    return false;
  }
  const worn = await wearFromLibrary(photoId, { id, kind }, on);
  if (!worn) {
    toast.add({
      type: 'info',
      title: on.length
        ? translate('{name} can’t go on what is selected', { name })
        : translate('{name} is among the photo’s colors', { name }),
    });
  }
  return worn;
}

/** The library's items, those the Add sheet has of it, kind by kind in the order they were kept. */
export const libraryItems = (entries: readonly LibraryEntry[]): AddItem[] =>
  LIBRARY_SHOWN.flatMap((kind) =>
    entries
      .filter((entry) => entry.kind === kind)
      .map(
        (entry): AddItem => ({
          id: `${LIBRARY_ID}${entry.id}`,
          name: entry.name,
          kept: entry,
          words: KIND_WORDS[kind],
          draggable: kind === 'elements',
          on: 'placed',
          add: async (photoId, at) =>
            kind === 'elements'
              ? !!(await placeFromLibrary(photoId, entry.id, at))
              : wear(photoId, entry),
        }),
      ),
  );
