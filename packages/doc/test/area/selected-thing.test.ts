import { describe, expect, test } from 'vitest';

import { addBoard, addLayer, BOARD_TOOL, selectedThing } from '../../src';
import { after, EMPTY } from '../fixtures';

const withText = after(
  EMPTY,
  addLayer(
    EMPTY,
    { toolId: 'layer:text', values: { position: 'free' }, name: 'Text' },
    [],
  ),
);
const text = withText.steps.find((step) => step.toolId === 'layer:text');
const board = withText.steps.find((step) => step.toolId === BOARD_TOOL);

describe('what is selected, as people see it', () => {
  test('nothing is nothing', () => {
    expect(selectedThing({ ...withText, selection: { kind: 'output' } })).toBe(
      undefined,
    );
  });

  test('the photo is the photo', () => {
    expect(selectedThing({ ...withText, selection: { kind: 'source' } })).toBe(
      null,
    );
  });

  test('a layer with one thing on it is that thing', () => {
    expect(
      selectedThing({
        ...withText,
        selection: { kind: 'step', stepId: board?.id ?? '' },
      }),
    ).toBe(text);
    expect(
      selectedThing({
        ...withText,
        selection: { kind: 'group', groupId: board?.groupId ?? '' },
      }),
    ).toBe(text);
  });

  test('a layer with several things on it is the layer', () => {
    const made = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Badge',
        contents: [
          { toolId: 'layer:shape', values: { shape: 'rect' } },
          { toolId: 'layer:text', values: { position: 'free' } },
        ],
        others: [],
      }),
    );
    const own = made.steps.find((step) => step.toolId === BOARD_TOOL);
    expect(
      selectedThing({
        ...made,
        selection: { kind: 'step', stepId: own?.id ?? '' },
      }),
    ).toBe(own);
  });
});
