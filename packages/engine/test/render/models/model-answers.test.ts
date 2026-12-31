import { expect, test, vi } from 'vitest';

import {
  answerKey,
  madeOf,
  rememberedOf,
  viewOf,
} from '../../../src/render/models/model-answers';

/*
 * A model looks once at what a selection looks at, though it is drawn
 * again: things erased under a selected subject leave it the same subject
 * (docs/build/items/S-23.md).
 */

const answers = rememberedOf<string>('cutout');

test('the same steps drawn again are the same picture to a model', async () => {
  const look = vi.fn(async () => 'the subject');
  const [first, again, other] = [{}, {}, {}];
  madeOf('photo 1 after a text', first);
  expect(await answers.of(first, '', look)).toBe('the subject');
  madeOf('photo 1 after a text', again);
  expect(await answers.of(again, '', look)).toBe('the subject');
  expect(look).toHaveBeenCalledTimes(1);
  // Another picture is asked about.
  madeOf('photo 1 after a crop', other);
  await answers.of(other, '', look);
  expect(look).toHaveBeenCalledTimes(2);
  // The first drawing looked at again is itself.
  madeOf('photo 1 after a text', first);
  expect(answerKey(first)).toBe(first);
});

test('a view of one is asked about as it', () => {
  const [picture, view, again] = [{}, {}, {}];
  viewOf(view, picture);
  madeOf('a view', view);
  madeOf('a view', again);
  expect(answerKey(again)).toBe(picture);
});

test('only the last few are kept', () => {
  const [first, again] = [{}, {}];
  madeOf('old', first);
  for (let i = 0; i < 4; i++) madeOf(`newer ${i}`, {});
  madeOf('old', again);
  expect(answerKey(again)).toBe(again);
});
