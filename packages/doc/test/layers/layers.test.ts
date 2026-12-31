import { describe, expect, it } from 'vitest';

import {
  addLayer,
  BOARD_TOOL,
  drawsVectors,
  insertStep,
  nextLayerName,
  type PhotoDocument,
  settle,
} from '../../src';
import { add as added, EMPTY, tools } from '../fixtures';

/** A layer added where the selection puts it. */
const add = (photo: PhotoDocument, toolId: string) =>
  added(photo, toolId, { onSelected: true });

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
    const two = add(one, 'layer:shape');
    expect(tools(two)).toEqual([BOARD_TOOL, 'layer:text', 'layer:shape']);
    expect(Object.keys(two.groups)).toHaveLength(1);
  });

  it('names empty layers in turn', () => {
    const one = add(EMPTY, BOARD_TOOL);
    expect(Object.values(one.groups)[0].name).toBe('Layer 1');
    expect(nextLayerName(one)).toBe('Layer 2');
  });

  it('gives an empty layer the values it is added with', () => {
    const edit = addLayer(
      EMPTY,
      {
        toolId: BOARD_TOOL,
        values: { opacity: 40, blend: 'soft-light' },
        name: 'Layer',
      },
      [],
    );
    if (!edit) throw new Error('nothing to do');
    const photo = settle(EMPTY, edit);
    expect(photo.steps[0].values).toMatchObject({
      opacity: 40,
      blend: 'soft-light',
    });
  });

  it('adds a tool as a layer on its own when no layer is selected', () => {
    const edit = insertStep(EMPTY, {
      toolId: 'layer:encode',
      index: 0,
      others: [],
    });
    if (!edit) throw new Error('nothing to do');
    // The output is selected: an adjustment goes on top, by itself.
    const photo = add(
      settle(EMPTY, { ...edit, selection: { kind: 'output' } }),
      'layer:tone',
    );
    expect(photo.groups).toEqual({});
    expect(tools(photo)).toEqual(['layer:tone', 'layer:encode']);
  });
});

describe('drawsVectors', () => {
  it('is true once a shape or a path is on, and not for text alone', () => {
    const text = add(EMPTY, 'layer:text');
    expect(drawsVectors(text)).toBe(false);
    const shape = add(text, 'layer:shape');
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
