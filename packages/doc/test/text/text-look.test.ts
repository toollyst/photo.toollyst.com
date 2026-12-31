import { describe, expect, test } from 'vitest';

import {
  BOARD_TOOL,
  type PhotoDocument,
  setTextLook,
  TEXT_BOX_COLOR,
  textLookOf,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const boardOf = (photo: PhotoDocument) =>
  photo.steps.find((step) => step.toolId === BOARD_TOOL);

describe('a text’s look', () => {
  const { photo, id } = layered(EMPTY, 'layer:text', {
    values: { text: 'Hello', position: 'free' },
  });

  test('new text is plain', () => {
    expect(textLookOf(photo, id)).toBe('plain');
  });

  test('a shadow, a box, a glow: each sets its values and clears the others', () => {
    const shadowed = after(photo, setTextLook(photo, id, 'shadow'));
    expect(textLookOf(shadowed, id)).toBe('shadow');

    const boxed = after(shadowed, setTextLook(shadowed, id, 'box'));
    const text = boxed.steps.find((step) => step.id === id);
    expect(text?.values).toMatchObject({
      shadow: false,
      background: TEXT_BOX_COLOR,
    });
    expect(textLookOf(boxed, id)).toBe('box');

    const glowing = after(boxed, setTextLook(boxed, id, 'glow'));
    expect(textLookOf(glowing, id)).toBe('glow');
    expect(boardOf(glowing)?.values.styleGlow).toBe(true);
    expect(
      glowing.steps.find((step) => step.id === id)?.values.background,
    ).toBe('transparent');

    const plain = after(glowing, setTextLook(glowing, id, 'plain'));
    expect(textLookOf(plain, id)).toBe('plain');
    expect(boardOf(plain)?.values.styleGlow).toBe(false);
  });

  test('nothing to do for the look it has, or for what is not text', () => {
    expect(setTextLook(photo, id, 'plain')).toBeNull();
    const shape = layered(EMPTY, 'layer:shape');
    expect(textLookOf(shape.photo, shape.id)).toBeNull();
    expect(setTextLook(shape.photo, shape.id, 'shadow')).toBeNull();
  });
});
