import {
  checkSpelling,
  findText,
  isStepLocked,
  isStepOn,
  type Misspelling,
  type TextPlace,
} from '@photo/doc';
import {
  learnedWords,
  type Photo,
  photoSpeller,
  spellingLanguageHere,
  usePhotoStore,
} from '@photo/editor';
import type { SpellingLanguage } from '@photo/engine';
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import { TEXT_TOOL } from '../../../shared/model/tools/typing';
import { useWords } from '../../../shared/model/words';

/** What the spelling of a photo's texts is: looked at again whenever they, the language or the words known change. */
type Checked = {
  photoId: string | null;
  /** The texts it is of: with others, its places are nowhere. */
  texts: string;
  state: 'checking' | 'checked' | 'failed';
  found: readonly Misspelling[];
  language: SpellingLanguage;
  learned: readonly string[];
  /** Another try, asked for. */
  tries: number;
};
export const useChecked = create<Checked>(() => ({
  photoId: null,
  texts: '',
  state: 'checking',
  found: [],
  language: 'en-us',
  learned: [],
  tries: 0,
}));

/** The words taught and the language, as this device has them now. */
export const readKept = () =>
  useChecked.setState({
    language: spellingLanguageHere(),
    learned: learnedWords(),
  });
export const tryAgain = () =>
  useChecked.setState(({ tries }) => ({ tries: tries + 1 }));

/** The photo's texts and where they are among its layers, as one string: the same, and so are places in them. */
const textsOf = (photo: Photo | undefined) =>
  JSON.stringify(
    photo?.steps.flatMap((step) =>
      step.toolId === TEXT_TOOL
        ? [
            [
              step.id,
              step.values.text,
              isStepOn(photo, step) && !isStepLocked(photo, step),
            ],
          ]
        : [],
    ) ?? [],
  );

/** Checks the photo's spelling while it is what is looked at. */
export function useSpelling(photoId: string) {
  const texts = usePhotoStore((s) => textsOf(s.photos[photoId]));
  const on = useWords(({ way }) => way === 'spelling');
  const { language, learned, tries } = useChecked();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another try is asked for
  useEffect(() => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!on || !photo) return;
    let live = true;
    useChecked.setState({ photoId, state: 'checking' });
    checkSpelling(photo, photoSpeller, { language, learned, suggestions: 0 })
      .then((found) => {
        if (live) useChecked.setState({ found, texts, state: 'checked' });
      })
      .catch(() => {
        if (live) useChecked.setState({ found: [], texts, state: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [photoId, texts, on, language, learned, tries]);
}

const NONE: readonly never[] = [];

/** What is found now, the top text's first, and which of it the hand is at. */
export function useFound(photo: Photo | undefined): {
  places: readonly (TextPlace & Partial<Misspelling>)[];
  at: number;
} {
  const { way, find, matchCase, wholeWord, at, passed } = useWords();
  const checked = useChecked();
  const texts = useMemo(() => textsOf(photo), [photo]);
  const places = useMemo(() => {
    if (!photo) return NONE;
    if (way === 'find') return findText(photo, find, { matchCase, wholeWord });
    if (
      way !== 'spelling' ||
      checked.photoId !== photo.id ||
      checked.texts !== texts
    ) {
      return NONE;
    }
    const right = new Set(passed);
    return checked.found.filter(({ word }) => !right.has(word.toLowerCase()));
  }, [photo, way, find, matchCase, wholeWord, passed, checked, texts]);
  return { places, at: places.length ? Math.min(at, places.length - 1) : -1 };
}

/** Goes to the next of so many, or the one before, round and round. */
export const goOn = (count: number, now: number, by: 1 | -1) => {
  if (count) useWords.setState({ at: (now + by + count) % count });
};
