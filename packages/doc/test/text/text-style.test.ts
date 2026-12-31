import { describe, expect, test } from 'vitest';

import {
  editText,
  findInText,
  type PhotoDocument,
  setTabStops,
  styleParagraphs,
  styleText,
  touchType,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const runsOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values.runs;
const textOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values.text;

describe('styles on parts of a text', () => {
  const { photo, id } = layered(EMPTY, 'layer:text', {
    values: { text: 'Big sale\nToday only', position: 'free' },
  });

  test('finds a word and styles it, leaving the rest as the layer is', () => {
    const [sale] = findInText(photo, id, 'sale');
    expect(sale).toEqual({ start: 4, end: 8 });
    const styled = after(
      photo,
      styleText(photo, id, [sale], { color: '#ff0000', scale: 150 }),
    );
    expect(runsOf(styled, id)).toEqual([
      { start: 4, end: 8, color: '#ff0000', scale: 150 },
    ]);
    // Paragraph settings are not character settings: nothing to do.
    expect(styleText(photo, id, [sale], { align: 'right' } as never)).toBe(
      null,
    );
    // The same again changes nothing.
    expect(styleText(styled, id, [sale], { color: '#ff0000' })).toBe(null);
    // Null takes a setting away.
    const plain = after(
      styled,
      styleText(styled, id, [], { color: null, scale: null }),
    );
    expect(runsOf(plain, id)).toEqual([]);
  });

  test('sets a paragraph’s align and indents on its letters and line break', () => {
    const edited = after(
      photo,
      styleParagraphs(photo, id, [1], { align: 'right', indentLeft: 50 }),
    );
    expect(runsOf(edited, id)).toEqual([
      { start: 9, end: 19, align: 'right', indentLeft: 50 },
    ]);
    const all = after(
      edited,
      styleParagraphs(edited, id, [], { spaceAfter: 20 }),
    );
    expect(runsOf(all, id)).toEqual([
      { start: 0, end: 9, spaceAfter: 20 },
      { start: 9, end: 19, align: 'right', indentLeft: 50, spaceAfter: 20 },
    ]);
  });

  test('sets tab stops on the layer or on some paragraphs', () => {
    const stopsOf = (each: PhotoDocument) =>
      each.steps.find((step) => step.id === id)?.values.tabStops;
    const stops = [
      { at: 600, align: 'right' as const, leader: '.' },
      { at: 300, align: 'left' as const },
    ];
    const set = after(photo, setTabStops(photo, id, stops));
    expect(stopsOf(set)).toBe('300 left; 600 right leader .');
    // The same again changes nothing.
    expect(setTabStops(set, id, [...stops].reverse())).toBe(null);
    const second = after(
      set,
      setTabStops(set, id, [{ at: 100, align: 'center' }], [1]),
    );
    expect(runsOf(second, id)).toEqual([
      { start: 9, end: 19, tabStops: '100 center' },
    ]);
    // None takes them off: the paragraph goes by the layer's again.
    expect(runsOf(after(second, setTabStops(second, id, [], [1])), id)).toEqual(
      [],
    );
    expect(stopsOf(after(set, setTabStops(set, id, [])))).toBe('');
  });

  test('edits the text, its styles moving with their letters', () => {
    const [sale] = findInText(photo, id, 'sale');
    const styled = after(
      photo,
      styleText(photo, id, [sale], { underline: true }),
    );
    // "Big" → "Huge": one letter more before the sale.
    const longer = after(styled, editText(styled, id, 0, 3, 'Huge'));
    expect(textOf(longer, id)).toBe('Huge sale\nToday only');
    expect(runsOf(longer, id)).toEqual([{ start: 5, end: 9, underline: true }]);
    // Typed at the end of "sale": underlined too.
    const more = after(longer, editText(longer, id, 9, 9, '!!'));
    expect(textOf(more, id)).toBe('Huge sale!!\nToday only');
    expect(runsOf(more, id)).toEqual([{ start: 5, end: 11, underline: true }]);
    // Not a text step: nothing.
    expect(editText(photo, 'nope', 0, 0, 'x')).toBe(null);
  });
});

describe('Touch Type', () => {
  const { photo, id } = layered(EMPTY, 'layer:text', {
    values: { text: 'Sale', position: 'free' },
  });

  test('moves, scales and turns one letter, adding to what it has', () => {
    const once = touchType(photo, id, 1, {
      move: { x: 10, y: -5 },
      scale: 150,
      rotate: 30,
    });
    expect(once?.label).toBe('Touch Type');
    const touched = after(photo, once);
    expect(runsOf(touched, id)).toEqual([
      {
        start: 1,
        end: 2,
        nudge: 10,
        baselineShift: -5,
        scale: 150,
        rotation: 30,
      },
    ]);
    // Again: the move adds, the scale multiplies, the turn stays within a half turn.
    const twice = after(
      touched,
      touchType(touched, id, 1, {
        move: { x: 10, y: 0 },
        scale: 200,
        rotate: 170,
      }),
    );
    expect(runsOf(twice, id)).toEqual([
      {
        start: 1,
        end: 2,
        nudge: 20,
        baselineShift: -5,
        scale: 300,
        rotation: -160,
      },
    ]);
  });

  test('does nothing past the text, or when nothing changes', () => {
    expect(touchType(photo, id, 4, { rotate: 10 })).toBe(null);
    expect(touchType(photo, id, 0, { rotate: 0 })).toBe(null);
    expect(touchType(photo, 'none', 0, { rotate: 10 })).toBe(null);
  });
});
