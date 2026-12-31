import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const LIBRARY = {
  photoId: null,
  ids: null,
  kinds: null,
  layers: null,
  name: null,
  at: null,
};

const FIND = {
  photoId: null,
  find: null,
  replace: null,
  matchCase: null,
  wholeWord: null,
  stepIds: null,
  language: null,
  words: null,
  to: null,
};

const ACTIONS = {
  photoId: null,
  id: null,
  name: null,
  count: null,
  on: null,
  command: null,
};

/**
 * A window an Auto agent made ready: a text layer in a.jpg, a swatch in the
 * device's library and an action. Then an agent that may only look.
 */
async function lookingAgent() {
  const window = createMemoryWindow(['a.jpg', 'b.jpg']);
  const maker = await connectAgent(window, 'auto');
  await maker.call('add_layer', {
    photoId: 'a.jpg',
    toolId: 'layer:text',
    values: { text: 'Big sale', position: 'free' },
    layerId: null,
  });
  await maker.call('swatches', {
    photoId: 'a.jpg',
    kind: 'swatch',
    action: 'set',
    id: null,
    name: 'Brand red',
    swatch: { color: '#ff0000', global: false },
    style: null,
    to: null,
  });
  await maker.call('libraries', {
    ...LIBRARY,
    photoId: 'a.jpg',
    action: 'save',
  });
  await maker.call('actions', {
    ...ACTIONS,
    photoId: 'a.jpg',
    action: 'record',
    name: 'Levels',
  });
  await maker.call('add_layer', {
    photoId: 'a.jpg',
    toolId: 'layer:levels',
    values: null,
    layerId: null,
  });
  await maker.call('actions', { ...ACTIONS, action: 'stop' });
  const taken = window.taken.length;
  const looking = await connectAgent(window, 'ask');
  return { window, looking, taken };
}

describe('an agent that may only look (Ask) never edits', () => {
  test('libraries use, find_text, actions play: refused, no draft', async () => {
    const { window, looking, taken } = await lookingAgent();
    const tries = [
      ['libraries', { ...LIBRARY, photoId: 'b.jpg', action: 'use' }],
      [
        'find_text',
        {
          ...FIND,
          photoId: 'a.jpg',
          action: 'replace',
          find: 'sale',
          replace: 'deal',
        },
      ],
      ['find_text', { ...FIND, photoId: 'a.jpg', action: 'case', to: 'upper' }],
      ['find_text', { ...FIND, photoId: 'a.jpg', action: 'punctuation' }],
      [
        'find_text',
        {
          ...FIND,
          photoId: 'a.jpg',
          action: 'replace_font',
          find: 'Inter',
          replace: 'Roboto',
        },
      ],
      [
        'actions',
        { ...ACTIONS, photoId: 'b.jpg', action: 'play', id: 'Levels' },
      ],
    ] as const;
    for (const [name, args] of tries) {
      const { result, text } = await looking.attempt(name, args);
      expect(result.isError, `${name} ${args.action}`).toBe(true);
      expect(text).toContain('permission to propose changes');
    }
    expect(window.drafts.size).toBe(0);
    expect(window.taken.length).toBe(taken);
  });

  test('nor inside a script', async () => {
    const { window, looking, taken } = await lookingAgent();
    const { text } = await looking.run(
      "await photo.findText({ photoId: 'a.jpg', action: 'replace', find: 'sale', replace: 'deal' });",
    );
    expect(text).toContain('permission to propose changes');
    expect(window.drafts.size).toBe(0);
    expect(window.taken.length).toBe(taken);
  });

  test('looking still lists and finds', async () => {
    const { looking } = await lookingAgent();
    const found = await looking.call('find_text', {
      ...FIND,
      photoId: 'a.jpg',
      action: 'find',
      find: 'sale',
    });
    expect(found.data.found).toHaveLength(1);
  });
});
