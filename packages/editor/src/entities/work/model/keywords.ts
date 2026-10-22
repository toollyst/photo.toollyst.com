import type { KeywordEntry } from '@photo/doc';
import { create } from 'zustand';

import { readWorkKeywords, writeWorkKeywords } from '../lib/repository';

/**
 * The Keyword List, as kept on this device: null until read. Changed only
 * through `saveKeywordList`, so the list and the file agree.
 */
export const useKeywordListStore = create<{ list: KeywordEntry[] | null }>()(
  () => ({ list: null }),
);

/** The Keyword List, read from the device the first time. */
export async function loadKeywordList(): Promise<KeywordEntry[]> {
  const known = useKeywordListStore.getState().list;
  if (known) return known;
  const list = await readWorkKeywords().catch(() => []);
  useKeywordListStore.setState({ list });
  return list;
}

/** Keeps the Keyword List as it now is. */
export async function saveKeywordList(list: KeywordEntry[]) {
  useKeywordListStore.setState({ list });
  await writeWorkKeywords(list);
}
