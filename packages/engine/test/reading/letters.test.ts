import { describe, expect, it } from 'vitest';

import { KOREAN_LETTERS } from '../../src/reading/alphabet';
import { readLetters, withSpaces } from '../../src/reading/letters';

const ABC = ['a', 'b', ' '];
/** An answer that says one of `ABC` (`-`: none) at each step. */
const said = (steps: string) =>
  Float32Array.from(
    [...steps].flatMap((step) =>
      ['-', ...ABC].map((each) => (each === step ? 0.7 : 0.1)),
    ),
  );

describe('what a line says', () => {
  it('has a letter said on and on once, and twice where none is between', () => {
    const read = readLetters(said('-aa-a-bb-'), 9, ABC);
    expect(read.text).toBe('aab');
    expect(read.sure).toBeCloseTo(0.7, 5);
    expect(read.at).toEqual([2 / 9, 4.5 / 9, 7 / 9]);
  });

  it('has no spaces round it, and is nothing where nothing is said', () => {
    expect(readLetters(said('  -a-b- '), 8, ABC).text).toBe('ab');
    expect(readLetters(said('----'), 4, ABC)).toEqual({
      text: '',
      sure: 0,
      at: [],
    });
  });

  it('knows every syllable of Hangul once', () => {
    const syllables = new Set(
      KOREAN_LETTERS.filter((letter) => /[가-힣]/.test(letter)),
    );
    expect(syllables.size).toBe(11_172);
    expect(KOREAN_LETTERS.at(-1)).toBe(' ');
  });
});

describe('the spaces between Korean words', () => {
  /** Letters 10 wide and 20 tall, so far apart. */
  const ink = (gaps: readonly number[]) => {
    const width = 10 * (gaps.length + 1) + gaps.reduce((a, b) => a + b, 0);
    const cover = new Uint8ClampedArray(width * 20);
    const at: number[] = [];
    let x = 0;
    for (const gap of [...gaps, 0]) {
      for (let y = 0; y < 20; y++)
        cover.fill(255, y * width + x, y * width + x + 10);
      at.push((x + 5) / width);
      x += 10 + gap;
    }
    return { drawn: { cover, width, height: 20 }, at };
  };

  it('are where the ink is further apart than it is elsewhere', () => {
    const { drawn, at } = ink([1, 8, 1, 1]);
    const read = withSpaces({ text: '책을읽는밤', sure: 1, at }, drawn);
    expect(read.text).toBe('책을 읽는밤');
    expect(read.at).toHaveLength(6);
  });

  it('are left to the model where the letters are Latin', () => {
    const { drawn, at } = ink([1, 8, 1, 1]);
    expect(withSpaces({ text: 'books', sure: 1, at }, drawn).text).toBe(
      'books',
    );
  });
});
