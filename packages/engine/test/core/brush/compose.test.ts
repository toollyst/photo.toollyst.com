import { describe, expect, it } from 'vitest';

import {
  type ComposeItem,
  composeParagraph,
} from '../../../src/core/brush/compose';

const word = (width: number): ComposeItem => ({
  tight: width,
  wanted: width,
  space: false,
});
const SPACE: ComposeItem = { tight: 1, wanted: 1, space: true };
/** Words with a space between. */
const words = (...widths: number[]) =>
  widths.flatMap((width, i) => (i ? [SPACE, word(width)] : [word(width)]));
const lines = (items: ComposeItem[], room = 10, options = {}) =>
  composeParagraph(items, () => room, {
    em: 1,
    justified: false,
    hyphenLimit: 0,
    ...options,
  })?.map(({ start, end, hyphen }) => [start, end, hyphen]) ?? null;

describe('Every-line Composer', () => {
  it('evens the lines out where breaking each line at its fullest leaves one short', () => {
    // A line by line: "5 3" (1 left), "3" (7 left), "7". Evened: "5",
    // "3 3", "7" (5 and 3 left).
    expect(lines(words(5, 3, 3, 7))).toEqual([
      [0, 1, false],
      [2, 5, false],
      [6, 7, false],
    ]);
  });

  it('breaks a word with a hyphen when that evens the lines, no more lines in a row than the limit', () => {
    // "6" then a word of a 3 and a 4 part, then "2": whole, "6" leaves 5;
    // broken, "6 3-" fills the line.
    const parted: ComposeItem[] = [
      word(6),
      SPACE,
      { ...word(3), hyphen: { tight: 1, wanted: 1 } },
      word(4),
      SPACE,
      word(2),
    ];
    expect(lines(parted, 11)).toEqual([
      [0, 3, true],
      [3, 6, false],
    ]);
    // A word of three parts in lines 4 wide: two hyphens in a row, or none
    // allowed past one.
    const long: ComposeItem[] = [
      { ...word(3), hyphen: { tight: 1, wanted: 1 } },
      { ...word(3), hyphen: { tight: 1, wanted: 1 } },
      word(3),
    ];
    expect(lines(long, 4)).toEqual([
      [0, 1, true],
      [1, 2, true],
      [2, 3, false],
    ]);
    expect(lines(long, 4, { hyphenLimit: 1 })).toBeNull();
  });

  it('asks each line its own room, and gives up when a word fits no line', () => {
    const rooms = [4, 20];
    expect(
      composeParagraph(words(3, 3, 3), (line) => rooms[line] ?? 20, {
        em: 1,
        justified: false,
        hyphenLimit: 0,
      })?.map(({ start, end }) => [start, end]),
    ).toEqual([
      [0, 1],
      [2, 5],
    ]);
    expect(lines(words(3, 12, 3))).toBeNull();
  });

  it('takes about as long for each word, however many there are', () => {
    // Every way to break 6,000 words weighed on its own takes minutes.
    const many = words(...Array.from({ length: 6000 }, (_, i) => 1 + (i % 7)));
    const start = performance.now();
    const made = lines(many, 60);
    expect(performance.now() - start).toBeLessThan(3000);
    expect(made?.at(-1)?.[1]).toBe(many.length);
  });
});
