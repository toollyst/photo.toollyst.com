import type { Photo } from '@photo/editor';
import {
  addBoard,
  addLayer,
  applySteps,
  BOARD_TOOL,
  type Edit,
  type PhotoDocument,
  settle,
} from '@photo/engine-director';
import { describe, expect, test } from 'vitest';

import {
  barTarget,
  defineLayerBar,
  layerBarFor,
  registerLayerBars,
} from '../src/shared/lib/layer-bars';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const after = (photo: PhotoDocument, edit: Edit<unknown> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
};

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

describe('what the bar works on', () => {
  test('nothing selected: no bar', () => {
    expect(barTarget({ ...withText, selection: { kind: 'output' } })).toBe(
      undefined,
    );
  });

  test('the photo is the photo', () => {
    expect(barTarget({ ...withText, selection: { kind: 'source' } })).toBe(
      null,
    );
  });

  test('a layer with one thing on it is that thing', () => {
    expect(
      barTarget({
        ...withText,
        selection: { kind: 'step', stepId: board?.id ?? '' },
      }),
    ).toBe(text);
    expect(
      barTarget({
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
      barTarget({
        ...made,
        selection: { kind: 'step', stepId: own?.id ?? '' },
      }),
    ).toBe(own);
  });

  test('a look on the photo is the photo', () => {
    const looked = after(
      EMPTY,
      applySteps(EMPTY, {
        steps: [{ toolId: 'black-and-white', values: {} }],
        label: 'Look',
        group: { name: 'Look', presetId: 'look', quick: true },
        others: [],
      }),
    );
    const group = Object.values(looked.groups)[0];
    expect(
      barTarget({ ...looked, selection: { kind: 'group', groupId: group.id } }),
    ).toBe(null);
  });
});

describe('the bars', () => {
  const Bar = () => null;
  test('the first that takes the target is shown', () => {
    registerLayerBars([
      defineLayerBar({
        id: 'text',
        when: (step) => step?.toolId === 'layer:text',
        Bar,
      }),
      defineLayerBar({ id: 'any', when: () => true, Bar }),
    ]);
    const photo = { ...withText, id: 'p' } as unknown as Photo;
    expect(layerBarFor(text ?? null, photo)?.id).toBe('text');
    expect(layerBarFor(null, photo)?.id).toBe('any');
  });
});
