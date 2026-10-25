import type { KeywordEntry } from '@photo/doc';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';

import { readWorkKeywords, writeWorkKeywords } from '../lib/repository';
import { tellSetAside } from './set-aside';
import { keptChange } from './turns';

/**
 * The Keyword List, as kept on this device: null until read. Changed only
 * through `changeKeptKeywordList`, so the list and the file agree.
 */
export const useKeywordListStore = create<{ list: KeywordEntry[] | null }>()(
  () => ({ list: null }),
);

/** The Keyword List, read from the device the first time. */
export async function loadKeywordList(): Promise<KeywordEntry[]> {
  const known = useKeywordListStore.getState().list;
  if (known) return known;
  // A file that doesn't read is set aside; a device that can't read throws.
  const { value: list, setAside } = await readWorkKeywords();
  tellSetAside(translate('Your Keyword List couldn’t be read'), setAside);
  useKeywordListStore.setState({ list });
  return list;
}

/** Keeps the Keyword List as it now is. */
async function saveKeywordList(list: KeywordEntry[]) {
  useKeywordListStore.setState({ list });
  await writeWorkKeywords(list);
}

/** Changes the keywords in their turn, from what was kept last (`keptChange`). */
export const changeKeptKeywordList = keptChange(
  'keywords',
  loadKeywordList,
  saveKeywordList,
  () => useKeywordListStore.setState({ list: null }),
);
