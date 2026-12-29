import type { SpellingLanguage } from './dictionaries';
import type { SpellWorkerMessage, SpellWorkerRequest } from './protocol';

/** A dictionary read: Hunspell's. */
export type Words = {
  testSpelling(word: string): boolean;
  getSpellingSuggestions(word: string): string[];
};

/**
 * What Korean's dictionary takes for words, or doesn't know the right one of,
 * that are always slips: 되 with 어 is 돼.
 */
const KOREAN_SLIPS: readonly (readonly [RegExp, string])[] = [
  [/되요$/, '돼요'],
  [/되서$/, '돼서'],
  [/됬/, '됐'],
  [/^구지$/, '굳이'],
  [/^어떡게$/, '어떻게'],
  [/^배게$/, '베개'],
];
const slipOf = (word: string, language: SpellingLanguage) => {
  const slip =
    language === 'ko' && KOREAN_SLIPS.find(([wrong]) => wrong.test(word));
  return slip ? word.replace(...slip) : null;
};

/** Answers what the window asks, each language's dictionary read once. */
export function serveSpelling(
  read: (language: SpellingLanguage) => Promise<Words>,
) {
  const held = new Map<SpellingLanguage, Promise<Words>>();
  const wordsOf = (language: SpellingLanguage) => {
    const ready = held.get(language) ?? read(language);
    held.set(language, ready);
    // The connection may be back at the next try.
    ready.catch(() => held.delete(language));
    return ready;
  };
  return async (asked: SpellWorkerRequest): Promise<SpellWorkerMessage> => {
    const { id, language } = asked;
    try {
      const words = await wordsOf(language);
      if (asked.type === 'wrong') {
        return {
          id,
          wrong: asked.words.map(
            (word) =>
              slipOf(word, language) !== null || !words.testSpelling(word),
          ),
        };
      }
      const slip = slipOf(asked.word, language);
      const found = words.getSpellingSuggestions(asked.word);
      return {
        id,
        suggestions: [
          ...new Set(slip === null ? found : [slip, ...found]),
        ].filter((word) => word !== asked.word),
      };
    } catch (error) {
      return {
        id,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };
}
