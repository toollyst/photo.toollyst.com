import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

const textOf = (window: MemoryWindow, id: unknown, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps.find(
    (step) => step.id === id,
  )?.values.text;

const ASK = {
  photoId: null,
  find: null,
  replace: null,
  matchCase: null,
  wholeWord: null,
  stepIds: null,
  language: null,
  words: null,
};

describe('find_text', () => {
  test('finds, replaces everywhere and checks spelling, taught words right', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const add = async (text: string) =>
      (
        await call('add_layer', {
          photoId: null,
          toolId: 'layer:text',
          values: { text, position: 'free' },
          layerId: null,
        })
      ).data.stepId;
    const first = await add('Big sael today');
    const second = await add('Sael ends, the the Toollyst');

    const found = await call('find_text', {
      ...ASK,
      action: 'find',
      find: 'sael',
    });
    expect(found.data.found).toMatchObject([
      { stepId: second, start: 0, end: 4, around: 'Sael ends, the the Tooll…' },
      { stepId: first, start: 4, end: 8 },
    ]);

    const spelled = await call('find_text', { ...ASK, action: 'spelling' });
    expect(
      (spelled.data.misspelled as { word: string }[]).map((each) => each.word),
    ).toEqual(['Sael', 'ends', 'the', 'Toollyst', 'sael']);

    const taught = await call('find_text', {
      ...ASK,
      action: 'learn',
      words: ['Toollyst', 'ends'],
    });
    expect(taught.data).toEqual({ learned: 2 });

    const replaced = await call('find_text', {
      ...ASK,
      action: 'replace',
      find: 'sael',
      replace: 'sale',
      wholeWord: true,
    });
    expect(replaced.data).toMatchObject({ changed: true, replaced: 2 });
    expect(textOf(window, first)).toBe('Big sale today');
    expect(textOf(window, second)).toBe('sale ends, the the Toollyst');
    const after = await call('find_text', { ...ASK, action: 'spelling' });
    // Only the word said twice is left.
    expect(after.data.misspelled).toMatchObject([
      { stepId: second, word: 'the', repeated: true, suggestions: [''] },
    ]);
  });

  test('teaches the dictionary only with leave to propose', async () => {
    const window = createMemoryWindow();
    const { attempt } = await connectAgent(window, 'ask');
    const refused = await attempt('find_text', {
      ...ASK,
      action: 'learn',
      words: ['Toollyst'],
    });
    expect(refused.result.isError).toBe(true);
  });
});
