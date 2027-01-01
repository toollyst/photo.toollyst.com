import { describe, expect, test } from 'vitest';

import {
  indentItem,
  listItemAt,
  makeList,
  type PhotoDocument,
  type Step,
  typeText,
} from '../../src';

const FRAME = { width: 1000, height: 1000 };
const doc = (text: string, runs: object[] = []): PhotoDocument =>
  ({
    steps: [
      {
        id: 't',
        toolId: 'layer:text',
        values: { text, runs, position: 'free', fit: 'wrap', size: 5 },
      },
    ],
    groups: {},
    selection: 't',
  }) as unknown as PhotoDocument;
const after = (
  photo: PhotoDocument,
  edit: { steps: PhotoDocument['steps'] } | null,
) => (edit ? { ...photo, steps: edit.steps } : photo);
const textOf = ({ steps }: PhotoDocument) => steps[0] as Step;

describe('a list', () => {
  test('is made of the paragraphs asked for, and unmade', () => {
    const photo = doc('ab\ncd\nef');
    const made = after(photo, makeList(photo, 't', [1, 2], 'number', FRAME));
    expect(listItemAt(textOf(made), 0)).toBeNull();
    expect(listItemAt(textOf(made), 3)).toEqual({
      kind: 'number',
      level: 0,
      paragraph: 1,
      start: 3,
      end: 5,
    });
    expect(listItemAt(textOf(made), 8)?.end).toBe(8);
    const none = after(made, makeList(made, 't', [], 'none', FRAME));
    expect(textOf(none).values.runs).toEqual([]);
  });

  test('goes on as it is typed, and ends at an item with nothing in it', () => {
    const photo = doc('ab');
    const made = after(photo, makeList(photo, 't', [], 'bullet', FRAME));
    const next = after(
      made,
      typeText(made, 't', { start: 2, end: 2 }, '\n', FRAME),
    );
    expect(listItemAt(textOf(next), 3)).toMatchObject({
      kind: 'bullet',
      paragraph: 1,
      start: 3,
      end: 3,
    });
    const ended = after(next, indentItem(next, 't', 3, -1, FRAME));
    expect(listItemAt(textOf(ended), 3)).toBeNull();
    // The one before is in it still.
    expect(listItemAt(textOf(ended), 0)?.kind).toBe('bullet');
    const typed = after(
      ended,
      typeText(ended, 't', { start: 3, end: 3 }, 'x', FRAME),
    );
    expect(listItemAt(textOf(typed), 3)).toBeNull();
  });

  test('goes further in and out by its levels', () => {
    const photo = doc('ab', [{ start: 0, end: 2, list: 'number' }]);
    const within = after(photo, indentItem(photo, 't', 0, 1, FRAME));
    expect(listItemAt(textOf(within), 0)?.level).toBe(1);
    expect(indentItem(within, 't', 0, 8, FRAME)).toBeNull();
    const out = after(within, indentItem(within, 't', 0, -1, FRAME));
    expect(textOf(out).values.runs).toEqual([
      { start: 0, end: 2, list: 'number' },
    ]);
  });
});
