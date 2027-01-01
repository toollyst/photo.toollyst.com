import { describe, expect, test } from 'vitest';

import {
  clustersOf,
  joinBetween,
  kashidaPlace,
  levelsOf,
  readsFromRight,
  visualOrder,
  withKashida,
  wordPlaces,
} from '../../src/core/text/scripts';

/** A line's letters as they stand from the left. */
const seen = (text: string, direction?: 'auto' | 'ltr' | 'rtl') => {
  const { levels } = levelsOf(text, direction);
  const letters = Array.from(text);
  return visualOrder(levels)
    .map((i) => letters[i])
    .join('');
};

describe('writing from the right', () => {
  test('Hebrew runs from the right, numbers and Latin in it from the left', () => {
    expect(seen('אבג')).toBe('גבא');
    expect(seen('אבג 123 דה')).toBe('הד 123 גבא');
    expect(seen('אבג hello דה')).toBe('הד hello גבא');
    // In a paragraph of English it is the other way round.
    expect(seen('see אבג דה now')).toBe('see הד גבא now');
    expect(seen('see אבג', 'rtl')).toBe('גבא see');
  });

  test('a paragraph runs as its first letter does, or as it is told', () => {
    expect(levelsOf('12 אב').base).toBe(1);
    expect(levelsOf('a אב').base).toBe(0);
    expect(levelsOf('a אב', 'rtl').base).toBe(1);
    expect(levelsOf('', 'rtl').base).toBe(1);
    expect(readsFromRight('안녕 hello')).toBe(false);
  });
});

describe('letters that join', () => {
  test('only where both reach each other', () => {
    expect(joinBetween('ب', 'ت')).toBe(true);
    // Alef joins the one before, never the one after.
    expect(joinBetween('ب', 'ا')).toBe(true);
    expect(joinBetween('ا', 'ب')).toBe(false);
    // A mark on the letter doesn't part them; a space or Latin does.
    expect(joinBetween('بَ', 'ت')).toBe(true);
    expect(joinBetween('ب ', 'ت')).toBe(false);
    expect(joinBetween('ب', 'a')).toBe(false);
  });

  test('a word is drawn longer after its seen, never between lam and alef', () => {
    expect(withKashida('مسجد', kashidaPlace('مسجد') ?? 0, 2)).toBe('مســجد');
    expect(kashidaPlace('لا')).toBeNull();
    expect(kashidaPlace('دار')).toBeNull();
    // Before the teh marbuta that ends it.
    expect(withKashida('مدينة', kashidaPlace('مدينة') ?? 0, 1)).toBe('مدينـة');
  });
});

test('clusters stay whole', () => {
  expect(clustersOf('नमस्ते')).toEqual(['न', 'म', 'स्ते']);
  expect(clustersOf('abc')).toEqual(['a', 'b', 'c']);
  expect(clustersOf('بَت')).toEqual(['بَ', 'ت']);
});

test('Thai breaks between its words', () => {
  const letters = Array.from('ภาษาไทยง่าย');
  const places = wordPlaces(letters);
  expect(places).toContain(4);
  expect(wordPlaces(Array.from('hello'))).toEqual([]);
});
