import { describe, expect, it } from 'vitest';

import {
  applyTextStyle,
  defineTextStyle,
  type Edit,
  editStepProps,
  type PhotoDocument,
  readLibrary,
  styleLetters,
  styleText,
  textStyleFrom,
  textStyleHere,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

/** A text of `size` % letters, in lines in a box. */
const add = (photo: PhotoDocument, text: string, size: number) =>
  layered(photo, 'layer:text', {
    values: { text, size, position: 'free', fit: 'wrap', color: '#111111' },
  });
const applied = <R>(photo: PhotoDocument, edit: Edit<R> | null) => {
  if (!edit) throw new Error('nothing changed');
  return after(photo, edit);
};
/** How big the letters at an index are, % of the short side. */
const sizeAt = (photo: PhotoDocument, id: string, index: number) => {
  const step = photo.steps.find((each) => each.id === id);
  const runs = (step?.values.runs ?? []) as {
    start: number;
    end: number;
    scale?: number;
  }[];
  const run = runs.find(({ start, end }) => start <= index && end > index);
  return (Number(step?.values.size) * (run?.scale ?? 100)) / 100;
};

const one = add(EMPTY, 'Autumn', 20);
const two = add(one.photo, 'Winter\nis near', 5);
const heading = textStyleFrom(two.photo, one.id, 'paragraph', null);
const made = defineTextStyle(two.photo, 'paragraph', {
  name: 'Heading',
  style: heading,
});
const id = String(made?.result);
const kept = applied(two.photo, made);
const both = [one.id, two.id].reduce(
  (photo, stepId) =>
    applied(photo, applyTextStyle(photo, stepId, 'paragraph', id, {})),
  kept,
);

it('a style made from a text has the fonts mixed into it', () => {
  const step = two.photo.steps.find(({ id }) => id === one.id);
  const mix = 'latin "g:Inter" size 105';
  const photo = {
    ...two.photo,
    steps: two.photo.steps.map((each) =>
      each === step ? { ...each, values: { ...each.values, mix } } : each,
    ),
  };
  for (const kind of ['paragraph', 'character'] as const) {
    expect(textStyleFrom(photo, one.id, kind, null)).toMatchObject({ mix });
  }
});

describe('a named style of text', () => {
  it('holds how all of a text looks, as big as it is', () => {
    expect(heading).toMatchObject({ size: 20, color: '#111111' });
    expect(heading).not.toHaveProperty('scale');
  });

  it('makes texts of other sizes as big, and changes them all when it is changed', () => {
    expect(sizeAt(both, one.id, 0)).toBeCloseTo(20, 1);
    expect(sizeAt(both, two.id, 0)).toBeCloseTo(20, 1);
    const bigger = applied(
      both,
      defineTextStyle(both, 'paragraph', {
        id,
        style: { ...heading, size: 30, color: '#ff0000' },
      }),
    );
    for (const text of [one.id, two.id]) {
      expect(sizeAt(bigger, text, 2)).toBeCloseTo(30, 1);
      expect(textStyleHere(bigger, text, 'paragraph', null)).toMatchObject({
        style: { id, name: 'Heading' },
        differs: [],
      });
    }
  });

  it('says what was changed by hand, and put back it is as it was', () => {
    expect(textStyleHere(both, two.id, 'paragraph', null).differs).toEqual([]);
    const changed = applied(
      both,
      styleLetters(
        both,
        two.id,
        [{ start: 0, end: 6 }],
        { color: '#00ff00', scale: 100, underline: true },
        FRAME,
      ),
    );
    expect(
      textStyleHere(changed, two.id, 'paragraph', null).differs.sort(),
    ).toEqual(['color', 'size', 'underline']);
    // Only the paragraph it was changed in.
    expect(
      textStyleHere(changed, two.id, 'paragraph', { start: 8, end: 9 }).differs,
    ).toEqual([]);
    const back = applied(
      changed,
      applyTextStyle(changed, two.id, 'paragraph', id, {}, true),
    );
    expect(textStyleHere(back, two.id, 'paragraph', null).differs).toEqual([]);
    expect(sizeAt(back, two.id, 0)).toBeCloseTo(20, 1);
  });

  it('knows a change of all of the text too: the layer’s own values', () => {
    const changed = applied(
      both,
      styleLetters(both, one.id, null, { color: '#00ff00' }, FRAME),
    );
    expect(textStyleHere(changed, one.id, 'paragraph', null).differs).toEqual([
      'color',
    ]);
    const smaller = applied(
      both,
      editStepProps(both, one.id, [['layer.size', 10]]),
    );
    expect(textStyleHere(smaller, one.id, 'paragraph', null).differs).toEqual([
      'size',
    ]);
  });

  it('of letters picked is what sets them apart, and leaves the rest to the text', () => {
    const red = applied(
      both,
      styleText(both, two.id, [{ start: 0, end: 3 }], {
        color: '#ff0000',
        weight: 900,
      }),
    );
    const from = textStyleFrom(red, two.id, 'character', { start: 0, end: 3 });
    expect(from).toMatchObject({ color: '#ff0000', weight: 900 });
    const style = defineTextStyle(red, 'character', {
      name: 'Shout',
      style: { color: '#ff0000', weight: 900 },
    });
    const withIt = applied(red, style);
    const put = applied(
      withIt,
      applyTextStyle(withIt, one.id, 'character', String(style?.result), {
        ranges: [{ start: 0, end: 2 }],
      }),
    );
    // The paragraph's own style isn't changed by the letters' one.
    expect(textStyleHere(put, one.id, 'paragraph', null).differs).toEqual([]);
    expect(
      textStyleHere(put, one.id, 'character', { start: 0, end: 2 }).style?.name,
    ).toBe('Shout');
    expect(textStyleHere(put, one.id, 'character', null)).toMatchObject({
      style: null,
      mixed: true,
    });
  });

  it('is as it was when the work is opened again', () => {
    const opened = JSON.parse(JSON.stringify(kept.library));
    expect(readLibrary(opened).paragraphStyles).toEqual(
      kept.library?.paragraphStyles,
    );
  });
});
