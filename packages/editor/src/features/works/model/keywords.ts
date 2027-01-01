import {
  broaderKeywords,
  type InfoChange,
  type KeywordChange,
  type KeywordEntry,
  readKeywordFile,
  removeKeyword,
  renameKeywordIn,
  setKeyword,
  writeKeywordFile,
} from '@photo/doc';

import { changeKeptKeywordList, loadKeywordList } from '../../../entities/work';
import { changeEachInfo, libraryPhotos } from './library';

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
  const next = await changeKeptKeywordList((list) =>
    setKeyword(list, name, change),
  );
  if (!next) return null;
  if (change.rename !== undefined) {
    const to = change.rename;
    const renamed = new Map<string, InfoChange>();
    for (const photo of await libraryPhotos()) {
      const keywords = renameKeywordIn(photo.info.keywords, name, to);
      if (keywords) renamed.set(photo.id, { keywords });
    }
    await changeEachInfo(renamed);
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
  return changeKeptKeywordList((list) => removeKeyword(list, name));
}

/**
 * A keyword file (Lightroom's) put into the list. How many are new, and
 * those the file has in two places, which stay in one; null when it has
 * none.
 */
export async function bringKeywordFile(
  text: string,
): Promise<{ added: number; again: string[] } | null> {
  let said: { added: number; again: string[] } | null = null;
  await changeKeptKeywordList((list) => {
    const read = readKeywordFile(text, list);
    said = read && { added: read.added, again: read.again };
    return read?.list ?? null;
  });
  return said;
}

/** The list as a keyword file, for Lightroom or another device. */
export const keywordFile = async () =>
  new Blob([writeKeywordFile(await loadKeywordList())], {
    type: 'text/plain',
  });
