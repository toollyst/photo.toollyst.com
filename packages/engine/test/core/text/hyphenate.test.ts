import { describe, expect, it } from 'vitest';

import {
  HYPHEN_RULES,
  hyphenPoints,
  readHyphenation,
} from '../../../src/core/text/hyphenate';

// The TeXbook's own example: the patterns that break "hyphenation".
const PATTERNS = `
hy3ph he2n hena4 hen5at 1na n2at 1tio 2io o2n
`;

const parts = (word: string, breaks: number[]) => {
  const chars = Array.from(word);
  return [0, ...breaks]
    .map((from, index) =>
      chars.slice(from, breaks[index] ?? chars.length).join(''),
    )
    .join('-');
};

describe('readHyphenation', () => {
  const hyphenate = readHyphenation(PATTERNS, 'as-so-ciate');

  it('breaks a word where its patterns say, odd numbers winning', () => {
    expect(parts('hyphenation', hyphenate('hyphenation'))).toBe(
      'hy-phen-ation',
    );
    // Capitals read as small letters.
    expect(parts('Hyphenation', hyphenate('Hyphenation'))).toBe(
      'Hy-phen-ation',
    );
  });

  it('takes an exception as it is', () => {
    expect(parts('associate', hyphenate('associate'))).toBe('as-so-ciate');
  });
});

describe('hyphenPoints', () => {
  const hyphenate = readHyphenation(PATTERNS);

  it('keeps letters before and after each break, as asked', () => {
    expect(hyphenPoints(hyphenate, 'hyphenation')).toEqual([2, 6]);
    expect(
      hyphenPoints(hyphenate, 'hyphenation', {
        ...HYPHEN_RULES,
        afterFirst: 3,
      }),
    ).toEqual([6]);
    expect(
      hyphenPoints(hyphenate, 'hyphenation', {
        ...HYPHEN_RULES,
        beforeLast: 6,
      }),
    ).toEqual([2]);
  });

  it('leaves short words, capitals when asked, and what is around a word', () => {
    expect(
      hyphenPoints(hyphenate, 'hyphenation', {
        ...HYPHEN_RULES,
        minWord: 12,
      }),
    ).toEqual([]);
    expect(
      hyphenPoints(hyphenate, 'Hyphenation', {
        ...HYPHEN_RULES,
        capitalized: false,
      }),
    ).toEqual([]);
    // Quotes and a comma: the breaks are where the letters are.
    expect(hyphenPoints(hyphenate, '“hyphenation,”')).toEqual([3, 7]);
    // Not a plain word: left whole.
    expect(hyphenPoints(hyphenate, 'hyphen-ation')).toEqual([]);
  });
});
