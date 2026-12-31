import { textLetters } from '@photo/engine';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import {
  atItsSize,
  editStepProps,
  type PhotoDocument,
  setLetterSize,
  styleLetters,
  styleText,
  typeText,
} from '../../src';
import { stepLayers } from '../../src/step-layers';
import { after, EMPTY, layered } from '../fixtures';

/** A canvas that measures every letter half an em wide. */
class Measuring {
  font = '';
  letterSpacing = '0px';
  fontVariantCaps = 'normal';
  textBaseline = 'top';
  getContext() {
    return this;
  }
  measureText(text: string) {
    const px = Number(/([\d.]+)px/.exec(this.font)?.[1]);
    const count = Array.from(text.replaceAll('\u200b', '')).length;
    return { width: (count * px) / 2, alphabeticBaseline: -px * 0.8 };
  }
}

beforeAll(() => vi.stubGlobal('OffscreenCanvas', Measuring));
afterAll(() => vi.unstubAllGlobals());

const FRAME = { width: 1000, height: 500 };
const { photo, id } = layered(EMPTY, 'layer:text', {
  values: {
    text: 'aaaa',
    position: 'free',
    fit: 'fill',
    placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
  },
});
const valuesIn = (now: PhotoDocument) =>
  now.steps.find((step) => step.id === id)?.values ?? {};
/** How big the letters are, in pixels of the frame. */
const pxIn = (now: PhotoDocument) => {
  const step = now.steps.find((each) => each.id === id);
  const props = step && stepLayers(step)?.[0]?.props;
  return props ? textLetters(props, FRAME)?.px : undefined;
};

describe('letters typed', () => {
  test('are as big as those there: the box grows with them', () => {
    const px = pxIn(photo) as number;
    const longer = after(
      photo,
      typeText(photo, id, { start: 4, end: 4 }, 'aaaaaaaa', FRAME),
    );
    expect(valuesIn(longer).text).toBe('aaaaaaaaaaaa');
    expect(pxIn(longer)).toBeCloseTo(px, 6);
    // The document's own editing leaves the box, and the letters shrink in it.
    const left = after(
      photo,
      editStepProps(photo, id, [['layer.text', 'aaaaaaaaaaaa']]),
    );
    expect(pxIn(left)).toBeLessThan(px / 2);
  });

  test('have the style that waits for them, and only they', () => {
    const typed = after(
      photo,
      typeText(photo, id, { start: 2, end: 2 }, '한글', FRAME, {
        color: '#ff0000',
      }),
    );
    expect(valuesIn(typed).text).toBe('aa한글aa');
    expect(valuesIn(typed).runs).toEqual([
      { start: 2, end: 4, color: '#ff0000' },
    ]);
  });

  test('take the place of those picked, as one letter each', () => {
    const typed = after(
      photo,
      typeText(photo, id, { start: 1, end: 3 }, '👩‍🚀', FRAME),
    );
    expect(valuesIn(typed).text).toBe('a👩‍🚀a');
    expect(typeText(photo, id, { start: 1, end: 1 }, '', FRAME)).toBeNull();
    expect(typeText(photo, 'none', { start: 0, end: 0 }, 'a', FRAME)).toBe(
      null,
    );
  });
});

describe('a style put on letters', () => {
  test('of some: a range of their own, the rest as big as they were', () => {
    const styled = after(
      photo,
      styleLetters(photo, id, [{ start: 0, end: 2 }], { scale: 200 }, FRAME),
    );
    expect(valuesIn(styled).runs).toEqual([{ start: 0, end: 2, scale: 200 }]);
    expect(pxIn(styled)).toBeCloseTo(pxIn(photo) as number, 6);
  });

  test('of all: the layer’s own, and no range says otherwise', () => {
    const some = after(
      photo,
      styleText(photo, id, [{ start: 0, end: 2 }], {
        color: '#00ff00',
        underline: true,
      }),
    );
    const all = after(
      some,
      styleLetters(some, id, null, { color: '#0000ff' }, FRAME),
    );
    expect(valuesIn(all).color).toBe('#0000ff');
    expect(valuesIn(all).runs).toEqual([{ start: 0, end: 2, underline: true }]);
    // What the layer has no value for is on all of its letters.
    const lined = after(
      some,
      styleLetters(some, id, null, { strikethrough: true }, FRAME),
    );
    expect(valuesIn(lined).runs).toEqual([
      {
        start: 0,
        end: 2,
        color: '#00ff00',
        underline: true,
        strikethrough: true,
      },
      { start: 2, end: 4, strikethrough: true },
    ]);
  });

  test('taken away from all: what a new text has', () => {
    const heavy = after(
      photo,
      styleLetters(photo, id, null, { letterSpacing: 20 }, FRAME),
    );
    expect(valuesIn(heavy).letterSpacing).toBe(20);
    const plain = after(
      heavy,
      styleLetters(heavy, id, null, { letterSpacing: null }, FRAME),
    );
    expect(valuesIn(plain).letterSpacing).toBe(0);
  });

  test('that is there already is no edit', () => {
    const blue = after(
      photo,
      styleLetters(photo, id, null, { color: '#0000ff' }, FRAME),
    );
    expect(
      styleLetters(blue, id, null, { color: '#0000ff' }, FRAME),
    ).toBeNull();
    expect(
      styleLetters(photo, 'none', null, { color: '#0000ff' }, FRAME),
    ).toBeNull();
  });
});

describe('the size of the letters', () => {
  test('in pixels of the photo, whatever box they fill', () => {
    const big = after(photo, setLetterSize(photo, id, 60, FRAME));
    expect(pxIn(big)).toBeCloseTo(60, 6);
    const wrapped = after(
      photo,
      editStepProps(photo, id, [['layer.fit', 'wrap']]),
    );
    const small = after(wrapped, setLetterSize(wrapped, id, 12, FRAME));
    expect(pxIn(small)).toBeCloseTo(12, 6);
  });

  test('of nothing, and of the size they are, is no edit', () => {
    expect(setLetterSize(photo, id, 0, FRAME)).toBeNull();
    const big = after(photo, setLetterSize(photo, id, 60, FRAME));
    expect(setLetterSize(big, id, 60, FRAME)).toBeNull();
  });

  test('stays through an edit of another step', () => {
    const edit = editStepProps(photo, id, [['layer.color', '#123456']]);
    // Nothing that takes room changed: the edit is left as it is.
    expect(atItsSize(photo, id, edit, FRAME)?.steps).toEqual(edit?.steps);
    expect(atItsSize(photo, 'none', edit, FRAME)).toBe(edit);
  });
});
