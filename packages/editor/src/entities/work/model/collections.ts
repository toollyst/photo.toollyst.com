import type { Collection } from '@photo/doc';
import { create } from 'zustand';

import { readWorkCollections, writeWorkCollections } from '../lib/repository';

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
  const collections = await readWorkCollections().catch(() => []);
  useCollectionsStore.setState({ collections });
  return collections;
}

/** Keeps the collections as they now are. */
export async function saveCollections(collections: Collection[]) {
  useCollectionsStore.setState({ collections });
  await writeWorkCollections(collections);
}
