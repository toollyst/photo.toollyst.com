import type { Collection } from '@photo/doc';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';

import { readWorkCollections, writeWorkCollections } from '../lib/repository';
import { tellSetAside } from './set-aside';

/**
 * The collections of works, as kept on this device: null until read.
 * Changed only through `saveCollections`, so the list and the file agree.
 */
export const useCollectionsStore = create<{
  collections: Collection[] | null;
}>()(() => ({ collections: null }));

/** The collections, read from the device the first time. */
export async function loadCollections(): Promise<Collection[]> {
  const known = useCollectionsStore.getState().collections;
  if (known) return known;
  // A file that doesn't read is set aside; a device that can't read throws.
  const { value: collections, setAside } = await readWorkCollections();
  tellSetAside(translate('Your collections couldn’t be read'), setAside);
  useCollectionsStore.setState({ collections });
  return collections;
}

/** Keeps the collections as they now are. */
export async function saveCollections(collections: Collection[]) {
  useCollectionsStore.setState({ collections });
  await writeWorkCollections(collections);
}
