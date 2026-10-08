import { describe, expect, it } from 'vitest';

import {
  addLayer,
  BOARD_TOOL,
  drawsVectors,
  insertStep,
  nextLayerName,
  type PhotoDocument,
  settle,
} from '../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const tools = (photo: PhotoDocument) => photo.steps.map((step) => step.toolId);

function add(photo: PhotoDocument, toolId: string, name = 'Text') {
  const edit = addLayer(photo, { toolId, name }, []);
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
}

describe('addLayer', () => {
  it('gives text a layer of its own, named for it', () => {
    const photo = add(EMPTY, 'layer:text');
    expect(tools(photo)).toEqual([BOARD_TOOL, 'layer:text']);
    expect(Object.values(photo.groups)[0]).toMatchObject({
      name: 'Text',
      board: true,
    });
  });

  it('puts what is added next on the selected layer', () => {
    const one = add(EMPTY, 'layer:text');
    const two = add(one, 'layer:shape', 'Shape');
    expect(tools(two)).toEqual([BOARD_TOOL, 'layer:text', 'layer:shape']);
    expect(Object.keys(two.groups)).toHaveLength(1);
  });

  it('names empty layers in turn', () => {
    const one = add(EMPTY, BOARD_TOOL);
    expect(Object.values(one.groups)[0].name).toBe('Layer 1');
    expect(nextLayerName(one)).toBe('Layer 2');
  });

  it('adds a tool as a layer on its own when no layer is selected', () => {
    const edit = insertStep(EMPTY, {
      toolId: 'compress-image',
      index: 0,
      others: [],
    });
    if (!edit) throw new Error('nothing to do');
    // The output is selected: an adjustment goes on top, by itself.
    const photo = add(
      settle(EMPTY, { ...edit, selection: { kind: 'output' } }),
      'layer:tone',
      'Tone',
    );
    expect(photo.groups).toEqual({});
    expect(tools(photo)).toEqual(['layer:tone', 'compress-image']);
  });
});

describe('drawsVectors', () => {
  it('is true once a shape or a path is on, and not for text alone', () => {
    const text = add(EMPTY, 'layer:text');
    expect(drawsVectors(text)).toBe(false);
    const shape = add(text, 'layer:shape', 'Shape');
    expect(drawsVectors(shape)).toBe(true);
    const hidden: PhotoDocument = {
      ...shape,
      steps: shape.steps.map((step) =>
        step.toolId === 'layer:shape' ? { ...step, enabled: false } : step,
      ),
    };
    expect(drawsVectors(hidden)).toBe(false);
  });
});
