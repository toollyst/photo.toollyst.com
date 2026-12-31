import { describe, expect, it } from 'vitest';

import {
  checkSpelling,
  findText,
  type PhotoDocument,
  placesIn,
  replaceText,
  styleText,
  toggleLock,
  wordsOf,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** Two text layers, the second on top. */
function poster() {
  const first = layered(EMPTY, 'layer:text', {
    values: { text: 'Big sale today', position: 'free' },
  });
  const second = layered(first.photo, 'layer:text', {
    values: { text: 'SALE ends soon, the the sale', position: 'free' },
  });
  return { photo: second.photo, bottom: first.id, top: second.id };
}

const textOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values.text;

describe('finding and replacing text', () => {
  it('finds in any case, or only whole words, or matching case', () => {
    expect(placesIn('Sale salesman SALE', 'sale')).toEqual([
      { start: 0, end: 4 },
      { start: 5, end: 9 },
      { start: 14, end: 18 },
    ]);
    expect(placesIn('Sale salesman SALE', 'sale', { wholeWord: true })).toEqual(
      [
        { start: 0, end: 4 },
        { start: 14, end: 18 },
      ],
    );
    expect(placesIn('Sale salesman SALE', 'sale', { matchCase: true })).toEqual(
      [{ start: 5, end: 9 }],
    );
    // Letters, not UTF-16 units: an emoji before is one.
    expect(placesIn('😀 sale', 'sale')).toEqual([{ start: 2, end: 6 }]);
  });

  it('finds through every text layer, top first', () => {
    const { photo, bottom, top } = poster();
    expect(findText(photo, 'sale', { wholeWord: true })).toEqual([
      { stepId: top, start: 0, end: 4 },
      { stepId: top, start: 24, end: 28 },
      { stepId: bottom, start: 4, end: 8 },
    ]);
  });

  it('replaces them all in one edit, keeping the letters’ styles around', () => {
    const { photo, bottom, top } = poster();
    const styled = after(
      photo,
      styleText(photo, bottom, [{ start: 9, end: 14 }], { color: '#ff0000' }),
    );
    const edit = replaceText(styled, 'sale', 'deal', { wholeWord: true });
    expect(edit?.result).toBe(3);
    const done = after(styled, edit);
    expect(textOf(done, top)).toBe('deal ends soon, the the deal');
    expect(textOf(done, bottom)).toBe('Big deal today');
    // "today" keeps its color, where it is.
    expect(done.steps.find((step) => step.id === bottom)?.values.runs).toEqual([
      { start: 9, end: 14, color: '#ff0000' },
    ]);
    expect(replaceText(done, 'sale', 'deal')).toBe(null);
  });

  it('leaves locked and hidden layers alone, and only the layers asked', () => {
    const { photo, bottom, top } = poster();
    const locked = after(photo, toggleLock(photo, { stepId: bottom }));
    expect(findText(locked, 'big')).toEqual([]);
    const only = replaceText(photo, 'sale', 'deal', { stepIds: [bottom] });
    expect(only?.result).toBe(1);
    expect(textOf(after(photo, only), top)).toBe(
      'SALE ends soon, the the sale',
    );
  });
});

describe('checking spelling', () => {
  const DICTIONARY = new Set([
    'big',
    'sale',
    'today',
    'ends',
    'soon',
    'the',
    'it’s',
    "it's",
  ]);
  const speller = {
    correct: (word: string) => DICTIONARY.has(word.toLowerCase()),
    suggest: (word: string) => (word === 'tody' ? ['today', 'toddy'] : []),
  };

  it('splits words at what is not a letter, an apostrophe inside one', () => {
    expect(wordsOf('It’s 2 big-sale!').map(({ word }) => word)).toEqual([
      'It’s',
      'big',
      'sale',
    ]);
  });

  it('finds the words spelled wrong and those said twice', () => {
    const made = layered(EMPTY, 'layer:text', {
      values: { text: 'Big sale tody\nthe the NASA sael', position: 'free' },
    });
    const found = checkSpelling(made.photo, speller);
    expect(found).toEqual([
      {
        stepId: made.id,
        start: 9,
        end: 13,
        word: 'tody',
        suggestions: ['today', 'toddy'],
      },
      {
        stepId: made.id,
        start: 17,
        end: 21,
        word: 'the',
        suggestions: [''],
        repeated: true,
      },
      { stepId: made.id, start: 27, end: 31, word: 'sael', suggestions: [] },
    ]);
    // Taught, and in capitals counted too.
    expect(
      checkSpelling(made.photo, speller, {
        learned: ['Sael'],
        ignoreUppercase: false,
        repeated: false,
      }).map(({ word }) => word),
    ).toEqual(['tody', 'NASA']);
  });
});
