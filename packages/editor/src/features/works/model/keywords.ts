import {
  broaderKeywords,
  type KeywordChange,
  type KeywordEntry,
  removeKeyword,
  renameKeywordIn,
  setKeyword,
} from '@photo/doc';

import { loadKeywordList, saveKeywordList } from '../../../entities/work';
import { changePhotoInfo, libraryPhotos } from './library';

/*
 * Lightroom's Keyword List over the works: keywords under others, their
 * synonyms, which stay out of exports. Finding photos by a keyword finds
 * the ones tagged with what is under it (`libraryPhotos` says what each
 * photo's keywords are under). Not an edit of a photo: done at once.
 */

/** The Keyword List. */
export const keywordList = (): Promise<KeywordEntry[]> => loadKeywordList();

/** What a photo's keywords are under and their synonyms: what it is found by too. */
export const broaderOf = async (keywords: readonly string[]) =>
  broaderKeywords(await loadKeywordList(), keywords);

/**
 * Puts a keyword in the list or changes it; a new name renames it on every
 * photo that has it too. The list; null when nothing changes or it can't
 * (a parent under the keyword, a name another one has).
 */
export async function setLibraryKeyword(
  name: string,
  change: KeywordChange,
): Promise<KeywordEntry[] | null> {
  const next = setKeyword(await loadKeywordList(), name, change);
  if (!next) return null;
  await saveKeywordList(next);
  if (change.rename !== undefined) {
    const to = change.rename;
    for (const photo of await libraryPhotos()) {
      const keywords = renameKeywordIn(photo.info.keywords, name, to);
      if (keywords) await changePhotoInfo([photo.id], { keywords });
    }
  }
  return next;
}

/**
 * Takes a keyword out of the list, what was under it going under its
 * parent; the photos keep the word. The list; null when it isn't there.
 */
export async function removeLibraryKeyword(
  name: string,
): Promise<KeywordEntry[] | null> {
  const next = removeKeyword(await loadKeywordList(), name);
  if (next) await saveKeywordList(next);
  return next;
}
