import type { SpellingLanguage } from './dictionaries';

/*
 * Messages of the spelling worker: dictionaries of up to twenty megabytes are
 * read, and words looked up in them, off the window.
 */

export type SpellWorkerRequest =
  /** Which of these words are wrong. */
  | {
      id: number;
      type: 'wrong';
      language: SpellingLanguage;
      words: readonly string[];
    }
  /** What a wrong word might be, the likeliest first. */
  | { id: number; type: 'suggest'; language: SpellingLanguage; word: string };

export type SpellWorkerMessage =
  | { id: number; wrong: boolean[] }
  | { id: number; suggestions: string[] }
  | { id: number; error: string };
