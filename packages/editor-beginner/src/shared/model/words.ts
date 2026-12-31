import type { FindOptions } from '@photo/doc';
import { takeTool } from '@photo/editor';
import { create } from 'zustand';

import { pickedAsLeft } from './tools/typing';

/*
 * The words of all of a photo's texts looked through: found and replaced,
 * checked against a dictionary, or set in another font.
 */

export const FIND_WORDS = 'find-words';

export type WordsWay = 'find' | 'spelling' | 'fonts';

export const useWords = create<
  {
    way: WordsWay;
    find: string;
    replace: string;
    /** Which of what was found the hand is at. */
    at: number;
    /** Words passed over for this visit: right as they are, but not kept. */
    passed: readonly string[];
  } & Required<FindOptions>
>(() => ({
  way: 'find',
  find: '',
  replace: '',
  at: 0,
  passed: [],
  matchCase: false,
  wholeWord: false,
}));

/** The tool that looks through words is taken: what was picked in a text is what is looked for. */
export function beginWords() {
  const picked = pickedAsLeft();
  useWords.setState({
    at: 0,
    ...(picked && !picked.includes('\n') ? { way: 'find', find: picked } : {}),
  });
}

/** Looks through the photo's words, one of the ways. */
export function openWords(photoId: string, way: WordsWay) {
  takeTool(photoId, FIND_WORDS);
  useWords.setState({ way });
}
