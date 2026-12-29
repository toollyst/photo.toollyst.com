import { describe, expect, it } from 'vitest';

import {
  betweenLetters,
  lettersAt,
  paragraphAt,
  stepFrom,
  typedOver,
  unitsAt,
  wordAt,
} from '../src/shared/lib/typed-units';

describe('a text in a field and in the document', () => {
  it('counts an emoji as one letter', () => {
    expect(unitsAt('a😀b', 2)).toBe(3);
    expect(lettersAt('a😀b', 3)).toBe(2);
    expect(unitsAt('abc', 9)).toBe(3);
  });

  it('knows what was typed by where the caret is', () => {
    // One more of the same letter goes where the caret was.
    expect(typedOver('aaaa', 'aaaaa', 3)).toEqual({
      start: 2,
      end: 2,
      text: 'a',
    });
    expect(typedOver('hello', 'help', 4)).toEqual({
      start: 3,
      end: 5,
      text: 'p',
    });
    expect(typedOver('abc', 'ac', 1)).toEqual({ start: 1, end: 2, text: '' });
    expect(typedOver('', '가', 1)).toEqual({ start: 0, end: 0, text: '가' });
    // 각 becomes 가가 as the next letter takes its last part.
    expect(typedOver('x각y', 'x가가y', 3)).toEqual({
      start: 1,
      end: 2,
      text: '가가',
    });
    // An input method's own caret, inside what it composes.
    expect(typedOver('あり', '蟻あり', 0)).toEqual({
      start: 0,
      end: 0,
      text: '蟻',
    });
    expect(typedOver('😀', '😁', 2)).toEqual({ start: 0, end: 2, text: '😁' });
  });

  it('takes a word, and a line with its break', () => {
    const text = 'one two\nthree 가을 하늘';
    expect(wordAt(text, 5)).toEqual([4, 7]);
    expect(wordAt(text, 15)).toEqual([14, 16]);
    expect(wordAt('', 0)).toEqual([0, 0]);
    expect(paragraphAt(text, 2)).toEqual([0, 8]);
    expect(paragraphAt(text, 9)).toEqual([8, 19]);
  });

  it('goes by letters as people count them', () => {
    const text = 'a👨‍👩‍👧é';
    const family = Array.from('👨‍👩‍👧').length;
    expect(stepFrom(text, 1, 1)).toBe(1 + family);
    expect(stepFrom(text, 1 + family, -1)).toBe(1);
    expect(betweenLetters(text, 3)).toBe(1);
    expect(betweenLetters(text, 1)).toBe(1);
    expect(stepFrom(text, 0, -1)).toBe(0);
  });
});
