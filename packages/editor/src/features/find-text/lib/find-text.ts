import {
  checkSpelling,
  type FindOptions,
  findText,
  type Misspelling,
  replaceText,
  type SpellingOptions,
  type TextPlace,
} from '@photo/doc';
import { loadSpelling } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';
import { settings } from '../../../shared/platform';

/*
 * Illustrator's Find and Replace and Check Spelling (Photoshop's Find and
 * Replace Text and Check Spelling) on a photo's text: found through every
 * text layer that shows and is not locked, replaced in one undo, checked
 * against a dictionary loaded from the CDN the first time (`loadSpelling`)
 * and the words the person taught it, kept on this device.
 */

const LEARNED = 'toollyst:dictionary';
/** The most words the person's own dictionary keeps. */
const MOST_LEARNED = 5000;

/** Where `find` is in a photo's text, top layer first. */
export function findInPhoto(
  photoId: string,
  find: string,
  options: FindOptions = {},
): TextPlace[] {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo ? findText(photo, find, options) : [];
}

/** `find` replaced by `replacement` in a photo's text (or only `stepIds`), one undo: how many. */
export function replaceInPhoto(
  photoId: string,
  find: string,
  replacement: string,
  options: FindOptions & { stepIds?: string[] } = {},
): number {
  const made = usePhotoStore
    .getState()
    .edit(photoId, (photo) => replaceText(photo, find, replacement, options));
  return typeof made === 'number' ? made : 0;
}

/** A language's dictionary ("en-us", "en-gb"), loaded from the CDN the first time. */
export const dictionaryFor = (language: string) => loadSpelling(language);

/** The words the person taught the dictionary, on this device. */
export function learnedWords(): string[] {
  try {
    const kept = JSON.parse(settings().get(LEARNED) ?? '[]') as unknown;
    return Array.isArray(kept)
      ? kept.filter((word): word is string => typeof word === 'string')
      : [];
  } catch {
    return [];
  }
}

function keepLearned(words: string[]) {
  try {
    settings().set(LEARNED, JSON.stringify(words.slice(-MOST_LEARNED)));
  } catch {
    // Kept for this check only.
  }
}

/** A word taught to the dictionary (Learn), right from now on. */
export function learnWord(word: string) {
  const plain = word.trim();
  if (!plain) return;
  const words = learnedWords().filter(
    (each) => each.toLowerCase() !== plain.toLowerCase(),
  );
  keepLearned([...words, plain]);
}

/** A word taken out of what the dictionary was taught. */
export function forgetWord(word: string) {
  const plain = word.trim().toLowerCase();
  keepLearned(learnedWords().filter((each) => each.toLowerCase() !== plain));
}

/**
 * The words of a photo's text spelled wrong in `language` (and said twice
 * in a row), with what each might be; the dictionary loaded the first time.
 */
export async function checkPhotoSpelling(
  photoId: string,
  {
    language = 'en-us',
    ...options
  }: Omit<SpellingOptions, 'learned'> & { language?: string } = {},
): Promise<Misspelling[]> {
  const speller = await dictionaryFor(language);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return [];
  return checkSpelling(photo, speller, { ...options, learned: learnedWords() });
}
