import { describe, expect, test } from 'vitest';

import {
  type LookSection,
  lookColumns,
  lookMove,
  lookPlaces,
  lookRows,
} from '../src/shared/lib/look-rows';

const items = (...ids: string[]) => ids.map((id) => ({ id }));

const SECTIONS: LookSection<{ id: string }>[] = [
  { id: 'none', open: true, items: items('off') },
  { id: 'starred', name: 'Starred', open: true, items: items('b') },
  { id: 'film', name: 'Film', open: true, items: items('a', 'b', 'c') },
  { id: 'gray', name: 'Gray', open: false, items: items('d', 'e') },
];

const places = lookPlaces(lookRows(SECTIONS, 2));
const move = (at: string, key: string, all = false, page = 2) =>
  lookMove(places, at, { key, all, page });

describe('the rows of a grid of pictures', () => {
  test('a heading on its own row, then what is in it, side by side; a folded one its heading alone', () => {
    expect(places).toEqual([
      ['none off'],
      ['starred'],
      ['starred b'],
      ['film'],
      ['film a', 'film b'],
      ['film c'],
      ['gray'],
    ]);
  });

  test('two side by side at the least, more where they fit', () => {
    expect([100, 256, 296, 366, 456].map(lookColumns)).toEqual([2, 2, 2, 3, 3]);
  });
});

describe('the keys in it', () => {
  test('the arrows go a cell or a row, and stop at the edges', () => {
    expect(move('film a', 'ArrowRight')).toBe('film b');
    expect(move('film b', 'ArrowRight')).toBe('film b');
    expect(move('film a', 'ArrowLeft')).toBe('film a');
    expect(move('film a', 'ArrowUp')).toBe('film');
    expect(move('none off', 'ArrowUp')).toBe('none off');
    expect(move('gray', 'ArrowDown')).toBe('gray');
    // A shorter row: its last.
    expect(move('film b', 'ArrowDown')).toBe('film c');
  });

  test('Home and End are the row’s, with ⌘ the grid’s; Page the rows that show', () => {
    expect(move('film b', 'Home')).toBe('film a');
    expect(move('film a', 'End')).toBe('film b');
    expect(move('film b', 'Home', true)).toBe('none off');
    expect(move('film b', 'End', true)).toBe('gray');
    expect(move('starred b', 'PageDown')).toBe('film a');
    expect(move('starred b', 'PageUp')).toBe('none off');
  });

  test('the same LUT in two sections is two places', () => {
    expect(move('starred b', 'ArrowDown')).toBe('film');
    expect(move('film b', 'ArrowUp')).toBe('film');
  });

  test('any other key is not the grid’s; a place that is gone starts at the first', () => {
    expect(move('film a', 'a')).toBeNull();
    expect(move('gone', 'ArrowDown')).toBe('none off');
  });
});
