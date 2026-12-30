import type { LibraryEntry, LibraryKind } from '@photo/doc';
import {
  keepLayers,
  keepOwn,
  type Photo,
  readSharedLibrary,
  renameInLibrary,
  saveLibraryFile,
  takeOutOfLibrary,
  translate,
  useSharedLibrary,
  type Wearable,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { useEffect } from 'react';

/*
 * The person's library, on this device and the same for every photo:
 * layers whole, colors, text styles and looks, kept here to use anywhere.
 * Its brushes and shapes are with the other brushes and shapes.
 */

/** What of it the Add sheet's own tab has, in the order it has them. */
export const LIBRARY_SHOWN: readonly LibraryKind[] = [
  'elements',
  'swatches',
  'paragraphStyles',
  'characterStyles',
  'graphicStyles',
];

const NONE: readonly LibraryEntry[] = [];

const refused = (title: string) => (error: unknown) => {
  console.warn(error);
  toast.add({
    type: 'error',
    title,
    description: error instanceof Error ? error.message : undefined,
  });
};

/** What there is, read once and as it changes; empty until then. */
export function useLibraryEntries(): readonly LibraryEntry[] {
  const entries = useSharedLibrary((s) => s.entries);
  useEffect(() => {
    if (!entries) {
      void readSharedLibrary().catch((error) => console.warn(error));
    }
  }, [entries]);
  return entries ?? NONE;
}

const isThere = (name: string) =>
  toast.add({
    type: 'success',
    title: translate('{name} is in the library', { name }),
    description: translate('Add has it on every photo, under Library.'),
  });

/** Layers of a photo kept in it: over the one they came from (`over`), or as another. */
export async function keepInLibrary(
  photo: Photo,
  ids: readonly string[],
  name: string,
  over?: string,
) {
  try {
    isThere((await keepLayers(photo.id, ids, name, over)).name);
  } catch (error) {
    refused(translate('Couldn’t keep it in the library'))(error);
  }
}

/** A photo's own color or style kept in it. */
export async function keepOwnInLibrary(
  photoId: string,
  kind: Wearable,
  own: string,
) {
  try {
    const name = await keepOwn(photoId, kind, own);
    if (name) isThere(name);
  } catch (error) {
    refused(translate('Couldn’t keep it in the library'))(error);
  }
}

/** Takes one out: it can be had back. */
export async function removeItem({ id, name }: LibraryEntry) {
  const why = refused(translate('Couldn’t change the library'));
  try {
    const putBack = await takeOutOfLibrary(id);
    toast.add({
      title: translate('{name} is gone from the library', { name }),
      description: translate('Photos that have it keep it.'),
      actionProps: {
        children: translate('Undo'),
        onClick: () => void putBack().catch(why),
      },
    });
  } catch (error) {
    why(error);
  }
}

export const renameItem = ({ id }: LibraryEntry, name: string) =>
  renameInLibrary(id, name).catch(
    refused(translate('Couldn’t change the library')),
  );

/** All of it as one file, to open on another device. */
export async function saveLibrary() {
  try {
    await saveLibraryFile(translate('Library'));
  } catch (error) {
    refused(translate('Couldn’t save the library'))(error);
  }
}
