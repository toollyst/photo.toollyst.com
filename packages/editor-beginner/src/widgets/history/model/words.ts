import { historyWords } from '@photo/doc';
import type { HistoryEntry, Translate } from '@photo/editor';

import { ownWords } from '../../../features/develop';

/*
 * What each edit did, in the reader's words: worked out of the photo before
 * and after it as its line is shown, and once. An edit another merges into
 * (a drag goes on) is another entry.
 */

const known = new WeakMap<HistoryEntry, { t: Translate; words: string }>();

export function wordsOf(entry: HistoryEntry, t: Translate): string {
  const last = known.get(entry);
  if (last?.t === t) return last.words;
  const words = historyWords(entry, { t, own: ownWords });
  known.set(entry, { t, words });
  return words;
}
