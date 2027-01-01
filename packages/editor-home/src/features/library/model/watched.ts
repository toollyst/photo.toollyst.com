import {
  type FolderToWatch,
  pickFolderToWatch,
  translate,
} from '@photo/editor';
import { watchedFolders } from '@photo/editor/platform';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { useLibrary } from './library';

/*
 * The folders looked in for photos that come there: one being added, or one
 * there is whose settings show.
 */

export const useWatchAsk = create<{
  /** A folder picked, not watched yet. */
  adding: FolderToWatch | null;
  /** The watched one whose settings show. */
  id: string | null;
}>()(() => ({ adding: null, id: null }));

/** Whether this device lets a folder be looked in again. */
export const canWatch = () => !!watchedFolders();

/** Asks for a folder, then how its photos come in. */
export async function askToWatch() {
  try {
    const adding = await pickFolderToWatch();
    if (adding) useWatchAsk.setState({ adding, id: null });
  } catch {
    toast.add({
      type: 'error',
      title: translate('The folder can’t be read'),
      description: translate('Try again.'),
    });
  }
}

export const askWatched = (id: string) =>
  useWatchAsk.setState({ adding: null, id });

export const endWatchAsk = () =>
  useWatchAsk.setState({ adding: null, id: null });

/** The collection one looks at, which a new folder's photos go in unless told otherwise. */
export function collectionHere(): string | null {
  const { place } = useLibrary.getState();
  return place.kind === 'collection' ? place.id : null;
}
