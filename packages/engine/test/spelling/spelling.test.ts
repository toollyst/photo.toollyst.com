import { afterEach, describe, expect, it, vi } from 'vitest';

import { Speller } from '../../src/render/speller';
import {
  SPELLING_LANGUAGES,
  type SpellingLanguage,
  spellingLanguage,
  spellingLanguageOf,
} from '../../src/spell-worker/dictionaries';
import type { SpellWorkerRequest } from '../../src/spell-worker/protocol';
import { serveSpelling } from '../../src/spell-worker/serve';

describe('the language a word is checked in', () => {
  it('is the one chosen where its letters are written so, else its letters’ own', () => {
    expect(spellingLanguageOf('Straße', 'de')).toBe('de');
    expect(spellingLanguageOf('가을', 'de')).toBe('ko');
    expect(spellingLanguageOf('sale', 'ko')).toBe('en-us');
    expect(spellingLanguageOf('осень', 'uk')).toBe('uk');
    expect(spellingLanguageOf('осень', 'fr')).toBe('ru');
    expect(spellingLanguageOf('秋', 'en-us')).toBeNull();
  });

  it('is American English when one kept is none of them', () => {
    expect(spellingLanguage('ko')).toBe('ko');
    expect(spellingLanguage('toString')).toBe('en-us');
    expect(spellingLanguage(null)).toBe('en-us');
    expect(new Set(SPELLING_LANGUAGES.map(({ value }) => value)).size).toBe(31);
  });
});

describe('the spelling worker', () => {
  const dictionary = (known: string[]) => ({
    testSpelling: (word: string) => known.includes(word),
    getSpellingSuggestions: () => known.slice(0, 3),
  });

  it('reads a dictionary once, and says which words are wrong and what they might be', async () => {
    const read = vi.fn(async (language: SpellingLanguage) =>
      dictionary(language === 'ko' ? ['가을', '되요'] : ['sale']),
    );
    const answer = serveSpelling(read);
    expect(
      await answer({
        id: 1,
        type: 'wrong',
        language: 'en-us',
        words: ['sale', 'sael'],
      }),
    ).toEqual({ id: 1, wrong: [false, true] });
    expect(
      await answer({ id: 2, type: 'suggest', language: 'en-us', word: 'sael' }),
    ).toEqual({ id: 2, suggestions: ['sale'] });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('knows the Korean slips its dictionary takes for words', async () => {
    const answer = serveSpelling(async () => dictionary(['안되요', '되요']));
    expect(
      await answer({
        id: 1,
        type: 'wrong',
        language: 'ko',
        words: ['되요', '안되요', '돼요'],
      }),
    ).toEqual({ id: 1, wrong: [true, true, true] });
    expect(
      await answer({ id: 2, type: 'suggest', language: 'ko', word: '안되요' }),
    ).toEqual({ id: 2, suggestions: ['안돼요', '되요'] });
  });

  it('says why a dictionary can’t be had, and tries again the next time', async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline.'))
      .mockResolvedValue(dictionary(['sale']));
    const answer = serveSpelling(read);
    const ask = {
      type: 'wrong',
      language: 'en-us',
      words: ['sale'],
    } as const;
    expect(await answer({ id: 1, ...ask })).toEqual({
      id: 1,
      error: 'Offline.',
    });
    expect(await answer({ id: 2, ...ask })).toEqual({ id: 2, wrong: [false] });
  });
});

describe('the window asking', () => {
  afterEach(() => vi.useRealTimers());

  const started = () => {
    const workers: { ended: boolean }[] = [];
    const speller = new Speller(() => {
      const worker = {
        ended: false,
        onmessage: null as ((event: { data: unknown }) => void) | null,
        onerror: null,
        postMessage(asked: SpellWorkerRequest) {
          queueMicrotask(() =>
            this.onmessage?.({
              data:
                asked.type === 'wrong'
                  ? { id: asked.id, wrong: asked.words.map(() => true) }
                  : { id: asked.id, error: 'Offline.' },
            }),
          );
        },
        terminate() {
          this.ended = true;
        },
      };
      workers.push(worker);
      return worker as unknown as Worker;
    });
    return { speller, workers };
  };

  it('starts the worker at the first word, and ends it when nothing is asked for a while', async () => {
    vi.useFakeTimers();
    const { speller, workers } = started();
    expect(await speller.wrong([], 'ko')).toEqual([]);
    expect(workers).toHaveLength(0);
    expect(await speller.wrong(['a', 'b'], 'ko')).toEqual([true, true]);
    expect(workers).toHaveLength(1);
    vi.advanceTimersByTime(59_000);
    expect(workers[0].ended).toBe(false);
    vi.advanceTimersByTime(2_000);
    expect(workers[0].ended).toBe(true);
    await speller.wrong(['a'], 'ko');
    expect(workers).toHaveLength(2);
  });

  it('throws what the worker says went wrong', async () => {
    const { speller } = started();
    await expect(speller.suggest('sael', 'en-us')).rejects.toThrow('Offline.');
  });
});
